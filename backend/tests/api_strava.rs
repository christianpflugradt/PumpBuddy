mod support;

use self::support::{TestDatabase, test_lock};
use argon2::{Argon2, PasswordHasher, password_hash::SaltString};
use axum::{
    body::{Body, to_bytes},
    http::{HeaderMap, Request, StatusCode},
};
use pumpbuddy_backend::{
    api::{AppState, app_router_with_strava},
    persistence::DomainRepository,
    strava::{
        ActivityError, Athlete, BoxFuture, ClientCredentials, NewActivity, NewUpload, StravaCipher,
        StravaClient, StravaClientError, StravaRuntime, TokenGrant, UploadProgress, UploadReceipt,
    },
};
use rand::rngs::OsRng;
use serde_json::{Value, json};
use sqlx::{PgPool, Row};
use std::{
    net::SocketAddr,
    sync::{Arc, Mutex},
};
use tower::ServiceExt;
use uuid::Uuid;

const KEY: &str = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const LOGIN: &str = "strava-user";
const CLIENT_SECRET: &str = "synthetic-client-secret";
const ACCESS_TOKEN: &str = "synthetic-access-token";
const REFRESH_TOKEN: &str = "synthetic-refresh-token";

#[derive(Default)]
struct FakeStrava {
    deauthorized: Mutex<Vec<String>>,
}

impl StravaClient for FakeStrava {
    fn exchange_code<'a>(
        &'a self,
        credentials: &'a ClientCredentials<'a>,
        code: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        let accepted = credentials.client_secret == CLIENT_SECRET && code == "good-code";
        Box::pin(async move {
            if accepted {
                Ok(TokenGrant {
                    access_token: ACCESS_TOKEN.to_owned(),
                    refresh_token: REFRESH_TOKEN.to_owned(),
                    expires_at_unix: 4_000_000_000,
                    athlete: Some(Athlete {
                        id: 42,
                        name: "Ada Lovelace".to_owned(),
                    }),
                })
            } else {
                Err(StravaClientError::Rejected)
            }
        })
    }

    fn refresh<'a>(
        &'a self,
        _credentials: &'a ClientCredentials<'a>,
        _refresh_token: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        Box::pin(async { Err(StravaClientError::Unavailable) })
    }

    fn deauthorize<'a>(
        &'a self,
        access_token: &'a str,
    ) -> BoxFuture<'a, Result<(), StravaClientError>> {
        self.deauthorized
            .lock()
            .expect("lock")
            .push(access_token.to_owned());
        Box::pin(async { Ok(()) })
    }

    fn create_activity<'a>(
        &'a self,
        _access_token: &'a str,
        _activity: &'a NewActivity,
    ) -> BoxFuture<'a, Result<i64, ActivityError>> {
        Box::pin(async { Err(ActivityError::Unavailable) })
    }

    fn upload_activity<'a>(
        &'a self,
        _access_token: &'a str,
        _upload: &'a NewUpload,
    ) -> BoxFuture<'a, Result<UploadReceipt, ActivityError>> {
        Box::pin(async { Err(ActivityError::Unavailable) })
    }

    fn upload_progress<'a>(
        &'a self,
        _access_token: &'a str,
        _upload_id: i64,
    ) -> BoxFuture<'a, Result<UploadProgress, ActivityError>> {
        Box::pin(async { Err(ActivityError::Unavailable) })
    }
}

async fn insert_user_with_secret(pool: &PgPool, password: &str) {
    let user_id: String = sqlx::query(
        "INSERT INTO users (display_name, login_name) VALUES ('Strava User', $1)
         RETURNING id::text AS id",
    )
    .bind(LOGIN)
    .fetch_one(pool)
    .await
    .expect("user should insert")
    .get("id");
    let secret_hash = Argon2::default()
        .hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
        .expect("hash should succeed")
        .to_string();
    sqlx::query("INSERT INTO user_secrets (user_id, secret_hash) VALUES ($1::uuid, $2)")
        .bind(user_id)
        .bind(secret_hash)
        .execute(pool)
        .await
        .expect("secret should insert");
}

