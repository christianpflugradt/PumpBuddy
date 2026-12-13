mod support;

use self::support::{TestDatabase, test_lock};
use argon2::{Argon2, PasswordHasher, password_hash::SaltString};
use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use pumpbuddy_backend::{
    api::{AppState, app_router_with_strava},
    application::auth::login_with_credentials,
    persistence::{DomainRepository, StravaConnectionRecord, StravaRepository},
    strava::{
        ActivityError, BoxFuture, ClientCredentials, NewActivity, NewUpload, StravaCipher,
        StravaClient, StravaClientError, StravaRuntime, TokenGrant, UploadPolling, UploadProgress,
        UploadReceipt,
    },
};
use rand::rngs::OsRng;
use serde_json::{Value, json};
use sqlx::{PgPool, Row};
use std::{
    collections::VecDeque,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU32, Ordering},
    },
    time::Duration,
};
use tower::ServiceExt;

const KEY: &str = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const DEV_USER_ID: &str = "00000000-0000-0000-0000-000000000001";
const DEV_USER_LOGIN: &str = "main";
const CLIENT_SECRET: &str = "synthetic-client-secret";
const ACCESS_TOKEN: &str = "synthetic-access-token";
const REFRESH_TOKEN: &str = "synthetic-refresh-token";
const ACTIVITY_ID: i64 = 9_876_543_210;
const UPLOAD_ID: i64 = 1_234_567;

struct FakeStrava {
    activities: Mutex<Vec<NewActivity>>,
    outcomes: Mutex<VecDeque<Result<i64, ActivityError>>>,
    uploads: Mutex<Vec<NewUpload>>,
    progress: Mutex<VecDeque<Result<UploadProgress, ActivityError>>>,
    progress_reads: AtomicU32,
    refreshes: AtomicU32,
    hold: AtomicBool,
}

impl FakeStrava {
    fn new() -> Arc<Self> {
        Arc::new(Self {
            activities: Mutex::new(Vec::new()),
            outcomes: Mutex::new(VecDeque::new()),
            uploads: Mutex::new(Vec::new()),
            progress: Mutex::new(VecDeque::new()),
            progress_reads: AtomicU32::new(0),
            refreshes: AtomicU32::new(0),
            hold: AtomicBool::new(false),
        })
    }

    fn will_answer(&self, outcomes: impl IntoIterator<Item = Result<i64, ActivityError>>) {
        self.outcomes.lock().expect("lock").extend(outcomes);
    }

    fn posted(&self) -> Vec<NewActivity> {
        self.activities.lock().expect("lock").clone()
    }

    /// The progress the next upload and the next reads of its status report; an empty
    /// script means the activity is ready.
    fn will_progress(
        &self,
        progress: impl IntoIterator<Item = Result<UploadProgress, ActivityError>>,
    ) {
        self.progress.lock().expect("lock").extend(progress);
    }

    fn uploaded(&self) -> Vec<NewUpload> {
        self.uploads.lock().expect("lock").clone()
    }

    fn next_progress(&self) -> Result<UploadProgress, ActivityError> {
        self.progress
            .lock()
            .expect("lock")
            .pop_front()
            .unwrap_or(Ok(UploadProgress::Ready(ACTIVITY_ID)))
    }
}

