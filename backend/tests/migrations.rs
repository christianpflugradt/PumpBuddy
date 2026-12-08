mod support;

use self::support::{TestDatabase, test_lock};
use axum::{body::Body, http::Request};
use pumpbuddy_backend::{
    api::{AppState, app_router},
    persistence::{DomainRepository, MIGRATOR, migrate},
};
use sqlx::PgPool;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use tower::ServiceExt;

const BASELINE_SQL: &str = include_str!("../migrations/20261207120000_baseline.sql");

struct EmptyDatabase {
    pool: PgPool,
    url: String,
}

impl EmptyDatabase {
    async fn create() -> Self {
        let shared = TestDatabase::require().await;
        let name = format!("empty_{}", uuid::Uuid::new_v4().simple());
        sqlx::raw_sql(sqlx::AssertSqlSafe(format!("CREATE DATABASE {name}")))
            .execute(&shared.pool)
            .await
            .expect("empty test database should be created");
        let options: PgConnectOptions = (*shared.pool.connect_options()).clone();
        let pool = PgPoolOptions::new()
            .connect_with(options.clone().database(&name))
            .await
            .expect("empty test database should connect");
        let url = format!(
            "postgresql://pumpbuddy:pumpbuddy@{}:{}/{name}?sslmode=disable",
            options.get_host(),
            options.get_port()
        );
        Self { pool, url }
    }
}

async fn recorded_migrations(pool: &PgPool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations WHERE success")
        .fetch_one(pool)
        .await
        .expect("migrations table should be readable")
}

async fn users_table_exists(pool: &PgPool) -> bool {
    sqlx::query_scalar("SELECT to_regclass('users') IS NOT NULL")
        .fetch_one(pool)
        .await
        .expect("catalog should be readable")
}

async fn ready_status(pool: &PgPool) -> u16 {
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    app.oneshot(
        Request::builder()
            .uri("/ready")
            .body(Body::empty())
            .expect("request should build"),
    )
    .await
    .expect("request should succeed")
    .status()
    .as_u16()
}

// @verifies REQ-1112
#[tokio::test]
async fn migrate_creates_the_complete_schema_on_an_empty_database() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;
    let pool = &database.pool;

    let applied = migrate(pool).await.expect("migrate should succeed");

    assert_eq!(applied.len(), MIGRATOR.iter().count());
    assert_eq!(applied[0].description, "baseline");
    assert!(users_table_exists(pool).await);
}

// @verifies REQ-1112
#[tokio::test]
async fn a_second_migrate_run_applies_nothing() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;
    let pool = &database.pool;
    migrate(pool).await.expect("first run should succeed");

    let applied = migrate(pool).await.expect("second run should succeed");

    assert_eq!(applied.len(), 0);
}

// @verifies REQ-1112
#[tokio::test]
async fn migrate_adopts_a_database_that_already_has_the_baseline_schema() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;
    let pool = &database.pool;
    sqlx::raw_sql(BASELINE_SQL)
        .execute(pool)
        .await
        .expect("baseline should apply directly");
    sqlx::query("INSERT INTO users (login_name, display_name) VALUES ('keep', 'Keep')")
        .execute(pool)
        .await
        .expect("row should insert");

    migrate(pool).await.expect("adoption should succeed");

    assert_eq!(
        recorded_migrations(pool).await,
        i64::try_from(MIGRATOR.iter().count()).expect("count should fit")
    );
    let users: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
        .fetch_one(pool)
        .await
        .expect("users should count");
    assert_eq!(users, 1);
}

// @verifies REQ-1112
// @verifies REQ-1117
#[tokio::test]
async fn failing_migrate_exits_non_zero_and_logs_the_failure() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;
    let pool = &database.pool;
    let url = &database.url;
    migrate(pool).await.expect("first run should succeed");
    sqlx::query("UPDATE _sqlx_migrations SET checksum = '\\x00'::bytea")
        .execute(pool)
        .await
        .expect("checksum should change");

    let output = std::process::Command::new(env!("CARGO_BIN_EXE_pumpbuddy-backend"))
        .arg("migrate")
        .env("DATABASE_URL", url)
        .output()
        .expect("backend should run");

    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("event=migrations_failed"));
}

// @verifies REQ-1112
#[tokio::test]
async fn migrate_subcommand_logs_applied_migrations_and_then_up_to_date() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;

    let url = &database.url;
    let run = || {
        std::process::Command::new(env!("CARGO_BIN_EXE_pumpbuddy-backend"))
            .arg("migrate")
            .env("DATABASE_URL", url)
            .output()
            .expect("backend should run")
    };

    let first = run();
    let second = run();

    assert!(first.status.success());
    let first_log = String::from_utf8_lossy(&first.stderr);
    assert!(first_log.contains("event=migration_applied"));
    assert!(first_log.contains(r#"name="baseline""#));
    assert!(second.status.success());
    assert!(String::from_utf8_lossy(&second.stderr).contains("event=migrations_up_to_date"));
}

// @verifies REQ-1113
#[tokio::test]
async fn concurrent_migrate_runs_apply_each_migration_once() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;
    let pool = &database.pool;

    let (first, second) = tokio::join!(migrate(pool), migrate(pool));

    first.expect("first run should succeed");
    second.expect("second run should succeed");
    assert_eq!(
        recorded_migrations(pool).await,
        i64::try_from(MIGRATOR.iter().count()).expect("count should fit")
    );
}

// @verifies REQ-1120
#[tokio::test]
async fn ready_fails_until_migrations_are_applied() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;
    let pool = &database.pool;

    assert_eq!(ready_status(pool).await, 503);
    migrate(pool).await.expect("migrate should succeed");
    assert_eq!(ready_status(pool).await, 200);
}

// @verifies REQ-1114
#[tokio::test]
async fn starting_the_backend_never_creates_the_schema() {
    let _guard = test_lock().lock().await;
    let database = EmptyDatabase::create().await;
    let pool = &database.pool;
    let url = &database.url;

    let mut child = std::process::Command::new(env!("CARGO_BIN_EXE_pumpbuddy-backend"))
        .env("DATABASE_URL", url)
        .env("BACKEND_HOST", "127.0.0.1")
        .env("BACKEND_PORT", "0")
        .stderr(std::process::Stdio::piped())
        .spawn()
        .expect("backend should start");
    tokio::time::sleep(std::time::Duration::from_secs(2)).await;
    child.kill().expect("backend should stop");
    let output = child
        .wait_with_output()
        .expect("backend output should read");

    assert!(!users_table_exists(pool).await);
    assert!(
        String::from_utf8_lossy(&output.stderr).contains("event=backend_schema_migrations_pending")
    );
}
