use super::{begin_transaction, entity_from_caller, error_kind, operation_from_caller, sql_state};
use crate::log_line::sanitize_value;
use crate::persistence::PersistenceError;
use sqlx::PgPool;

// @verifies REQ-0483
#[test]
fn caller_location_names_operation_and_entity() {
    assert_eq!(
        operation_from_caller("backend/src/persistence/auth.rs", 42),
        "auth_line_42"
    );
    assert_eq!(entity_from_caller("src/persistence/auth.rs"), "session");
    assert_eq!(entity_from_caller("src/persistence/workouts.rs"), "workout");
    assert_eq!(
        entity_from_caller("src/persistence/active_workouts.rs"),
        "active_workout"
    );
    assert_eq!(entity_from_caller("src/persistence/gyms.rs"), "persistence");
}

// @verifies REQ-0173
#[test]
fn logged_values_are_single_line_escaped_and_bounded() {
    assert_eq!(sanitize_value("a\nb\rc"), "a b c");
    assert_eq!(sanitize_value(r#"say "hi" \ ok"#), r#"say \"hi\" \\ ok"#);

    let long = "x".repeat(500);
    let sanitized = sanitize_value(&long);
    assert_eq!(sanitized.len(), 183);
    assert!(sanitized.ends_with("..."));
}

// @verifies REQ-0485
#[test]
fn error_kind_and_sql_state_classify_non_database_errors() {
    assert_eq!(error_kind(&sqlx::Error::PoolTimedOut), "pool_timed_out");
    assert_eq!(error_kind(&sqlx::Error::PoolClosed), "pool_closed");
    assert_eq!(error_kind(&sqlx::Error::RowNotFound), "row_not_found");
    assert_eq!(sql_state(&sqlx::Error::PoolClosed), "none");
}

// @verifies REQ-0486
#[tokio::test]
async fn failed_transaction_begin_surfaces_as_sqlx_error() {
    let pool = PgPool::connect_lazy("postgres://user:password@127.0.0.1:1/none")
        .expect("lazy pool should be created without connecting");
    pool.close().await;

    let result = begin_transaction(&pool, "test_operation", "test_entity").await;

    assert!(matches!(
        result,
        Err(PersistenceError::Sqlx(sqlx::Error::PoolClosed))
    ));
}