impl StravaClient for FakeStrava {
    fn exchange_code<'a>(
        &'a self,
        _credentials: &'a ClientCredentials<'a>,
        _code: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        Box::pin(async { Err(StravaClientError::Rejected) })
    }

    fn refresh<'a>(
        &'a self,
        _credentials: &'a ClientCredentials<'a>,
        _refresh_token: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        self.refreshes.fetch_add(1, Ordering::SeqCst);
        Box::pin(async {
            Ok(TokenGrant {
                access_token: "synthetic-refreshed-token".to_owned(),
                refresh_token: REFRESH_TOKEN.to_owned(),
                expires_at_unix: 4_000_000_000,
                athlete: None,
            })
        })
    }

    fn deauthorize<'a>(
        &'a self,
        _access_token: &'a str,
    ) -> BoxFuture<'a, Result<(), StravaClientError>> {
        Box::pin(async { Ok(()) })
    }

    fn create_activity<'a>(
        &'a self,
        _access_token: &'a str,
        activity: &'a NewActivity,
    ) -> BoxFuture<'a, Result<i64, ActivityError>> {
        self.activities.lock().expect("lock").push(activity.clone());
        let outcome = self
            .outcomes
            .lock()
            .expect("lock")
            .pop_front()
            .unwrap_or(Ok(ACTIVITY_ID));
        Box::pin(async move {
            while self.hold.load(Ordering::SeqCst) {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
            outcome
        })
    }

    fn upload_activity<'a>(
        &'a self,
        _access_token: &'a str,
        upload: &'a NewUpload,
    ) -> BoxFuture<'a, Result<UploadReceipt, ActivityError>> {
        self.uploads.lock().expect("lock").push(upload.clone());
        let outcome = self.next_progress().map(|progress| UploadReceipt {
            upload_id: UPLOAD_ID,
            progress,
        });
        Box::pin(async move { outcome })
    }

    fn upload_progress<'a>(
        &'a self,
        _access_token: &'a str,
        _upload_id: i64,
    ) -> BoxFuture<'a, Result<UploadProgress, ActivityError>> {
        self.progress_reads.fetch_add(1, Ordering::SeqCst);
        let outcome = self.next_progress();
        Box::pin(async move { outcome })
    }
}

fn runtime(client: &Arc<FakeStrava>) -> StravaRuntime {
    StravaRuntime::enabled(
        StravaCipher::from_base64_key(KEY).expect("key"),
        client.clone(),
    )
    .with_upload_polling(UploadPolling {
        interval: Duration::from_millis(1),
        attempts: 2,
    })
}

fn router(pool: &PgPool, strava: StravaRuntime) -> axum::Router {
    app_router_with_strava(
        AppState {
            repository: DomainRepository::new(pool.clone()),
        },
        strava,
    )
}

async fn login_cookie(pool: &PgPool) -> String {
    let password = format!("pw-{}", uuid::Uuid::new_v4().simple());
    let secret_hash = Argon2::default()
        .hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
        .expect("hash should succeed")
        .to_string();
    sqlx::query("INSERT INTO user_secrets (user_id, secret_hash, label) VALUES ($1::uuid, $2, 'integration')")
        .bind(DEV_USER_ID)
        .bind(secret_hash)
        .execute(pool)
        .await
        .expect("secret should insert");
    let session = login_with_credentials(
        &DomainRepository::new(pool.clone()),
        DEV_USER_LOGIN,
        &password,
        Some("PumpBuddy Test"),
    )
    .await
    .expect("login should succeed");
    format!("__Host-pb_session={}", session.session_token)
}

async fn connect(pool: &PgPool, auto_share: bool, include_gym_name: bool) {
    connect_with(pool, auto_share, include_gym_name, false).await;
}

async fn connect_sharing_exercises(pool: &PgPool) {
    connect_with(pool, false, true, true).await;
}

async fn connect_with(
    pool: &PgPool,
    auto_share: bool,
    include_gym_name: bool,
    share_exercises: bool,
) {
    let cipher = StravaCipher::from_base64_key(KEY).expect("key");
    let seal =
        |column: &str, value: &str| cipher.encrypt(DEV_USER_ID, column, value).expect("seal");
    DomainRepository::new(pool.clone())
        .save_strava_connection(&StravaConnectionRecord {
            user_id: DEV_USER_ID.to_owned(),
            client_id: "12345".to_owned(),
            client_secret_enc: seal("client_secret_enc", CLIENT_SECRET),
            access_token_enc: Some(seal("access_token_enc", ACCESS_TOKEN)),
            refresh_token_enc: Some(seal("refresh_token_enc", REFRESH_TOKEN)),
            access_token_expires_at_unix: Some(4_000_000_000),
            athlete_id: Some(42),
            athlete_name: Some("Ada Lovelace".to_owned()),
            auto_share,
            include_gym_name,
            share_exercises,
        })
        .await
        .expect("connection should save");
}