fn enabled(client: &Arc<FakeStrava>) -> StravaRuntime {
    StravaRuntime::enabled(
        StravaCipher::from_base64_key(KEY).expect("key"),
        client.clone(),
    )
}

fn router(pool: PgPool, strava: StravaRuntime) -> axum::Router {
    app_router_with_strava(
        AppState {
            repository: DomainRepository::new(pool),
        },
        strava,
    )
}

async fn send(app: &axum::Router, request: Request<Body>) -> (StatusCode, HeaderMap, Vec<u8>) {
    let mut request = request;
    request
        .extensions_mut()
        .insert(axum::extract::ConnectInfo(SocketAddr::from((
            [127, 0, 0, 1],
            5000,
        ))));
    let response = app
        .clone()
        .oneshot(request)
        .await
        .expect("request should succeed");
    let status = response.status();
    let headers = response.headers().clone();
    let body = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body should read")
        .to_vec();
    (status, headers, body)
}

async fn login(app: &axum::Router, password: &str) -> String {
    let (status, headers, _) = send(
        app,
        Request::builder()
            .method("POST")
            .uri("/auth/login")
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "login": LOGIN, "password": password }).to_string(),
            ))
            .expect("request"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    headers
        .get("set-cookie")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .expect("session cookie")
        .to_owned()
}

fn request(method: &str, uri: &str, cookie: Option<&str>, body: Option<Value>) -> Request<Body> {
    let mut builder = Request::builder()
        .method(method)
        .uri(uri)
        .header("host", "pump.example:8443")
        .header("origin", "https://pump.example:8443");
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    match body {
        Some(body) => builder
            .header("content-type", "application/json")
            .body(Body::from(body.to_string())),
        None => builder.body(Body::empty()),
    }
    .expect("request should build")
}

fn json_body(body: &[u8]) -> Value {
    serde_json::from_slice(body).expect("json body")
}

fn state_of(authorize_url: &str) -> String {
    authorize_url
        .split(['?', '&'])
        .find_map(|pair| pair.strip_prefix("state="))
        .expect("state")
        .to_owned()
}

// @verifies REQ-1128
#[tokio::test]
async fn strava_endpoints_require_a_session_but_the_callback_does_not() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let app = router(db.pool.clone(), enabled(&Arc::new(FakeStrava::default())));

    for (method, uri) in [
        ("GET", "/api/strava/settings"),
        ("PUT", "/api/strava/settings"),
        ("DELETE", "/api/strava/settings"),
        ("POST", "/api/strava/authorization"),
        ("GET", "/api/strava/exercise-types"),
        ("GET", "/api/strava/exercise-mappings"),
        ("PUT", "/api/strava/exercise-mappings/exercises/x"),
        ("DELETE", "/api/strava/exercise-mappings/exercises/x"),
        ("PUT", "/api/strava/exercise-mappings/variants/x"),
        ("DELETE", "/api/strava/exercise-mappings/variants/x"),
    ] {
        let (status, _, _) = send(&app, request(method, uri, None, Some(json!({})))).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {uri}");
    }

    let (status, headers, _) = send(
        &app,
        request("GET", "/auth/strava/callback?state=x&code=y", None, None),
    )
    .await;
    assert_eq!(status, StatusCode::SEE_OTHER);
    assert_eq!(headers.get("location").expect("location"), "/?strava=error");
}

