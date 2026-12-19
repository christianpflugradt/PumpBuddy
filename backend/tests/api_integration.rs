mod support;

use self::support::{TestDatabase, test_lock};
use argon2::{Argon2, PasswordHasher};
use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use pumpbuddy_backend::application::auth::login_with_credentials;
use pumpbuddy_backend::{
    api::{AppState, app_router},
    persistence::DomainRepository,
};
use serde_json::{Value, json};
use sqlx::{PgPool, Row};
use tower::ServiceExt;

const DEV_USER_ID: &str = "00000000-0000-0000-0000-000000000001";
const DEV_USER_LOGIN: &str = "main";

fn test_password() -> String {
    format!("pw-{}", uuid::Uuid::new_v4().simple())
}

async fn json_response(app: axum::Router, request: Request<Body>) -> (StatusCode, Value) {
    let response = app.oneshot(request).await.expect("request should succeed");
    let status = response.status();
    let body = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("response body should read");
    let payload = serde_json::from_slice(&body).expect("response should be json");
    (status, payload)
}

async fn make_auth_cookie(pool: &PgPool) -> String {
    make_auth_cookie_for_login(pool, "integration").await
}

async fn make_auth_cookie_for_login(pool: &PgPool, login: &str) -> String {
    // create a user and an access key secret, then login to obtain a session cookie
    let password = test_password();

    let user_id: String = sqlx::query(
        "INSERT INTO users (display_name, login_name)
         VALUES ($1, $2)
         RETURNING id::text AS id",
    )
    .bind("Integration Test User")
    .bind(login)
    .fetch_one(pool)
    .await
    .expect("user should insert")
    .get("id");

    let argon2 = Argon2::default();
    let secret_hash = argon2
        .hash_password(password.as_bytes())
        .expect("hash should succeed")
        .to_string();

    let _secret_id: String = sqlx::query(
        "INSERT INTO user_secrets (user_id, secret_hash, label)
         VALUES ($1::uuid, $2, $3)
         RETURNING id::text AS id",
    )
    .bind(&user_id)
    .bind(secret_hash)
    .bind(login)
    .fetch_one(pool)
    .await
    .expect("secret should insert")
    .get("id");

    let repository = DomainRepository::new(pool.clone());
    let session = login_with_credentials(&repository, login, &password, Some("PumpBuddy Test"))
        .await
        .expect("login should succeed");

    format!("__Host-pb_session={}", session.session_token)
}

async fn status_response(app: axum::Router, request: Request<Body>) -> StatusCode {
    app.oneshot(request)
        .await
        .expect("request should succeed")
        .status()
}

fn json_request(method: &str, uri: &str, cookie: &str, payload: &Value) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(uri)
        .header("cookie", cookie)
        .header("content-type", "application/json")
        .body(Body::from(payload.to_string()))
        .expect("request should build")
}

async fn make_seed_auth_cookie(pool: &PgPool) -> String {
    let password = test_password();

    let argon2 = Argon2::default();
    let secret_hash = argon2
        .hash_password(password.as_bytes())
        .expect("hash should succeed")
        .to_string();

    let _secret_id: String = sqlx::query(
        "INSERT INTO user_secrets (user_id, secret_hash, label)
         VALUES ($1::uuid, $2, $3)
         RETURNING id::text AS id",
    )
    .bind(DEV_USER_ID)
    .bind(secret_hash)
    .bind("integration")
    .fetch_one(pool)
    .await
    .expect("secret should insert")
    .get("id");

    let repository = DomainRepository::new(pool.clone());
    let session = login_with_credentials(
        &repository,
        DEV_USER_LOGIN,
        &password,
        Some("PumpBuddy Test"),
    )
    .await
    .expect("login should succeed");

    format!("__Host-pb_session={}", session.session_token)
}

// Route-level tests for workouts and active-workout were relocated to
// `backend/tests/api_workouts.rs` to align tests with feature ownership.

// @verifies REQ-0166
#[tokio::test]
async fn about_metadata_returns_build_and_legal_metadata_fields() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let auth_cookie = make_auth_cookie(&pool).await;

    let (status, payload) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/about")
            .header("cookie", auth_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    assert!(payload["app_version"].as_str().is_some());
    assert_eq!(payload["channel"], json!("stable"));

    let commit_hash_short = payload["commit_hash_short"]
        .as_str()
        .expect("commit_hash_short should be present");
    assert_ne!(commit_hash_short.trim(), "");
    assert!(commit_hash_short.len() <= 7);

    let build_timestamp = payload["build_timestamp_utc"]
        .as_str()
        .expect("build_timestamp_utc should be present");
    assert!(build_timestamp.ends_with(" UTC"));
    assert_eq!(build_timestamp.len(), "1970-01-01 00:00 UTC".len());
}