async fn call(
    app: &axum::Router,
    method: &str,
    uri: &str,
    cookie: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let builder = Request::builder()
        .method(method)
        .uri(uri)
        .header("host", "pump.example")
        .header("cookie", cookie);
    let request = match body {
        Some(body) => builder
            .header("content-type", "application/json")
            .body(Body::from(body.to_string())),
        None => builder.body(Body::empty()),
    }
    .expect("request should build");
    let response = app.clone().oneshot(request).await.expect("response");
    let status = response.status();
    let bytes = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body");
    let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, json)
}

fn completed_workout_payload() -> Value {
    json!({
        "training_plan_id": "30000000-0000-0000-0000-000000000001",
        "gym_id": "50000000-0000-0000-0000-000000000001",
        "started_at": "2026-01-15T09:00:00Z",
        "completed_at": "2026-01-15T09:20:00Z",
        "exercises": [{
            "training_plan_exercise_id": "32000000-0000-0000-0000-000000000001",
            "position": 1,
            "selected_training_plan_exercise_variant_id": "33000000-0000-0000-0000-000000000001",
            "selected_variant_id": "20000000-0000-0000-0000-000000000001",
            "selected_station_id": "50000000-0000-0000-0000-000000000001",
            "set": { "load_value": 20.0, "repetition_kind": "REPS", "repetition_value": 10 }
        }]
    })
}

async fn create_completed_workout(app: &axum::Router, cookie: &str) -> String {
    let (status, body) = call(
        app,
        "POST",
        "/api/workouts",
        cookie,
        Some(completed_workout_payload()),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    body["id"].as_str().expect("workout id").to_owned()
}

fn share_uri(workout_id: &str) -> String {
    format!("/api/workouts/{workout_id}/strava-share")
}

async fn share_row(pool: &PgPool, workout_id: &str) -> Option<(String, Option<String>)> {
    sqlx::query("SELECT status, error_code FROM strava_shares WHERE workout_id = $1::uuid")
        .bind(workout_id)
        .fetch_optional(pool)
        .await
        .expect("share row")
        .map(|row| (row.get("status"), row.get("error_code")))
}

async fn wait_for_share_status(pool: &PgPool, workout_id: &str, status: &str) {
    for _ in 0..300 {
        if share_row(pool, workout_id)
            .await
            .is_some_and(|(current, _)| current == status)
        {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("the share never reached {status}");
}

// @verifies REQ-1132
// @verifies REQ-1133
// @verifies REQ-1135
#[tokio::test]
async fn sharing_posts_one_weight_training_activity_and_answers_a_second_share_with_409() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, false, true).await;
    let workout_id = create_completed_workout(&app, &cookie).await;

    let (status, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        Some(json!({ "utc_offset_minutes": 120 })),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(
        body,
        json!({ "status": "SHARED", "strava_activity_id": ACTIVITY_ID })
    );

    let posted = client.posted();
    assert_eq!(posted.len(), 1);
    assert_eq!(posted[0].start_date_local, "2026-01-15T11:00:00Z");
    assert_eq!(posted[0].elapsed_seconds, 1_200);
    assert_eq!(posted[0].name, "Leg Day @ Countryside Core Club");
    assert_eq!(
        posted[0].description,
        "1 exercise · 1 set\n\n\
         Deadlift: 20 kg × 10\n\n\
         Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );

    let (status, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        Some(json!({ "utc_offset_minutes": 120 })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(
        body,
        json!({ "status": "SHARED", "strava_activity_id": ACTIVITY_ID })
    );
    assert_eq!(
        client.posted().len(),
        1,
        "a second share never reaches Strava"
    );
}

// @verifies REQ-1132
// @verifies REQ-1133
#[tokio::test]
async fn the_gym_in_the_name_follows_the_connection_option() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, false, false).await;
    let workout_id = create_completed_workout(&app, &cookie).await;

    let (status, _) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        Some(json!({ "utc_offset_minutes": 0 })),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let posted = client.posted();
    assert_eq!(posted[0].name, "Leg Day");
    assert!(!posted[0].description.contains("Countryside Core Club"));
}

// @verifies REQ-1135
#[tokio::test]
async fn failures_are_stored_with_a_code_and_retried_without_a_second_activity() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, false, true).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    let offset = Some(json!({ "utc_offset_minutes": 0 }));

    client.will_answer([Err(ActivityError::RateLimited)]);
    let (status, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        offset.clone(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({ "status": "FAILED", "error_code": "RATE_LIMITED" })
    );
    assert_eq!(
        share_row(&db.pool, &workout_id).await,
        Some(("FAILED".to_owned(), Some("RATE_LIMITED".to_owned())))
    );

    client.will_answer([Err(ActivityError::Unavailable)]);
    let (_, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        offset.clone(),
    )
    .await;
    assert_eq!(body["error_code"], json!("UNAVAILABLE"));

    client.will_answer([Err(ActivityError::Rejected)]);
    let (_, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        offset.clone(),
    )
    .await;
    assert_eq!(body["error_code"], json!("REJECTED"));

    let (_, detail) = call(
        &app,
        "GET",
        &format!("/api/workouts/{workout_id}"),
        &cookie,
        None,
    )
    .await;
    assert_eq!(
        detail["strava_share"],
        json!({ "status": "FAILED", "error_code": "REJECTED" })
    );

    let (status, body) = call(&app, "POST", &share_uri(&workout_id), &cookie, offset).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], json!("SHARED"));
    assert_eq!(
        client.posted().len(),
        4,
        "three failed attempts and one that created the only activity"
    );
}