// @verifies REQ-1125
// @verifies REQ-1128
#[tokio::test]
async fn every_strava_endpoint_answers_a_defined_error_without_an_encryption_key() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let password = "pw-disabled";
    insert_user_with_secret(&db.pool, password).await;
    let app = router(db.pool.clone(), StravaRuntime::disabled());
    let cookie = login(&app, password).await;

    for (method, uri) in [
        ("GET", "/api/strava/settings"),
        ("DELETE", "/api/strava/settings"),
        ("POST", "/api/strava/authorization"),
        ("GET", "/api/strava/exercise-types"),
        ("GET", "/api/strava/exercise-mappings"),
        ("DELETE", "/api/strava/exercise-mappings/exercises/x"),
        ("DELETE", "/api/strava/exercise-mappings/variants/x"),
    ] {
        let (status, _, body) = send(&app, request(method, uri, Some(&cookie), None)).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE, "{method} {uri}");
        assert_eq!(
            json_body(&body)["message"],
            json!("The Strava integration is not enabled")
        );
    }
    let (status, _, _) = send(
        &app,
        request(
            "PUT",
            "/api/strava/settings",
            Some(&cookie),
            Some(json!({ "client_id": "1", "client_secret": "2" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);

    let (status, headers, _) = send(
        &app,
        request("GET", "/auth/strava/callback?state=x&code=y", None, None),
    )
    .await;
    assert_eq!(status, StatusCode::SEE_OTHER);
    assert_eq!(headers.get("location").expect("location"), "/?strava=error");
}

// @verifies REQ-1122
// @verifies REQ-1123
// @verifies REQ-1124
// @verifies REQ-1126
// @verifies REQ-1128
#[tokio::test]
async fn a_user_stores_credentials_connects_through_the_public_callback_and_disconnects() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let password = "pw-flow";
    insert_user_with_secret(&db.pool, password).await;
    let client = Arc::new(FakeStrava::default());
    let app = router(db.pool.clone(), enabled(&client));
    let cookie = login(&app, password).await;

    let (status, _, _) = send(
        &app,
        request(
            "PUT",
            "/api/strava/settings",
            Some(&cookie),
            Some(json!({ "client_id": "12345" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (status, _, body) = send(
        &app,
        request(
            "PUT",
            "/api/strava/settings",
            Some(&cookie),
            Some(json!({ "client_id": "12345", "client_secret": CLIENT_SECRET })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let settings = json_body(&body);
    assert_eq!(settings["client_id"], json!("12345"));
    assert_eq!(settings["has_client_secret"], json!(true));
    assert_eq!(settings["connected"], json!(false));
    assert_eq!(settings["sharing"]["share_exercises"], json!(false));
    assert_eq!(settings["callback_domain"], json!("pump.example"));
    assert!(!String::from_utf8_lossy(&body).contains(CLIENT_SECRET));

    let (status, _, body) = send(
        &app,
        request("POST", "/api/strava/authorization", Some(&cookie), None),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let authorize_url = json_body(&body)["authorize_url"]
        .as_str()
        .expect("url")
        .to_owned();
    assert!(authorize_url.contains("client_id=12345"));
    assert!(
        authorize_url
            .contains("redirect_uri=https%3A%2F%2Fpump.example%3A8443%2Fauth%2Fstrava%2Fcallback")
    );
    let state = state_of(&authorize_url);

    let stored_state: String =
        sqlx::query_scalar("SELECT oauth_state_hash FROM strava_connections")
            .fetch_one(&db.pool)
            .await
            .expect("state hash");
    assert_ne!(stored_state, state);

    let callback = format!("/auth/strava/callback?state={state}&code=good-code");
    let (status, headers, _) = send(&app, request("GET", &callback, None, None)).await;
    assert_eq!(status, StatusCode::SEE_OTHER);
    assert_eq!(
        headers.get("location").expect("location"),
        "/?strava=connected"
    );

    let (status, headers, _) = send(&app, request("GET", &callback, None, None)).await;
    assert_eq!(status, StatusCode::SEE_OTHER);
    assert_eq!(headers.get("location").expect("location"), "/?strava=error");

    let (status, _, body) = send(
        &app,
        request("GET", "/api/strava/settings", Some(&cookie), None),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let settings = json_body(&body);
    assert_eq!(settings["connected"], json!(true));
    assert_eq!(settings["athlete_name"], json!("Ada Lovelace"));
    let text = String::from_utf8_lossy(&body);
    for secret in [CLIENT_SECRET, ACCESS_TOKEN, REFRESH_TOKEN] {
        assert!(!text.contains(secret));
    }

    let row = sqlx::query(
        "SELECT client_secret_enc, access_token_enc, refresh_token_enc, oauth_state_hash
         FROM strava_connections",
    )
    .fetch_one(&db.pool)
    .await
    .expect("row");
    for column in ["client_secret_enc", "access_token_enc", "refresh_token_enc"] {
        let bytes: Vec<u8> = row.get(column);
        let text = String::from_utf8_lossy(&bytes);
        assert!(
            !text.contains(CLIENT_SECRET)
                && !text.contains(ACCESS_TOKEN)
                && !text.contains(REFRESH_TOKEN)
        );
    }
    assert!(row.get::<Option<String>, _>("oauth_state_hash").is_none());

    let (status, _, _) = send(
        &app,
        request("DELETE", "/api/strava/settings", Some(&cookie), None),
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    assert_eq!(
        client.deauthorized.lock().expect("lock").as_slice(),
        [ACCESS_TOKEN]
    );
    let (_, _, body) = send(
        &app,
        request("GET", "/api/strava/settings", Some(&cookie), None),
    )
    .await;
    let settings = json_body(&body);
    assert_eq!(settings["has_client_secret"], json!(false));
    assert_eq!(settings["connected"], json!(false));
}

// @verifies REQ-1124
#[tokio::test]
async fn the_callback_rejects_missing_unknown_and_denied_requests() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let app = router(db.pool.clone(), enabled(&Arc::new(FakeStrava::default())));

    for uri in [
        "/auth/strava/callback",
        "/auth/strava/callback?state=unknown&code=good-code",
        "/auth/strava/callback?state=unknown&error=access_denied",
    ] {
        let (status, headers, _) = send(&app, request("GET", uri, None, None)).await;
        assert_eq!(status, StatusCode::SEE_OTHER, "{uri}");
        assert_eq!(headers.get("location").expect("location"), "/?strava=error");
    }
}

// @verifies REQ-1128
#[tokio::test]
async fn share_exercises_is_part_of_the_settings_read_model_and_update() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let password = "pw-share-exercises";
    insert_user_with_secret(&db.pool, password).await;
    let app = router(db.pool.clone(), enabled(&Arc::new(FakeStrava::default())));
    let cookie = login(&app, password).await;

    let (_, _, body) = send(
        &app,
        request(
            "PUT",
            "/api/strava/settings",
            Some(&cookie),
            Some(json!({ "client_id": "12345", "client_secret": CLIENT_SECRET })),
        ),
    )
    .await;
    assert_eq!(json_body(&body)["sharing"]["share_exercises"], json!(false));

    let (status, _, body) = send(
        &app,
        request(
            "PUT",
            "/api/strava/settings",
            Some(&cookie),
            Some(json!({ "share_exercises": true })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        json_body(&body)["sharing"],
        json!({ "auto_share": false, "include_gym_name": true, "share_exercises": true })
    );

    let (_, _, body) = send(
        &app,
        request("GET", "/api/strava/settings", Some(&cookie), None),
    )
    .await;
    assert_eq!(json_body(&body)["sharing"]["share_exercises"], json!(true));
}

async fn insert_exercise(pool: &PgPool, user_id: &str, name: &str) -> String {
    sqlx::query_scalar(
        "INSERT INTO exercises (user_id, name) VALUES ($1::uuid, $2) RETURNING id::text",
    )
    .bind(user_id)
    .bind(name)
    .fetch_one(pool)
    .await
    .expect("exercise should insert")
}

async fn insert_variant(pool: &PgPool, user_id: &str, exercise_id: &str, name: &str) -> String {
    sqlx::query_scalar(
        "INSERT INTO exercise_variants (exercise_id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3) RETURNING id::text",
    )
    .bind(exercise_id)
    .bind(user_id)
    .bind(name)
    .fetch_one(pool)
    .await
    .expect("variant should insert")
}

fn entry<'a>(list: &'a Value, name: &str) -> &'a Value {
    list.as_array()
        .expect("list")
        .iter()
        .find(|entry| entry["name"] == json!(name))
        .expect("entry")
}

// @verifies REQ-1145
#[tokio::test]
async fn the_catalog_endpoint_lists_every_key_with_its_label_in_catalog_order() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let password = "pw-catalog";
    insert_user_with_secret(&db.pool, password).await;
    let app = router(db.pool.clone(), enabled(&Arc::new(FakeStrava::default())));
    let cookie = login(&app, password).await;

    let (status, _, body) = send(
        &app,
        request("GET", "/api/strava/exercise-types", Some(&cookie), None),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let types = json_body(&body);
    let types = types.as_array().expect("array");
    assert_eq!(types.len(), 656);
    assert_eq!(
        types[0],
        json!({ "key": "BENCH_PRESS_GENERIC", "label": "Bench Press Generic" })
    );
    assert!(
        types.contains(&json!({ "key": "EZ_BAR_PREACHER_CURL", "label": "Ez Bar Preacher Curl" }))
    );
}

// @verifies REQ-1147
// @verifies REQ-1148
#[tokio::test]
async fn mappings_list_every_exercise_with_automatic_inherited_and_manual_types() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let password = "pw-mappings";
    insert_user_with_secret(&db.pool, password).await;
    let user_id: String = sqlx::query_scalar("SELECT id::text FROM users WHERE login_name = $1")
        .bind(LOGIN)
        .fetch_one(&db.pool)
        .await
        .expect("user");
    let pulldown = insert_exercise(&db.pool, &user_id, "Lat Pulldown").await;
    let wide = insert_variant(&db.pool, &user_id, &pulldown, "Wide-Grip Lat Pulldown").await;
    let fly = insert_exercise(&db.pool, &user_id, "Chest Fly").await;
    let fly_variant = insert_variant(&db.pool, &user_id, &fly, "Cable Chest Fly").await;
    let app = router(db.pool.clone(), enabled(&Arc::new(FakeStrava::default())));
    let cookie = login(&app, password).await;
    let get = || request("GET", "/api/strava/exercise-mappings", Some(&cookie), None);

    let (status, _, body) = send(&app, get()).await;
    assert_eq!(status, StatusCode::OK);
    let list = json_body(&body);
    let pulldown_entry = entry(&list, "Lat Pulldown");
    assert_eq!(pulldown_entry["id"], json!(pulldown));
    assert_eq!(pulldown_entry["status"], json!("active"));
    assert_eq!(pulldown_entry["automatic_type"], json!("LAT_PULLDOWN"));
    assert_eq!(pulldown_entry["effective_type"], json!("LAT_PULLDOWN"));
    assert_eq!(pulldown_entry["source"], json!("AUTOMATIC"));
    assert!(pulldown_entry.get("manual_type").is_none());
    let wide_entry = &pulldown_entry["variants"][0];
    assert_eq!(wide_entry["id"], json!(wide));
    assert_eq!(wide_entry["effective_type"], json!("LAT_PULLDOWN"));
    assert_eq!(wide_entry["source"], json!("INHERITED"));
    let fly_entry = entry(&list, "Chest Fly");
    assert_eq!(fly_entry["source"], json!("NONE"));
    assert!(fly_entry.get("effective_type").is_none());
    assert_eq!(fly_entry["variants"][0]["source"], json!("NONE"));

    let (status, _, body) = send(
        &app,
        request(
            "PUT",
            &format!("/api/strava/exercise-mappings/exercises/{fly}"),
            Some(&cookie),
            Some(json!({ "exercise_type": "DUMBBELL_FLYE" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let updated = json_body(&body);
    assert_eq!(updated["manual_type"], json!("DUMBBELL_FLYE"));
    assert_eq!(updated["source"], json!("MANUAL"));
    assert_eq!(
        updated["variants"][0]["effective_type"],
        json!("DUMBBELL_FLYE")
    );
    assert_eq!(updated["variants"][0]["source"], json!("INHERITED"));

    let (status, _, body) = send(
        &app,
        request(
            "PUT",
            &format!("/api/strava/exercise-mappings/variants/{fly_variant}"),
            Some(&cookie),
            Some(json!({ "exercise_type": "CABLE_CROSSOVER" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(json_body(&body)["source"], json!("MANUAL"));
    let (_, _, body) = send(&app, get()).await;
    let list = json_body(&body);
    assert_eq!(
        entry(&list, "Chest Fly")["variants"][0]["manual_type"],
        json!("CABLE_CROSSOVER")
    );

    for uri in [
        format!("/api/strava/exercise-mappings/exercises/{fly}"),
        format!("/api/strava/exercise-mappings/variants/{fly_variant}"),
        format!("/api/strava/exercise-mappings/variants/{fly_variant}"),
    ] {
        let (status, _, _) = send(&app, request("DELETE", &uri, Some(&cookie), None)).await;
        assert_eq!(status, StatusCode::OK, "{uri}");
    }
    let (_, _, body) = send(&app, get()).await;
    let list = json_body(&body);
    assert_eq!(entry(&list, "Chest Fly")["source"], json!("NONE"));
    assert_eq!(
        entry(&list, "Chest Fly")["variants"][0]["source"],
        json!("NONE")
    );
}

// @verifies REQ-1148
#[tokio::test]
async fn mapping_writes_reject_unknown_types_and_unknown_or_foreign_ids() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let password = "pw-mapping-errors";
    insert_user_with_secret(&db.pool, password).await;
    let user_id: String = sqlx::query_scalar("SELECT id::text FROM users WHERE login_name = $1")
        .bind(LOGIN)
        .fetch_one(&db.pool)
        .await
        .expect("user");
    let other_id: String = sqlx::query_scalar(
        "INSERT INTO users (display_name, login_name) VALUES ('Other', 'other') RETURNING id::text",
    )
    .fetch_one(&db.pool)
    .await
    .expect("other user");
    let own = insert_exercise(&db.pool, &user_id, "Row").await;
    let foreign = insert_exercise(&db.pool, &other_id, "Row").await;
    let foreign_variant = insert_variant(&db.pool, &other_id, &foreign, "Cable Row").await;
    let app = router(db.pool.clone(), enabled(&Arc::new(FakeStrava::default())));
    let cookie = login(&app, password).await;
    let put = |uri: String, exercise_type: &str| {
        request(
            "PUT",
            &uri,
            Some(&cookie),
            Some(json!({ "exercise_type": exercise_type })),
        )
    };

    for key in ["NOT_AN_EXERCISE", "row_generic", ""] {
        let (status, _, _) = send(
            &app,
            put(
                format!("/api/strava/exercise-mappings/exercises/{own}"),
                key,
            ),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{key}");
    }
    for uri in [
        format!("/api/strava/exercise-mappings/exercises/{foreign}"),
        format!("/api/strava/exercise-mappings/exercises/{}", Uuid::new_v4()),
        "/api/strava/exercise-mappings/exercises/not-an-id".to_owned(),
        format!("/api/strava/exercise-mappings/variants/{foreign_variant}"),
        format!("/api/strava/exercise-mappings/variants/{}", Uuid::new_v4()),
    ] {
        let (status, _, _) = send(&app, put(uri.clone(), "ROW_GENERIC")).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "PUT {uri}");
        let (status, _, _) = send(&app, request("DELETE", &uri, Some(&cookie), None)).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "DELETE {uri}");
    }
    let stored: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM strava_exercise_mappings")
        .fetch_one(&db.pool)
        .await
        .expect("count");
    assert_eq!(stored, 0);
}