// @verifies REQ-0108, REQ-0154, REQ-0164
// @verifies REQ-0345, REQ-0344, REQ-0342
#[tokio::test]
async fn exercise_configurator_routes_enforce_user_parent_and_lifecycle_rules() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let owner_cookie = make_auth_cookie_for_login(&pool, "exercise-owner").await;
    let foreign_cookie = make_auth_cookie_for_login(&pool, "exercise-foreign").await;

    let (create_status, exercise) = json_response(
        app.clone(),
        json_request(
            "POST",
            "/api/exercises",
            &owner_cookie,
            &json!({ "name": "  Owner Exercise  " }),
        ),
    )
    .await;
    assert_eq!(create_status, StatusCode::CREATED);
    assert_eq!(exercise["name"], json!("Owner Exercise"));
    assert_eq!(exercise["status"], json!("new"));
    let exercise_id = exercise["id"].as_str().expect("exercise id").to_owned();

    let (variant_status, variant) = json_response(
        app.clone(),
        json_request(
            "POST",
            &format!("/api/exercises/{exercise_id}/variants"),
            &owner_cookie,
            &json!({
                "name": "Draft Variant",
                "requires_station": false,
                "load_input_mode": "TOTAL",
                "set_tracking_mode": "BILATERAL",
                "repetition_kind": "REPS"
            }),
        ),
    )
    .await;
    assert_eq!(variant_status, StatusCode::CREATED);
    let variant_id = variant["id"].as_str().expect("variant id").to_owned();

    let invalid_enum_status = status_response(
        app.clone(),
        json_request(
            "POST",
            &format!("/api/exercises/{exercise_id}/variants"),
            &owner_cookie,
            &json!({
                "name": "Invalid Enum",
                "requires_station": false,
                "load_input_mode": "INVALID",
                "set_tracking_mode": "BILATERAL",
                "repetition_kind": "REPS"
            }),
        ),
    )
    .await;
    assert!(invalid_enum_status.is_client_error());

    let foreign_read_status = status_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!("/api/exercises/{exercise_id}"))
            .header("cookie", &foreign_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(foreign_read_status, StatusCode::NOT_FOUND);

    let (second_exercise_status, second_exercise) = json_response(
        app.clone(),
        json_request(
            "POST",
            "/api/exercises",
            &owner_cookie,
            &json!({ "name": "Second Owner Exercise" }),
        ),
    )
    .await;
    assert_eq!(second_exercise_status, StatusCode::CREATED);
    let second_exercise_id = second_exercise["id"].as_str().expect("second exercise id");
    let cross_parent_status = status_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!(
                "/api/exercises/{second_exercise_id}/variants/{variant_id}"
            ))
            .header("cookie", &owner_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(cross_parent_status, StatusCode::NOT_FOUND);

    let owner_id: String =
        sqlx::query_scalar("SELECT user_id::text FROM exercises WHERE id = $1::uuid")
            .bind(&exercise_id)
            .fetch_one(&pool)
            .await
            .expect("exercise owner should be available");
    let plan_id: String = sqlx::query_scalar(
        "INSERT INTO training_plans (name, user_id)
         VALUES ('Referenced draft exercise plan', $1::uuid)
         RETURNING id::text",
    )
    .bind(&owner_id)
    .fetch_one(&pool)
    .await
    .expect("training plan should insert");
    let version_id: String = sqlx::query_scalar(
        "INSERT INTO training_plan_versions (training_plan_id, version_number, user_id)
         VALUES ($1::uuid, 1, $2::uuid)
         RETURNING id::text",
    )
    .bind(&plan_id)
    .bind(&owner_id)
    .fetch_one(&pool)
    .await
    .expect("training plan version should insert");
    sqlx::query(
        "INSERT INTO training_plan_exercises (
             training_plan_version_id, exercise_id, user_id, position
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, 1)",
    )
    .bind(&version_id)
    .bind(second_exercise_id)
    .bind(&owner_id)
    .execute(&pool)
    .await
    .expect("draft exercise reference should insert");
    let referenced_draft_delete_status = status_response(
        app.clone(),
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/exercises/{second_exercise_id}"))
            .header("cookie", &owner_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(referenced_draft_delete_status, StatusCode::CONFLICT);

    sqlx::query("UPDATE exercise_variants SET status = 'active' WHERE id = $1::uuid")
        .bind(&variant_id)
        .execute(&pool)
        .await
        .expect("variant should become active for lifecycle coverage");

    let (rename_status, renamed_variant) = json_response(
        app.clone(),
        json_request(
            "PATCH",
            &format!("/api/exercises/{exercise_id}/variants/{variant_id}"),
            &owner_cookie,
            &json!({ "name": "Active Variant Rename" }),
        ),
    )
    .await;
    assert_eq!(rename_status, StatusCode::OK);
    assert_eq!(renamed_variant["name"], json!("Active Variant Rename"));

    let structural_update_status = status_response(
        app.clone(),
        json_request(
            "PATCH",
            &format!("/api/exercises/{exercise_id}/variants/{variant_id}"),
            &owner_cookie,
            &json!({ "name": "Active Variant Rename", "requires_station": true }),
        ),
    )
    .await;
    assert_eq!(structural_update_status, StatusCode::CONFLICT);

    let active_variant_delete_status = status_response(
        app.clone(),
        Request::builder()
            .method("DELETE")
            .uri(format!(
                "/api/exercises/{exercise_id}/variants/{variant_id}"
            ))
            .header("cookie", &owner_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(active_variant_delete_status, StatusCode::CONFLICT);

    sqlx::query("UPDATE exercises SET status = 'active' WHERE id = $1::uuid")
        .bind(&exercise_id)
        .execute(&pool)
        .await
        .expect("exercise should become active for lifecycle coverage");
    let active_exercise_delete_status = status_response(
        app,
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/exercises/{exercise_id}"))
            .header("cookie", &owner_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(active_exercise_delete_status, StatusCode::CONFLICT);
}

// @verifies REQ-0383, REQ-0384
#[tokio::test]
async fn training_plan_detail_and_options_routes_expose_separate_projections() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let auth_cookie = make_seed_auth_cookie(&pool).await;

    let (detail_status, detail_payload) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/training-plans/30000000-0000-0000-0000-000000000001")
            .header("cookie", auth_cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(detail_status, StatusCode::OK);
    assert_eq!(
        detail_payload["id"],
        json!("30000000-0000-0000-0000-000000000001")
    );
    assert!(detail_payload["selected_gym_id"].is_null());
    assert!(detail_payload["is_executable"].is_null());
    assert!(detail_payload["execution_status"].is_null());
    assert!(detail_payload["execution_summary"].is_null());
    assert!(detail_payload["exercises"].is_array());
    assert!(
        detail_payload["exercises"]
            .as_array()
            .expect("detail exercises should be an array")
            .iter()
            .all(|exercise| {
                exercise["training_plan_exercise_id"].is_string()
                    && exercise["exercise_name"].is_string()
                    && exercise["exercise_position"].is_number()
                    && exercise["configured_variant_count"].is_number()
                    && exercise["executable_variant_count"].is_null()
                    && exercise["execution_status"].is_null()
                    && exercise.get("variant_id").is_none()
                    && exercise["variants"]
                        .as_array()
                        .expect("detail exercise variants should be an array")
                        .iter()
                        .all(|variant| {
                            variant["id"].is_string()
                                && variant["variant_id"].is_string()
                                && variant["variant_name"].is_string()
                                && variant["requires_station"].is_boolean()
                                && variant["availability"].is_null()
                                && variant["compatible_stations"]
                                    .as_array()
                                    .expect("no-gym detail should not expose station options")
                                    .is_empty()
                        })
            })
    );

    sqlx::query(
        "INSERT INTO exercise_variants (
             id,
             exercise_id,
             name,
             requires_station,
             load_input_mode,
             set_tracking_mode,
             repetition_kind,
             user_id
         ) VALUES (
             '9f000000-0000-0000-0000-000000000001'::uuid,
             '10000000-0000-0000-0000-00000000000c'::uuid,
             'Garage-Only Bench Press',
             TRUE,
             'TOTAL',
             'BILATERAL',
             'REPS',
             $1::uuid
         )",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("unavailable exercise variant should insert");

    sqlx::query(
        "INSERT INTO training_plan_exercise_variants (
             id,
             training_plan_exercise_id,
             exercise_variant_id,
             selection_order,
             user_id
         ) VALUES (
             '9f000000-0000-0000-0000-000000000002'::uuid,
             '32000000-0000-0000-0000-000000000007'::uuid,
             '9f000000-0000-0000-0000-000000000001'::uuid,
             2,
             $1::uuid
         )",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("unavailable plan exercise variant should insert");

    sqlx::query(
        "INSERT INTO training_plan_exercise_variant_guidance_overrides (
             training_plan_id, exercise_id, exercise_variant_id, rep_min, rep_max, target_sets, user_id
         )
         SELECT tpv.training_plan_id, tpe.exercise_id, $1::uuid, 6, 10, 3, tpe.user_id
         FROM training_plan_exercises tpe
         JOIN training_plan_versions tpv ON tpv.id = tpe.training_plan_version_id
         WHERE tpe.id = $2::uuid",
    )
    .bind("9f000000-0000-0000-0000-000000000001")
    .bind("32000000-0000-0000-0000-000000000007")
    .execute(&pool)
    .await
    .expect("unavailable variant guidance should insert");

    let selected_gym_uri = "/api/training-plans/30000000-0000-0000-0000-000000000002?gymId=50000000-0000-0000-0000-000000000001";
    let (selected_detail_status, selected_detail_payload) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(selected_gym_uri)
            .header("cookie", auth_cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(selected_detail_status, StatusCode::OK);
    assert_eq!(
        selected_detail_payload["selected_gym_id"],
        json!("50000000-0000-0000-0000-000000000001")
    );
    assert!(selected_detail_payload["is_executable"].is_boolean());
    assert!(selected_detail_payload["execution_status"].is_string());
    assert!(selected_detail_payload["execution_summary"].is_string());

    let selected_exercises = selected_detail_payload["exercises"]
        .as_array()
        .expect("selected-gym detail exercises should be an array");
    assert!(selected_exercises.iter().all(|exercise| {
        exercise["executable_variant_count"].is_number()
            && exercise["execution_status"].is_string()
            && exercise["variants"].is_array()
    }));

    let selected_variants = selected_exercises
        .iter()
        .flat_map(|exercise| {
            exercise["variants"]
                .as_array()
                .expect("selected-gym exercise variants should be an array")
        })
        .collect::<Vec<_>>();
    assert!(selected_variants.iter().any(|variant| {
        variant["availability"] == json!("AVAILABLE")
            && variant["requires_station"] == json!(true)
            && !variant["compatible_stations"]
                .as_array()
                .expect("available station variant should include station options")
                .is_empty()
    }));
    assert!(selected_variants.iter().any(|variant| {
        variant["availability"] == json!("AVAILABLE")
            && variant["requires_station"] == json!(false)
            && variant["compatible_stations"]
                .as_array()
                .expect("stationless variants should not include station options")
                .is_empty()
    }));
    assert!(selected_variants.iter().any(|variant| {
        variant["id"] == json!("9f000000-0000-0000-0000-000000000002")
            && variant["availability"] == json!("NOT_AVAILABLE")
            && variant["compatible_stations"]
                .as_array()
                .expect("unavailable variant should not include station options")
                .is_empty()
    }));

    let (options_status, options_payload) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/training-plans/30000000-0000-0000-0000-000000000002/options?gymId=50000000-0000-0000-0000-000000000001")
            .header("cookie", auth_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(options_status, StatusCode::OK);
    assert_eq!(
        options_payload["training_plan_id"],
        json!("30000000-0000-0000-0000-000000000002")
    );
    assert_eq!(
        options_payload["gym_id"],
        json!("50000000-0000-0000-0000-000000000001")
    );
    assert!(
        options_payload["exercise_variants"]
            .as_array()
            .expect("options payload should include exercise variants")
            .iter()
            .all(|variant| {
                variant["training_plan_exercise_id"].is_string()
                    && variant["variant_id"].is_string()
                    && variant["variant_name"].is_string()
            })
    );
    assert!(
        !options_payload["exercise_variants"]
            .as_array()
            .expect("options payload should include exercise variants")
            .iter()
            .any(|variant| variant["id"] == json!("9f000000-0000-0000-0000-000000000002"))
    );
}

// @verifies REQ-0164, REQ-0377, REQ-0379, REQ-0387
#[tokio::test]
async fn training_plan_save_applies_guidance_for_a_newly_added_variant() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let auth_cookie = make_seed_auth_cookie(&pool).await;

    let (create_status, created) = json_response(
        app.clone(),
        json_request(
            "POST",
            "/api/training-plans",
            &auth_cookie,
            &json!({
                "name": "Guidance Save Coverage",
                "exercises": [{
                    "exercise_id": "10000000-0000-0000-0000-000000000003",
                    "allowed_variant_ids": ["20000000-0000-0000-0000-000000000003"]
                }]
            }),
        ),
    )
    .await;
    assert_eq!(create_status, StatusCode::CREATED);
    let training_plan_id = created["training_plan_id"]
        .as_str()
        .expect("created plan id")
        .to_owned();

    let (save_status, saved) = json_response(
        app.clone(),
        json_request(
            "PUT",
            &format!("/api/training-plans/{training_plan_id}"),
            &auth_cookie,
            &json!({
                "name": "Guidance Save Coverage",
                "exercises": [{
                    "exercise_id": "10000000-0000-0000-0000-000000000003",
                    "allowed_variant_ids": [
                        "20000000-0000-0000-0000-000000000003",
                        "20000000-0000-0000-0000-000000000017"
                    ]
                }],
                "guidance": {
                    "exercises": [{
                        "exercise_id": "10000000-0000-0000-0000-000000000003",
                        "defaults": { "rep_min": 8, "rep_max": 12, "target_sets": 3 },
                        "variant_overrides": [{
                            "variant_id": "20000000-0000-0000-0000-000000000017",
                            "guidance": { "rep_min": 6, "rep_max": 10, "target_sets": 4 }
                        }]
                    }]
                }
            }),
        ),
    )
    .await;
    assert_eq!(save_status, StatusCode::OK);
    assert_eq!(saved["created_new_version"], json!(false));
    assert_eq!(saved["version_number"], json!(1));

    let version_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM training_plan_versions WHERE training_plan_id = $1::uuid",
    )
    .bind(&training_plan_id)
    .fetch_one(&pool)
    .await
    .expect("version count should be readable");
    assert_eq!(version_count, 1);

    let (detail_status, detail) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri(format!("/api/training-plans/{training_plan_id}"))
            .header("cookie", auth_cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(detail_status, StatusCode::OK);
    let exercise = detail["exercises"]
        .as_array()
        .expect("detail exercises")
        .first()
        .expect("configured exercise");
    assert_eq!(
        exercise["default_guidance"],
        json!({
            "rep_min": 8,
            "rep_max": 12,
            "target_sets": 3
        })
    );
    let override_variant = exercise["variants"]
        .as_array()
        .expect("detail variants")
        .iter()
        .find(|variant| variant["variant_id"] == json!("20000000-0000-0000-0000-000000000017"))
        .expect("newly added variant");
    assert_eq!(
        override_variant["guidance_override"],
        json!({
            "rep_min": 6,
            "rep_max": 10,
            "target_sets": 4
        })
    );
    assert_eq!(
        override_variant["effective_guidance"],
        override_variant["guidance_override"]
    );
}

// @verifies REQ-1201, REQ-1202
#[tokio::test]
async fn training_plan_save_preserves_omitted_set_drop_and_clears_explicit_null() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let app = app_router(AppState {
        repository: DomainRepository::new(db.pool.clone()),
    });
    let auth_cookie = make_seed_auth_cookie(&db.pool).await;
    let exercise_id = "10000000-0000-0000-0000-000000000003";
    let mut request = json!({
        "name": "Set Drop Coverage",
        "exercises": [{
            "exercise_id": exercise_id,
            "allowed_variant_ids": ["20000000-0000-0000-0000-000000000003"]
        }],
        "guidance": {
            "exercises": [{
                "exercise_id": exercise_id,
                "defaults": { "rep_min": 8, "rep_max": 12, "target_sets": 3 },
                "set_drop_percent": 0,
                "variant_overrides": []
            }]
        }
    });
    let (status, created) = json_response(
        app.clone(),
        json_request("POST", "/api/training-plans", &auth_cookie, &request),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let plan_id = created["training_plan_id"].as_str().expect("plan id");
    let uri = format!("/api/training-plans/{plan_id}");

    for (field, expected_status, stored_value) in [
        (Some(json!(-1)), StatusCode::BAD_REQUEST, json!(0)),
        (Some(json!(31)), StatusCode::BAD_REQUEST, json!(0)),
        (None, StatusCode::OK, json!(0)),
        (Some(Value::Null), StatusCode::OK, Value::Null),
    ] {
        let guidance = request["guidance"]["exercises"][0]
            .as_object_mut()
            .expect("exercise guidance");
        guidance.remove("set_drop_percent");
        if let Some(value) = field {
            guidance.insert("set_drop_percent".to_owned(), value);
        }
        let (status, response) = json_response(
            app.clone(),
            json_request("PUT", &uri, &auth_cookie, &request),
        )
        .await;
        assert_eq!(status, expected_status);
        if status == StatusCode::BAD_REQUEST {
            assert_eq!(
                response["message"],
                "set_drop_percent must be between 0 and 30"
            );
        }

        let (status, detail) = json_response(
            app.clone(),
            json_request("GET", &uri, &auth_cookie, &Value::Null),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            detail["exercises"][0].get("set_drop_percent"),
            Some(&stored_value)
        );
    }
}