// @verifies REQ-1135
#[tokio::test]
async fn a_pending_share_blocks_until_it_is_older_than_five_minutes() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, false, true).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    sqlx::query("INSERT INTO strava_shares (workout_id, user_id, status) VALUES ($1::uuid, $2::uuid, 'PENDING')")
        .bind(&workout_id)
        .bind(DEV_USER_ID)
        .execute(&db.pool)
        .await
        .expect("pending row");
    let offset = Some(json!({ "utc_offset_minutes": 0 }));

    let (status, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        offset.clone(),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body, json!({ "status": "PENDING" }));
    assert_eq!(client.posted().len(), 0);

    sqlx::query("UPDATE strava_shares SET attempted_at = NOW() - INTERVAL '6 minutes'")
        .execute(&db.pool)
        .await
        .expect("age the attempt");
    let (_, detail) = call(
        &app,
        "GET",
        &format!("/api/workouts/{workout_id}"),
        &cookie,
        None,
    )
    .await;
    assert_eq!(
        detail["strava_share"],
        json!({ "status": "FAILED", "error_code": "STALLED" })
    );
    let (status, body) = call(&app, "POST", &share_uri(&workout_id), &cookie, offset).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], json!("SHARED"));
}

// @verifies REQ-1135
#[tokio::test]
async fn a_refused_token_is_refreshed_once_and_a_second_refusal_means_reconnect() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, false, true).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    let offset = Some(json!({ "utc_offset_minutes": 0 }));

    client.will_answer([Err(ActivityError::Unauthorized), Ok(ACTIVITY_ID)]);
    let (_, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        offset.clone(),
    )
    .await;
    assert_eq!(body["status"], json!("SHARED"));
    assert_eq!(client.refreshes.load(Ordering::SeqCst), 1);

    let second_workout = create_completed_workout(&app, &cookie).await;
    client.will_answer([
        Err(ActivityError::Unauthorized),
        Err(ActivityError::Unauthorized),
    ]);
    let (_, body) = call(&app, "POST", &share_uri(&second_workout), &cookie, offset).await;
    assert_eq!(
        body,
        json!({ "status": "FAILED", "error_code": "RECONNECT_REQUIRED" })
    );
    let (_, settings) = call(&app, "GET", "/api/strava/settings", &cookie, None).await;
    assert_eq!(
        settings["connected"],
        json!(false),
        "the settings ask to reconnect"
    );
}

// @verifies REQ-1132
// @verifies REQ-1136
#[tokio::test]
async fn the_share_command_refuses_what_cannot_be_shared() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    let offset = Some(json!({ "utc_offset_minutes": 0 }));

    let (status, _) = call(&app, "POST", &share_uri(&workout_id), "", offset.clone()).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let (status, body) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        offset.clone(),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "no connection: {body}");

    connect(&db.pool, false, true).await;
    let missing = "41000000-0000-0000-0000-000000009999";
    let (status, _) = call(&app, "POST", &share_uri(missing), &cookie, offset.clone()).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        Some(json!({ "utc_offset_minutes": 900 })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "offset out of range");

    sqlx::query("UPDATE workouts SET started_at = NULL WHERE id = $1::uuid")
        .bind(&workout_id)
        .execute(&db.pool)
        .await
        .expect("clear start");
    let (status, body) = call(&app, "POST", &share_uri(&workout_id), &cookie, offset).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        json!("The workout has no start time and cannot be shared")
    );
    assert_eq!(client.posted().len(), 0);
    assert_eq!(share_row(&db.pool, &workout_id).await, None);

    let (status, _) = call(
        &router(&db.pool, StravaRuntime::disabled()),
        "POST",
        &share_uri(&workout_id),
        &cookie,
        Some(json!({ "utc_offset_minutes": 0 })),
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
}

// @verifies REQ-1136
#[tokio::test]
async fn workout_answers_carry_the_share_only_while_a_connection_exists() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    let summary_uri = format!("/api/workouts/{workout_id}/summary");
    let detail_uri = format!("/api/workouts/{workout_id}");

    for uri in [&summary_uri, &detail_uri] {
        let (status, body) = call(&app, "GET", uri, &cookie, None).await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.get("strava_share").is_none(), "{uri}: {body}");
    }

    connect(&db.pool, false, true).await;
    for uri in [&summary_uri, &detail_uri] {
        let (_, body) = call(&app, "GET", uri, &cookie, None).await;
        assert_eq!(
            body["strava_share"],
            json!({ "status": "NOT_SHARED" }),
            "{uri}"
        );
    }

    let disabled = router(&db.pool, StravaRuntime::disabled());
    let (_, body) = call(&disabled, "GET", &summary_uri, &cookie, None).await;
    assert!(body.get("strava_share").is_none(), "{body}");
}

async fn complete_a_free_mode_workout(
    app: &axum::Router,
    cookie: &str,
    completion: Value,
) -> (StatusCode, Value) {
    let (status, created) = call(
        app,
        "POST",
        "/api/active-workout",
        cookie,
        Some(json!({
            "training_plan_id": "30000000-0000-0000-0000-000000000001",
            "gym_id": null,
            "started_at": "2026-02-02T09:00:00Z"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    let workout_id = created["workout"]["id"]
        .as_str()
        .expect("workout id")
        .to_owned();
    let (status, body) = call(
        app,
        "POST",
        &format!("/api/active-workout/{workout_id}/exercises/1/sets"),
        cookie,
        Some(json!({ "set": { "load_value": 20.0, "repetition_value": 10 } })),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    let (status, body) = call(
        app,
        "PUT",
        &format!("/api/active-workout/{workout_id}"),
        cookie,
        Some(json!({ "current_exercise_position": 2 })),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    for position in 2..=6 {
        let (status, body) = call(
            app,
            "POST",
            &format!("/api/active-workout/{workout_id}/exercises/{position}/skip"),
            cookie,
            Some(json!({
                "skipped_at": "2026-02-02T09:20:00Z",
                "current_exercise_position": (position + 1).min(6)
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{body}");
    }
    call(
        app,
        "POST",
        &format!("/api/active-workout/{workout_id}/complete"),
        cookie,
        Some(completion),
    )
    .await
}

// @verifies REQ-1134
#[tokio::test]
async fn auto_share_runs_after_the_completion_without_waiting_for_strava() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    client.hold.store(true, Ordering::SeqCst);
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, true, true).await;

    let (status, body) = complete_a_free_mode_workout(
        &app,
        &cookie,
        json!({ "completed_at": "2026-02-02T09:30:00Z", "utc_offset_minutes": 60 }),
    )
    .await;

    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["strava_share"], json!({ "status": "PENDING" }));
    let workout_id = body["id"].as_str().expect("workout id").to_owned();
    assert_eq!(
        share_row(&db.pool, &workout_id).await.map(|row| row.0),
        Some("PENDING".to_owned()),
        "the completion was answered while Strava had not answered"
    );

    client.hold.store(false, Ordering::SeqCst);
    wait_for_share_status(&db.pool, &workout_id, "SHARED").await;
    let posted = client.posted();
    assert_eq!(posted.len(), 1);
    assert_eq!(posted[0].start_date_local, "2026-02-02T10:00:00Z");
    let (_, summary) = call(
        &app,
        "GET",
        &format!("/api/workouts/{workout_id}/summary"),
        &cookie,
        None,
    )
    .await;
    assert_eq!(
        summary["strava_share"],
        json!({ "status": "SHARED", "strava_activity_id": ACTIVITY_ID })
    );
}

// @verifies REQ-1134
#[tokio::test]
async fn a_failing_auto_share_leaves_the_workout_completed_and_the_failure_retryable() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    client.will_answer([Err(ActivityError::Unavailable)]);
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, true, true).await;

    let (status, body) = complete_a_free_mode_workout(
        &app,
        &cookie,
        json!({ "completed_at": "2026-02-02T09:30:00Z" }),
    )
    .await;

    assert_eq!(status, StatusCode::OK, "{body}");
    let workout_id = body["id"].as_str().expect("workout id").to_owned();
    wait_for_share_status(&db.pool, &workout_id, "FAILED").await;
    let completed: Option<String> =
        sqlx::query_scalar("SELECT completed_at::text FROM workouts WHERE id = $1::uuid")
            .bind(&workout_id)
            .fetch_one(&db.pool)
            .await
            .expect("workout");
    assert!(completed.is_some(), "the workout stays completed");

    let (status, retried) = call(
        &app,
        "POST",
        &share_uri(&workout_id),
        &cookie,
        Some(json!({ "utc_offset_minutes": 0 })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(retried["status"], json!("SHARED"));
}

// @verifies REQ-1134
#[tokio::test]
async fn without_auto_share_the_completion_starts_nothing() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect(&db.pool, false, true).await;

    let (status, body) = complete_a_free_mode_workout(
        &app,
        &cookie,
        json!({ "completed_at": "2026-02-02T09:30:00Z" }),
    )
    .await;

    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["strava_share"], json!({ "status": "NOT_SHARED" }));
    assert_eq!(client.posted().len(), 0);

    let (status, _) = call(
        &app,
        "POST",
        &format!(
            "/api/active-workout/{}/complete",
            body["id"].as_str().expect("id")
        ),
        &cookie,
        Some(json!({ "completed_at": "2026-02-02T09:30:00Z", "utc_offset_minutes": 900 })),
    )
    .await;
    assert_eq!(
        status,
        StatusCode::BAD_REQUEST,
        "an invalid offset is refused"
    );
}

async fn rename_deadlift_to_an_unmappable_name(pool: &PgPool) {
    sqlx::query(
        "UPDATE exercises SET name = 'Zzzy Custom Move' WHERE id = '10000000-0000-0000-0000-000000000001'",
    )
    .execute(pool)
    .await
    .expect("rename");
}

async fn upload_id_of(pool: &PgPool, workout_id: &str) -> Option<i64> {
    sqlx::query("SELECT upload_id FROM strava_shares WHERE workout_id = $1::uuid")
        .bind(workout_id)
        .fetch_one(pool)
        .await
        .expect("share row")
        .get("upload_id")
}

async fn share(app: &axum::Router, cookie: &str, workout_id: &str) -> (StatusCode, Value) {
    call(
        app,
        "POST",
        &share_uri(workout_id),
        cookie,
        Some(json!({ "utc_offset_minutes": 120 })),
    )
    .await
}

// @verifies REQ-1132
// @verifies REQ-1154
#[tokio::test]
async fn sharing_with_exercises_uploads_the_sets_instead_of_posting_an_activity() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect_sharing_exercises(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;

    let (status, body) = share(&app, &cookie, &workout_id).await;

    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(
        body,
        json!({ "status": "SHARED", "strava_activity_id": ACTIVITY_ID })
    );
    assert_eq!(client.posted().len(), 0, "no manual activity is posted");
    let uploads = client.uploaded();
    assert_eq!(uploads.len(), 1);
    assert_eq!(uploads[0].name, "Leg Day @ Countryside Core Club");
    assert_eq!(uploads[0].external_id, format!("pumpbuddy-{workout_id}"));
    assert_eq!(
        uploads[0].description,
        "Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );
    let file: Value = serde_json::from_str(&uploads[0].file).expect("file is JSON");
    assert_eq!(file["version"], json!("1.0"));
    assert_eq!(file["start_time"], json!("2026-01-15T09:00:00Z"));
    assert_eq!(file["utc_offset"], json!(7_200));
    assert_eq!(file["elapsed_time"], json!(1_200));
    assert_eq!(file["creator"], json!({ "name": "PumpBuddy" }));
    assert_eq!(
        file["sets"],
        json!([{ "exercise_type": "DEADLIFT_GENERIC", "repetitions": 10, "weight": 20.0 }])
    );
}

// @verifies REQ-1155
#[tokio::test]
async fn an_unmapped_exercise_fails_the_share_without_an_upload_and_a_retry_works_after_mapping() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect_sharing_exercises(&db.pool).await;
    rename_deadlift_to_an_unmappable_name(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;

    let (status, body) = share(&app, &cookie, &workout_id).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(
        body,
        json!({ "status": "FAILED", "error_code": "UNMAPPED_EXERCISES" })
    );
    assert_eq!(client.uploaded().len(), 0);
    assert_eq!(client.posted().len(), 0);

    let (status, _) = call(
        &app,
        "PUT",
        "/api/strava/exercise-mappings/exercises/10000000-0000-0000-0000-000000000001",
        &cookie,
        Some(json!({ "exercise_type": "BARBELL_DEADLIFT" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (_, body) = share(&app, &cookie, &workout_id).await;
    assert_eq!(body["status"], json!("SHARED"));
    let uploads = client.uploaded();
    assert_eq!(uploads.len(), 1);
    let file: Value = serde_json::from_str(&uploads[0].file).expect("file is JSON");
    assert_eq!(file["sets"][0]["exercise_type"], json!("BARBELL_DEADLIFT"));
}

// @verifies REQ-1156
#[tokio::test]
async fn an_upload_that_is_still_processing_stays_pending_and_the_next_share_resumes_it() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect_sharing_exercises(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    client.will_progress([
        Ok(UploadProgress::Processing),
        Ok(UploadProgress::Processing),
        Ok(UploadProgress::Processing),
    ]);

    let (status, body) = share(&app, &cookie, &workout_id).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body, json!({ "status": "PENDING" }));
    assert_eq!(upload_id_of(&db.pool, &workout_id).await, Some(UPLOAD_ID));
    assert_eq!(client.progress_reads.load(Ordering::SeqCst), 2);

    let (status, body) = share(&app, &cookie, &workout_id).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(
        body,
        json!({ "status": "SHARED", "strava_activity_id": ACTIVITY_ID })
    );
    assert_eq!(client.uploaded().len(), 1, "the upload is not repeated");
}

// @verifies REQ-1156
#[tokio::test]
async fn a_pending_share_without_an_upload_still_answers_409() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect_sharing_exercises(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    sqlx::query("INSERT INTO strava_shares (workout_id, user_id, status) VALUES ($1::uuid, $2::uuid, 'PENDING')")
        .bind(&workout_id)
        .bind(DEV_USER_ID)
        .execute(&db.pool)
        .await
        .expect("pending row");

    let (status, body) = share(&app, &cookie, &workout_id).await;

    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body, json!({ "status": "PENDING" }));
    assert_eq!(client.uploaded().len(), 0);
}

// @verifies REQ-1156
// @verifies REQ-1157
#[tokio::test]
async fn a_rejected_upload_fails_and_a_duplicate_becomes_the_existing_activity() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect_sharing_exercises(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;

    client.will_progress([Ok(UploadProgress::Processing), Ok(UploadProgress::Rejected)]);
    let (_, body) = share(&app, &cookie, &workout_id).await;
    assert_eq!(
        body,
        json!({ "status": "FAILED", "error_code": "REJECTED" })
    );

    client.will_progress([Ok(UploadProgress::Duplicate(777))]);
    let (_, body) = share(&app, &cookie, &workout_id).await;
    assert_eq!(
        body,
        json!({ "status": "SHARED", "strava_activity_id": 777 })
    );
}

// @verifies REQ-1135
#[tokio::test]
async fn an_upload_that_hits_the_rate_limit_fails_like_an_activity() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    connect_sharing_exercises(&db.pool).await;
    let workout_id = create_completed_workout(&app, &cookie).await;
    client.will_progress([Err(ActivityError::RateLimited)]);

    let (_, body) = share(&app, &cookie, &workout_id).await;

    assert_eq!(
        body,
        json!({ "status": "FAILED", "error_code": "RATE_LIMITED" })
    );
}

// @verifies REQ-1158
#[tokio::test]
async fn the_coverage_lists_the_exercises_of_a_free_mode_plan_without_a_type() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    let uri = "/api/strava/exercise-mappings/coverage?trainingPlanId=30000000-0000-0000-0000-000000000001";

    let (status, body) = call(&app, "GET", uri, &cookie, None).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    let bulgarian = json!({
        "kind": "EXERCISE",
        "id": "10000000-0000-0000-0000-000000000002",
        "name": "Bulgarian Split Squat",
        "exercise_name": "Bulgarian Split Squat",
    });
    assert_eq!(body, json!([bulgarian]), "Deadlift maps automatically");

    rename_deadlift_to_an_unmappable_name(&db.pool).await;
    let (_, body) = call(&app, "GET", uri, &cookie, None).await;
    assert_eq!(
        body,
        json!([
            bulgarian,
            {
                "kind": "EXERCISE",
                "id": "10000000-0000-0000-0000-000000000001",
                "name": "Zzzy Custom Move",
                "exercise_name": "Zzzy Custom Move",
            }
        ])
    );
}

// @verifies REQ-1158
#[tokio::test]
async fn the_coverage_lists_the_selectable_variants_of_a_gym_without_a_type() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;
    let uri = "/api/strava/exercise-mappings/coverage?trainingPlanId=30000000-0000-0000-0000-000000000001&gymId=50000000-0000-0000-0000-000000000001";

    let (_, body) = call(&app, "GET", uri, &cookie, None).await;
    assert_eq!(
        body,
        json!([]),
        "the variant inherits the type of its exercise"
    );

    rename_deadlift_to_an_unmappable_name(&db.pool).await;
    let (_, body) = call(&app, "GET", uri, &cookie, None).await;
    assert_eq!(
        body,
        json!([{
            "kind": "VARIANT",
            "id": "20000000-0000-0000-0000-000000000001",
            "name": "Conventional Barbell Deadlift",
            "exercise_name": "Zzzy Custom Move",
        }])
    );
}

// @verifies REQ-1158
#[tokio::test]
async fn the_coverage_answers_404_for_an_unknown_plan_or_gym() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let client = FakeStrava::new();
    let app = router(&db.pool, runtime(&client));
    let cookie = login_cookie(&db.pool).await;

    for uri in [
        "/api/strava/exercise-mappings/coverage?trainingPlanId=99999999-0000-0000-0000-000000000001",
        "/api/strava/exercise-mappings/coverage?trainingPlanId=30000000-0000-0000-0000-000000000001&gymId=99999999-0000-0000-0000-000000000001",
    ] {
        let (status, _) = call(&app, "GET", uri, &cookie, None).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{uri}");
    }
}
