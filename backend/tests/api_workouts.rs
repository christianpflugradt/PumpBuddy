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
const USER_B_ID: &str = "00000000-0000-0000-0000-000000000012";
const USER_B_EXERCISE_ID: &str = "10000000-0000-0000-0000-000000009901";
const USER_B_VARIANT_ID: &str = "20000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_ID: &str = "30000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_VERSION_ID: &str = "31000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_EXERCISE_ID: &str = "32000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_EXERCISE_VARIANT_ID: &str = "33000000-0000-0000-0000-000000009901";
const USER_B_LOAD_PROFILE_ID: &str = "40000000-0000-0000-0000-000000009901";
const USER_B_GYM_ID: &str = "50000000-0000-0000-0000-000000009901";
const USER_B_STATION_ID: &str = "51000000-0000-0000-0000-000000009901";
const PROFILE_LOAD_MATCH_TOLERANCE_KG: f64 = 0.01;

fn test_password() -> String {
    format!("pw-{}", uuid::Uuid::new_v4().simple())
}

fn create_active_workout_payload() -> Value {
    json!({
        "training_plan_id": "30000000-0000-0000-0000-000000000001",
        "gym_id": null,
        "started_at": "2026-02-01T09:00:00Z"
    })
}

fn create_configured_gym_active_workout_payload() -> Value {
    json!({
        "training_plan_id": "30000000-0000-0000-0000-000000000001",
        "gym_id": "50000000-0000-0000-0000-000000000001",
        "started_at": "2026-02-01T09:00:00Z"
    })
}

fn complete_active_workout_payload() -> Value {
    json!({
        "completed_at": "2026-02-01T09:30:00Z"
    })
}

fn create_free_mode_active_workout_start_payload() -> Value {
    json!({
        "training_plan_id": "30000000-0000-0000-0000-000000000001",
        "gym_id": null,
        "started_at": "2026-02-02T09:00:00Z"
    })
}

fn create_workout_payload() -> Value {
    json!({
        "training_plan_id": "30000000-0000-0000-0000-000000000001",
        "gym_id": "50000000-0000-0000-0000-000000000001",
        "started_at": "2026-01-15T09:00:00Z",
        "completed_at": "2026-01-15T09:20:00Z",
        "exercises": [
            {
                "training_plan_exercise_id": "32000000-0000-0000-0000-000000000001",
                "position": 1,
                "selected_training_plan_exercise_variant_id": "33000000-0000-0000-0000-000000000001",
                "selected_variant_id": "20000000-0000-0000-0000-000000000001",
                "selected_station_id": "50000000-0000-0000-0000-000000000001",
                "set": {
                    "load_value": 20.0,
                    "repetition_kind": "REPS",
                    "repetition_value": 10
                }
            }
        ]
    })
}

fn create_load_profile_payload(name: &str) -> Value {
    json!({
        "name": name,
        "weight_unit": "KG",
        "definition": {
            "kind": "fixed_list",
            "values": [5.0, 10.0, 15.0]
        }
    })
}

fn suggested_set_for_position(body: &Value, position: i64) -> &Value {
    body["workout"]["exercises"]
        .as_array()
        .and_then(|exercises| {
            exercises
                .iter()
                .find(|exercise| exercise["position"] == json!(position))
        })
        .map(|exercise| &exercise["suggested_set"])
        .expect("suggested_set should exist for exercise position")
}

fn exercise_for_position(body: &Value, position: i64) -> &Value {
    body["workout"]["exercises"]
        .as_array()
        .and_then(|exercises| {
            exercises
                .iter()
                .find(|exercise| exercise["position"] == json!(position))
        })
        .expect("exercise should exist for position")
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

async fn authorized_json(
    app: &axum::Router,
    cookie: &str,
    method: &str,
    uri: &str,
    payload: Option<Value>,
) -> (StatusCode, Value) {
    json_response(
        app.clone(),
        Request::builder()
            .method(method)
            .uri(uri)
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(payload.map_or_else(Body::empty, |value| Body::from(value.to_string())))
            .expect("request should build"),
    )
    .await
}

fn exercise_names_in_order(body: &Value) -> Vec<String> {
    body["workout"]["exercises"]
        .as_array()
        .expect("exercises should be an array")
        .iter()
        .map(|exercise| {
            exercise["exercise_name"]
                .as_str()
                .expect("exercise_name should be a string")
                .to_owned()
        })
        .collect()
}

async fn empty_response_status(app: axum::Router, request: Request<Body>) -> StatusCode {
    app.oneshot(request)
        .await
        .expect("request should succeed")
        .status()
}

fn array_entry_position(rows: &[Value], name: &str) -> usize {
    rows.iter()
        .position(|row| row["name"] == json!(name))
        .expect("expected row should exist")
}

async fn make_auth_cookie(pool: &PgPool) -> String {
    // Seed data in runtime/database/10-seed-dev.sql belongs to the dev user.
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

async fn clear_user_workout_history(pool: &PgPool, user_id: &str) {
    sqlx::query("DELETE FROM workout_sets WHERE user_id = $1::uuid")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("workout set cleanup should succeed");

    sqlx::query("DELETE FROM workout_exercises WHERE user_id = $1::uuid")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("workout exercise cleanup should succeed");

    sqlx::query("DELETE FROM workouts WHERE user_id = $1::uuid")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("workout cleanup should succeed");
}

async fn insert_user_b_owned_workout_reference_fixture(pool: &PgPool) {
    sqlx::query(
        "INSERT INTO users (id, display_name, login_name)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_ID)
    .bind("User B")
    .bind("user-b")
    .execute(pool)
    .await
    .expect("user-b insert should succeed");

    sqlx::query(
        "INSERT INTO exercises (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_EXERCISE_ID)
    .bind(USER_B_ID)
    .bind("User B API Exercise")
    .execute(pool)
    .await
    .expect("user-b exercise insert should succeed");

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
         )
         VALUES ($1::uuid, $2::uuid, $3, TRUE, 'TOTAL', 'BILATERAL', 'REPS', $4::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_VARIANT_ID)
    .bind(USER_B_EXERCISE_ID)
    .bind("User B API Variant")
    .bind(USER_B_ID)
    .execute(pool)
    .await
    .expect("user-b variant insert should succeed");

    sqlx::query(
        "INSERT INTO training_plans (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_ID)
    .bind(USER_B_ID)
    .bind("Foreign User Plan")
    .execute(pool)
    .await
    .expect("user-b training plan insert should succeed");

    sqlx::query(
        "INSERT INTO training_plan_versions (id, training_plan_id, version_number, user_id)
         VALUES ($1::uuid, $2::uuid, $3, $4::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_TRAINING_PLAN_ID)
    .bind(1_i32)
    .bind(USER_B_ID)
    .execute(pool)
    .await
    .expect("user-b training plan version insert should succeed");

    sqlx::query(
        "INSERT INTO training_plan_exercises (
             id,
             training_plan_version_id,
             exercise_id,
             user_id,
             position
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_EXERCISE_ID)
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_EXERCISE_ID)
    .bind(USER_B_ID)
    .bind(1_i32)
    .execute(pool)
    .await
    .expect("user-b training plan exercise insert should succeed");

    sqlx::query(
        "INSERT INTO training_plan_exercise_variants (
             id,
             training_plan_exercise_id,
             exercise_variant_id,
             selection_order,
             user_id
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, 1, $4::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_EXERCISE_VARIANT_ID)
    .bind(USER_B_TRAINING_PLAN_EXERCISE_ID)
    .bind(USER_B_VARIANT_ID)
    .bind(USER_B_ID)
    .execute(pool)
    .await
    .expect("user-b training plan option insert should succeed");

    sqlx::query(
        "INSERT INTO training_plan_exercise_guidance (
             training_plan_id, exercise_id, rep_min, rep_max, target_sets, user_id
         ) VALUES ($1::uuid, $2::uuid, 8, 12, 3, $3::uuid)
         ON CONFLICT (training_plan_id, exercise_id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_ID)
    .bind(USER_B_EXERCISE_ID)
    .bind(USER_B_ID)
    .execute(pool)
    .await
    .expect("user-b training plan guidance insert should succeed");

    sqlx::query(
        "INSERT INTO load_profiles (id, user_id, name, weight_unit, definition)
         VALUES ($1::uuid, $2::uuid, $3, 'KG', $4::jsonb)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_LOAD_PROFILE_ID)
    .bind(USER_B_ID)
    .bind("User B API Profile")
    .bind(r#"{"kind":"fixed_list","values":[5,10,15]}"#)
    .execute(pool)
    .await
    .expect("user-b load profile insert should succeed");

    sqlx::query(
        "INSERT INTO gyms (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_GYM_ID)
    .bind(USER_B_ID)
    .bind("User B API Gym")
    .execute(pool)
    .await
    .expect("user-b gym insert should succeed");

    sqlx::query(
        "INSERT INTO equipment_stations (id, user_id, gym_id, name, load_profile_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_STATION_ID)
    .bind(USER_B_ID)
    .bind(USER_B_GYM_ID)
    .bind("User B API Station")
    .bind(USER_B_LOAD_PROFILE_ID)
    .execute(pool)
    .await
    .expect("user-b station insert should succeed");
}

async fn insert_user_b_active_workout(pool: &PgPool, workout_id: &str) {
    clear_user_workout_history(pool, USER_B_ID).await;
    insert_user_b_owned_workout_reference_fixture(pool).await;

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at,
            current_exercise_position
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, NULL, $6)",
    )
    .bind(workout_id)
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_GYM_ID)
    .bind(USER_B_ID)
    .bind("2026-02-02T09:00:00Z")
    .bind(1_i32)
    .execute(pool)
    .await
    .expect("user-b active workout insert should succeed");
}

#[tokio::test]
async fn gym_routes_return_list_metadata_and_detail_projection() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });

    clear_user_workout_history(&pool, DEV_USER_ID).await;
    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at,
            current_exercise_position
         )
         VALUES (
            $1::uuid,
            '31000000-0000-0000-0000-000000000001'::uuid,
            '50000000-0000-0000-0000-000000000002'::uuid,
            $2::uuid,
            '2026-05-01T09:00:00Z'::timestamptz,
            '2026-05-01T10:00:00Z'::timestamptz,
            1
         )",
    )
    .bind("5a000000-0000-0000-0000-0000000000aa")
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("completed workout should insert");

    sqlx::query(
        "INSERT INTO user_preferences (user_id, preference_key, preference_value)
         VALUES ($1::uuid, 'favorite_gym_id', $2)
         ON CONFLICT (user_id, preference_key)
         DO UPDATE SET preference_value = EXCLUDED.preference_value",
    )
    .bind(DEV_USER_ID)
    .bind("50000000-0000-0000-0000-000000000002")
    .execute(&pool)
    .await
    .expect("favorite gym preference should upsert");

    let cookie = make_auth_cookie(&pool).await;
    let (status, gyms_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/gyms")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let gyms = gyms_body.as_array().expect("gyms response should be array");
    assert_eq!(gyms.len(), 2);
    assert_eq!(gyms[0]["id"], json!("50000000-0000-0000-0000-000000000002"));
    assert_eq!(gyms[0]["station_count"], json!(8));
    assert_eq!(gyms[0]["last_visited_at"], json!("2026-05-01 10:00:00+00"));
    assert_eq!(gyms[1]["id"], json!("50000000-0000-0000-0000-000000000001"));
    assert_eq!(gyms[1]["station_count"], json!(9));
    assert_eq!(gyms[1]["last_visited_at"], Value::Null);

    let (status, detail_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/gyms/50000000-0000-0000-0000-000000000001")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail_body["name"], json!("Countryside Core Club"));
    assert_eq!(detail_body["station_count"], json!(9));
    assert_eq!(detail_body["stations"][0]["name"], json!("Barbell Rack"));

    let groups = detail_body["exercise_groups"]
        .as_array()
        .expect("exercise groups should be array");
    let nordic_curl = groups
        .iter()
        .find(|group| group["exercise_name"] == json!("Nordic Curl"))
        .and_then(|group| group["variants"].as_array())
        .and_then(|variants| variants.first())
        .expect("stationless Nordic Curl row should exist");
    assert_eq!(nordic_curl["requires_station"], json!(false));
    assert_eq!(nordic_curl["station_availability"], json!("STATIONLESS"));
    assert_eq!(nordic_curl["station_options"], json!([]));

    let pallof_press = groups
        .iter()
        .find(|group| group["exercise_name"] == json!("Pallof Press"))
        .and_then(|group| group["variants"].as_array())
        .and_then(|variants| variants.first())
        .expect("multi-station Pallof Press row should exist");
    assert_eq!(pallof_press["requires_station"], json!(true));
    assert_eq!(pallof_press["station_availability"], json!("MULTI_STATION"));
    assert_eq!(pallof_press["station_options"].as_array().unwrap().len(), 3);

    let (status, station_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(
                "/api/gyms/50000000-0000-0000-0000-000000000001/stations/50000000-0000-0000-0000-000000000001",
            )
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(station_body["gym_name"], json!("Countryside Core Club"));
    assert_eq!(station_body["station_name"], json!("Barbell Rack"));
    assert_eq!(
        station_body["load_profile"]["definition_kind"],
        json!("formula")
    );
    let possible_loads = station_body["load_profile"]["possible_loads_kg"]
        .as_array()
        .expect("possible loads should be array");
    assert_eq!(possible_loads.first(), Some(&json!(20.0)));
    assert_eq!(possible_loads.last(), Some(&json!(200.0)));
    assert!(
        possible_loads
            .iter()
            .all(|load| load.as_f64().is_some_and(|value| value <= 200.0 + 1e-9))
    );
    let station_groups = station_body["suitable_variant_groups"]
        .as_array()
        .expect("station variant groups should be array");
    let station_group_names: Vec<&str> = station_groups
        .iter()
        .map(|group| group["exercise_name"].as_str().unwrap())
        .collect();
    assert_eq!(station_group_names, vec!["Bench Press", "Deadlift"]);

    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(
                "/api/gyms/50000000-0000-0000-0000-000000000002/stations/50000000-0000-0000-0000-000000000001",
            )
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], "Gym station not found");

    sqlx::query(
        "INSERT INTO gyms (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)",
    )
    .bind("5f000000-0000-0000-0000-0000000000aa")
    .bind(USER_B_ID)
    .bind("Foreign Detail Gym")
    .execute(&pool)
    .await
    .expect("foreign gym insert should succeed");

    sqlx::query(
        "INSERT INTO load_profiles (id, user_id, name, weight_unit, definition)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5::jsonb)",
    )
    .bind("4f000000-0000-0000-0000-0000000000aa")
    .bind(USER_B_ID)
    .bind("Foreign API Station Profile")
    .bind("KG")
    .bind(r#"{"kind":"fixed_list","values":[5.0,10.0]}"#)
    .execute(&pool)
    .await
    .expect("foreign load profile insert should succeed");

    sqlx::query(
        "INSERT INTO equipment_stations (id, user_id, gym_id, name, load_profile_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid)",
    )
    .bind("6f000000-0000-0000-0000-0000000000aa")
    .bind(USER_B_ID)
    .bind("5f000000-0000-0000-0000-0000000000aa")
    .bind("Foreign API Station")
    .bind("4f000000-0000-0000-0000-0000000000aa")
    .execute(&pool)
    .await
    .expect("foreign station insert should succeed");

    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/gyms/5f000000-0000-0000-0000-0000000000aa")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], "Gym not found");

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri(
                "/api/gyms/5f000000-0000-0000-0000-0000000000aa/stations/6f000000-0000-0000-0000-0000000000aa",
            )
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], "Gym station not found");
}

// @verifies REQ-0125, REQ-0154, REQ-0164, REQ-0165, REQ-0342, REQ-0348, REQ-0359, REQ-0362
#[tokio::test]
async fn gym_write_routes_enforce_authenticated_draft_lifecycle() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let name = format!("API Draft Gym {}", uuid::Uuid::new_v4().simple());

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/gyms")
            .header("content-type", "application/json")
            .body(Body::from(json!({ "name": &name }).to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/gyms")
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": &name, "status": "active" }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (status, created) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/gyms")
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": format!("  {name}  ") }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created["name"], json!(name));
    assert_eq!(created["status"], json!("new"));
    let gym_id = created["id"].as_str().expect("created gym id").to_owned();

    let inactive_id = "5f000000-0000-0000-0000-0000000000d6";
    sqlx::query(
        "INSERT INTO gyms (id, user_id, name, status)
         VALUES ($1::uuid, $2::uuid, $3, 'inactive')",
    )
    .bind(inactive_id)
    .bind(DEV_USER_ID)
    .bind("API Inactive Gym")
    .execute(&pool)
    .await
    .expect("inactive gym fixture should insert");

    let (status, gyms) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/gyms")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(
        gyms.as_array()
            .expect("gym list should be an array")
            .iter()
            .any(|gym| { gym["id"] == json!(gym_id) && gym["status"] == json!("new") })
    );
    assert!(
        gyms.as_array()
            .expect("gym list should be an array")
            .iter()
            .any(|gym| {
                gym["id"] == json!("50000000-0000-0000-0000-000000000001")
                    && gym["status"] == json!("active")
            })
    );

    let (status, inactive) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!("/api/gyms/{inactive_id}"))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(inactive["status"], json!("inactive"));

    let (status, _) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/gyms")
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": name.to_uppercase() }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/gyms/{inactive_id}"))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!("/api/gyms/{gym_id}"))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": "No Status", "status": "active" }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (status, updated) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!("/api/gyms/{gym_id}"))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": "Updated API Draft Gym" }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["name"], json!("Updated API Draft Gym"));
    assert_eq!(updated["status"], json!("new"));

    insert_user_b_owned_workout_reference_fixture(&pool).await;
    let (status, _) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!("/api/gyms/{USER_B_GYM_ID}"))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(json!({ "name": "Foreign Gym" }).to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/gyms/{USER_B_GYM_ID}"))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("DELETE")
            .uri("/api/gyms/50000000-0000-0000-0000-000000000001")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    let status = empty_response_status(
        app,
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/gyms/{gym_id}"))
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
}

// @verifies REQ-0154, REQ-0164, REQ-0165
// @verifies REQ-0365, REQ-0366, REQ-0364
#[tokio::test]
async fn configurator_station_routes_enforce_scope_validation_lifecycle_and_profile_eligibility() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let gym_name = format!("Station API Gym {}", uuid::Uuid::new_v4().simple());

    let (status, gym) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/gyms")
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(json!({ "name": gym_name }).to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let gym_id = gym["id"].as_str().expect("created gym id").to_owned();

    let active_profile_id = "4f000000-0000-0000-0000-000000000701";
    let alternate_profile_id = "4f000000-0000-0000-0000-000000000702";
    let inactive_profile_id = "4f000000-0000-0000-0000-000000000703";
    sqlx::query(
        "INSERT INTO load_profiles (id, user_id, name, status, weight_unit, definition)
         VALUES
           ($1::uuid, $2::uuid, 'Station API Active', 'active', 'KG', $4::jsonb),
           ($3::uuid, $2::uuid, 'Station API Alternate', 'new', 'KG', $4::jsonb),
           ($5::uuid, $2::uuid, 'Station API Retired', 'inactive', 'KG', $4::jsonb)",
    )
    .bind(active_profile_id)
    .bind(DEV_USER_ID)
    .bind(alternate_profile_id)
    .bind(r#"{"kind":"fixed_list","values":[5,10]}"#)
    .bind(inactive_profile_id)
    .execute(&pool)
    .await
    .expect("station profile fixtures should insert");

    let station_base = format!("Station API {}", uuid::Uuid::new_v4().simple());
    let (status, created) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/gyms/{gym_id}/configurator-stations"))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": format!("  {station_base}  "), "load_profile_id": active_profile_id }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created["name"], json!(station_base));
    assert_eq!(created["status"], json!("new"));
    assert_eq!(created["load_profile"]["id"], json!(active_profile_id));
    let draft_station_id = created["id"]
        .as_str()
        .expect("created station id")
        .to_owned();

    let (status, stations) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!("/api/gyms/{gym_id}/configurator-stations"))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(
        stations
            .as_array()
            .expect("station list should be an array")
            .iter()
            .any(|station| station["id"] == json!(draft_station_id)
                && station["gym_id"] == json!(gym_id),)
    );

    for (payload, expected_status) in [
        (
            json!({ "name": " ", "load_profile_id": active_profile_id }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "name": station_base, "load_profile_id": active_profile_id }),
            StatusCode::CONFLICT,
        ),
        (
            json!({ "name": "Retired Assignment", "load_profile_id": inactive_profile_id }),
            StatusCode::NOT_FOUND,
        ),
    ] {
        let (status, _) = json_response(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri(format!("/api/gyms/{gym_id}/configurator-stations"))
                .header("cookie", cookie.clone())
                .header("content-type", "application/json")
                .body(Body::from(payload.to_string()))
                .expect("request should build"),
        )
        .await;
        assert_eq!(status, expected_status);
    }

    let (status, updated) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{draft_station_id}"
            ))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": "Updated Draft Station", "load_profile_id": alternate_profile_id })
                    .to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["load_profile"]["id"], json!(alternate_profile_id));

    let active_station_id = "6f000000-0000-0000-0000-000000000701";
    sqlx::query(
        "INSERT INTO equipment_stations (id, user_id, gym_id, name, load_profile_id, status)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'Station API Historical', $4::uuid, 'active')",
    )
    .bind(active_station_id)
    .bind(DEV_USER_ID)
    .bind(&gym_id)
    .bind(active_profile_id)
    .execute(&pool)
    .await
    .expect("active station fixture should insert");

    let (status, renamed) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{active_station_id}"
            ))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": "Renamed Historical Station" }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(renamed["status"], json!("active"));

    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!("/api/gyms/{gym_id}/configurator-stations/{active_station_id}"))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(json!({ "name": "Blocked Historical Change", "load_profile_id": alternate_profile_id }).to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(
        body["message"],
        json!("Only draft stations can change load profile")
    );

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("DELETE")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{active_station_id}"
            ))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    let inactive_station_id = "6f000000-0000-0000-0000-000000000702";
    sqlx::query(
        "INSERT INTO equipment_stations (id, user_id, gym_id, name, load_profile_id, status)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'Station API Retired', $4::uuid, 'inactive')",
    )
    .bind(inactive_station_id)
    .bind(DEV_USER_ID)
    .bind(&gym_id)
    .bind(inactive_profile_id)
    .execute(&pool)
    .await
    .expect("inactive station fixture should insert");

    let (status, inactive_station) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{inactive_station_id}"
            ))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(inactive_station["status"], json!("inactive"));
    assert_eq!(
        inactive_station["load_profile"]["id"],
        json!(inactive_profile_id)
    );
    assert_eq!(
        inactive_station["load_profile"]["status"],
        json!("inactive")
    );

    let (status, renamed) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{inactive_station_id}"
            ))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": "Renamed Retired Station" }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(renamed["name"], json!("Renamed Retired Station"));
    assert_eq!(renamed["load_profile"]["id"], json!(inactive_profile_id));

    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{inactive_station_id}"
            ))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "name": "Blocked Retired Change", "load_profile_id": active_profile_id })
                    .to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(
        body["message"],
        json!("Only draft stations can change load profile")
    );

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("DELETE")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{inactive_station_id}"
            ))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!("/api/gyms/50000000-0000-0000-0000-000000000001/configurator-stations/{draft_station_id}"))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    insert_user_b_owned_workout_reference_fixture(&pool).await;
    let status = empty_response_status(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!(
                "/api/gyms/{USER_B_GYM_ID}/configurator-stations/{USER_B_STATION_ID}"
            ))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let status = empty_response_status(
        app,
        Request::builder()
            .method("DELETE")
            .uri(format!(
                "/api/gyms/{gym_id}/configurator-stations/{draft_station_id}"
            ))
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
}

// @verifies REQ-0355, REQ-0362
#[tokio::test]
async fn load_profile_routes_list_user_scoped_summaries_with_inactive_rows_last() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    sqlx::query(
        "INSERT INTO users (id, display_name, login_name)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_ID)
    .bind("User B")
    .bind("user-b")
    .execute(&pool)
    .await
    .expect("user-b insert should succeed");

    sqlx::query(
        "INSERT INTO load_profiles (id, user_id, name, status, weight_unit, definition)
         VALUES
           ($1::uuid, $2::uuid, $3, 'new', 'KG', $4::jsonb),
           ($5::uuid, $2::uuid, $6, 'active', 'LBS', $7::jsonb),
           ($8::uuid, $2::uuid, $9, 'active', 'KG', $10::jsonb),
           ($11::uuid, $2::uuid, $12, 'new', 'KG', $13::jsonb),
           ($14::uuid, $2::uuid, $15, 'inactive', 'KG', $16::jsonb),
           ($17::uuid, $18::uuid, $19, 'active', 'KG', $20::jsonb)",
    )
    .bind("4f000000-0000-0000-0000-000000000101")
    .bind(DEV_USER_ID)
    .bind("Bravo Configurator Draft")
    .bind(r#"{"kind":"formula","min":10,"step":2.5}"#)
    .bind("4f000000-0000-0000-0000-000000000102")
    .bind("alpha configurator active")
    .bind(r#"{"kind":"fixed_list","values":[10,20,30]}"#)
    .bind("4f000000-0000-0000-0000-000000000103")
    .bind("Alpha Configurator Builder")
    .bind(r#"{"kind":"fixed_list","values":[5,15,25]}"#)
    .bind("4f000000-0000-0000-0000-000000000104")
    .bind("alpha configurator zeta draft")
    .bind(r#"{"kind":"fixed_list","values":[12,24,36]}"#)
    .bind("4f000000-0000-0000-0000-000000000105")
    .bind("0 Retired Profile")
    .bind(r#"{"kind":"fixed_list","values":[5,15,25]}"#)
    .bind("4f000000-0000-0000-0000-000000000106")
    .bind(USER_B_ID)
    .bind("Foreign Configurator Profile")
    .bind(r#"{"kind":"fixed_list","values":[2,4,6]}"#)
    .execute(&pool)
    .await
    .expect("load profiles should insert");

    sqlx::query(
        "INSERT INTO gyms (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind("5f000000-0000-0000-0000-000000000101")
    .bind(USER_B_ID)
    .bind("Foreign Profile Gym")
    .execute(&pool)
    .await
    .expect("foreign gym insert should succeed");

    sqlx::query(
        "INSERT INTO equipment_stations (id, user_id, gym_id, name, load_profile_id)
         VALUES
           ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid),
           ($6::uuid, $2::uuid, $3::uuid, $7, $5::uuid),
           ($8::uuid, $2::uuid, $3::uuid, $9, $10::uuid),
           ($11::uuid, $2::uuid, $3::uuid, $12, $13::uuid),
           ($14::uuid, $15::uuid, $16::uuid, $17, $18::uuid)",
    )
    .bind("6f000000-0000-0000-0000-000000000101")
    .bind(DEV_USER_ID)
    .bind("50000000-0000-0000-0000-000000000001")
    .bind("API Load Profile Active Station A")
    .bind("4f000000-0000-0000-0000-000000000102")
    .bind("6f000000-0000-0000-0000-000000000102")
    .bind("API Load Profile Active Station B")
    .bind("6f000000-0000-0000-0000-000000000103")
    .bind("API Load Profile Stable Tie Station")
    .bind("4f000000-0000-0000-0000-000000000103")
    .bind("6f000000-0000-0000-0000-000000000104")
    .bind("API Load Profile Inactive Station")
    .bind("4f000000-0000-0000-0000-000000000105")
    .bind("6f000000-0000-0000-0000-000000000105")
    .bind(USER_B_ID)
    .bind("5f000000-0000-0000-0000-000000000101")
    .bind("Foreign Profile Station")
    .bind("4f000000-0000-0000-0000-000000000106")
    .execute(&pool)
    .await
    .expect("equipment stations should insert");

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/load-profiles")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let load_profiles = body
        .as_array()
        .expect("load profiles response should be array");

    let draft = load_profiles
        .iter()
        .find(|profile| profile["name"] == json!("Bravo Configurator Draft"))
        .expect("draft profile should exist");
    assert_eq!(draft["status"], json!("new"));
    assert_eq!(draft["definition_kind"], json!("formula"));
    assert_eq!(draft["weight_unit"], json!("KG"));
    assert_eq!(draft["station_count"], json!(0));

    let active = load_profiles
        .iter()
        .find(|profile| profile["name"] == json!("alpha configurator active"))
        .expect("active profile should exist");
    assert_eq!(active["status"], json!("active"));
    assert_eq!(active["definition_kind"], json!("fixed_list"));
    assert_eq!(active["weight_unit"], json!("LBS"));
    assert_eq!(active["station_count"], json!(2));

    let stable_tie = load_profiles
        .iter()
        .find(|profile| profile["id"] == json!("4f000000-0000-0000-0000-000000000103"))
        .expect("secondary active profile should exist");
    assert_eq!(stable_tie["name"], json!("Alpha Configurator Builder"));
    assert_eq!(stable_tie["status"], json!("active"));
    assert_eq!(stable_tie["station_count"], json!(1));

    let later_draft = load_profiles
        .iter()
        .find(|profile| profile["id"] == json!("4f000000-0000-0000-0000-000000000104"))
        .expect("later draft profile should exist");
    assert_eq!(later_draft["name"], json!("alpha configurator zeta draft"));
    assert_eq!(later_draft["status"], json!("new"));
    assert_eq!(later_draft["station_count"], json!(0));

    let inactive = load_profiles
        .iter()
        .find(|profile| profile["name"] == json!("0 Retired Profile"))
        .expect("inactive profile should exist");
    assert_eq!(inactive["status"], json!("inactive"));
    assert_eq!(inactive["station_count"], json!(1));

    assert!(
        !load_profiles
            .iter()
            .any(|profile| profile["name"] == json!("Foreign Configurator Profile"))
    );

    let lowercase_alpha_position = array_entry_position(load_profiles, "alpha configurator active");
    let stable_tie_position = load_profiles
        .iter()
        .position(|profile| profile["id"] == json!("4f000000-0000-0000-0000-000000000103"))
        .expect("secondary active profile position should exist");
    let later_draft_position = load_profiles
        .iter()
        .position(|profile| profile["id"] == json!("4f000000-0000-0000-0000-000000000104"))
        .expect("later draft profile position should exist");
    let draft_position = array_entry_position(load_profiles, "Bravo Configurator Draft");
    let inactive_position = array_entry_position(load_profiles, "0 Retired Profile");
    assert!(lowercase_alpha_position < stable_tie_position);
    assert!(stable_tie_position < later_draft_position);
    assert!(later_draft_position < draft_position);
    assert!(lowercase_alpha_position < draft_position);
    assert!(draft_position < inactive_position);
    assert_eq!(
        load_profiles[stable_tie_position]["id"],
        json!("4f000000-0000-0000-0000-000000000103")
    );
    assert_eq!(
        load_profiles[later_draft_position]["id"],
        json!("4f000000-0000-0000-0000-000000000104")
    );
}

// @verifies REQ-0164, REQ-0165
// @verifies REQ-0353
#[tokio::test]
async fn load_profile_routes_create_update_and_delete_draft_profiles() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    let (create_status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/load-profiles")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_load_profile_payload("API Draft Create Profile").to_string(),
            ))
            .expect("request should build"),
    )
    .await;

    assert_eq!(create_status, StatusCode::CREATED);
    assert_eq!(create_body["status"], json!("new"));
    assert_eq!(create_body["definition_kind"], json!("fixed_list"));
    assert_eq!(create_body["weight_unit"], json!("KG"));
    assert_eq!(create_body["station_count"], json!(0));

    let load_profile_id = create_body["id"]
        .as_str()
        .expect("created load profile id should be present")
        .to_owned();

    let stored_after_create = sqlx::query(
        "SELECT
            name,
            status,
            weight_unit,
            definition->>'kind' AS definition_kind
         FROM load_profiles
         WHERE id = $1::uuid
           AND user_id = $2::uuid",
    )
    .bind(&load_profile_id)
    .bind(DEV_USER_ID)
    .fetch_one(&pool)
    .await
    .expect("created load profile should persist");
    assert_eq!(
        stored_after_create.get::<String, _>("name"),
        "API Draft Create Profile"
    );
    assert_eq!(stored_after_create.get::<String, _>("status"), "new");
    assert_eq!(stored_after_create.get::<String, _>("weight_unit"), "KG");
    assert_eq!(
        stored_after_create.get::<Option<String>, _>("definition_kind"),
        Some("fixed_list".to_owned())
    );

    let (update_status, update_body) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri(format!("/api/load-profiles/{load_profile_id}"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                json!({
                    "name": "API Draft Updated Profile",
                    "weight_unit": "LBS",
                    "definition": {
                        "kind": "formula",
                        "min": 45.0,
                        "step": 5.0
                    }
                })
                .to_string(),
            ))
            .expect("request should build"),
    )
    .await;

    assert_eq!(update_status, StatusCode::OK);
    assert_eq!(update_body["name"], json!("API Draft Updated Profile"));
    assert_eq!(update_body["definition_kind"], json!("formula"));
    assert_eq!(update_body["weight_unit"], json!("LBS"));

    let stored_after_update = sqlx::query(
        "SELECT
            name,
            weight_unit,
            definition->>'kind' AS definition_kind,
            (definition->>'min')::numeric::float8 AS formula_min,
            (definition->>'step')::numeric::float8 AS formula_step
         FROM load_profiles
         WHERE id = $1::uuid
           AND user_id = $2::uuid",
    )
    .bind(&load_profile_id)
    .bind(DEV_USER_ID)
    .fetch_one(&pool)
    .await
    .expect("updated load profile should persist");
    assert_eq!(
        stored_after_update.get::<String, _>("name"),
        "API Draft Updated Profile"
    );
    assert_eq!(stored_after_update.get::<String, _>("weight_unit"), "LBS");
    assert_eq!(
        stored_after_update.get::<Option<String>, _>("definition_kind"),
        Some("formula".to_owned())
    );
    assert_eq!(stored_after_update.get::<f64, _>("formula_min"), 45.0);
    assert_eq!(stored_after_update.get::<f64, _>("formula_step"), 5.0);

    let delete_status = empty_response_status(
        app,
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/load-profiles/{load_profile_id}"))
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(delete_status, StatusCode::NO_CONTENT);

    let deleted_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*)
         FROM load_profiles
         WHERE id = $1::uuid
           AND user_id = $2::uuid",
    )
    .bind(&load_profile_id)
    .bind(DEV_USER_ID)
    .fetch_one(&pool)
    .await
    .expect("delete verification query should succeed");
    assert_eq!(deleted_count, 0);
}

// @verifies REQ-0362, REQ-0356
#[tokio::test]
async fn load_profile_detail_route_returns_persisted_definition_and_capped_preview_values() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    sqlx::query(
        "INSERT INTO users (id, display_name, login_name)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_ID)
    .bind("User B")
    .bind("user-b")
    .execute(&pool)
    .await
    .expect("user-b insert should succeed");

    sqlx::query(
        "INSERT INTO user_preferences (user_id, preference_key, preference_value)
         VALUES ($1::uuid, 'max_load_kg', $2)
         ON CONFLICT (user_id, preference_key)
         DO UPDATE SET preference_value = EXCLUDED.preference_value",
    )
    .bind(DEV_USER_ID)
    .bind("180")
    .execute(&pool)
    .await
    .expect("max load preference upsert should succeed");

    sqlx::query(
        "INSERT INTO load_profiles (id, user_id, name, status, weight_unit, definition)
         VALUES
           ($1::uuid, $2::uuid, $3, 'new', 'LBS', $4::jsonb),
           ($5::uuid, $2::uuid, $6, 'active', 'KG', $7::jsonb),
           ($8::uuid, $9::uuid, $10, 'active', 'KG', $11::jsonb)",
    )
    .bind("4f000000-0000-0000-0000-000000000401")
    .bind(DEV_USER_ID)
    .bind("Draft Formula Detail")
    .bind(r#"{"kind":"formula","min":45,"step":45}"#)
    .bind("4f000000-0000-0000-0000-000000000402")
    .bind("Active Fixed Detail")
    .bind(r#"{"kind":"fixed_list","values":[5,185,90,190]}"#)
    .bind("4f000000-0000-0000-0000-000000000403")
    .bind(USER_B_ID)
    .bind("Foreign Detail Profile")
    .bind(r#"{"kind":"fixed_list","values":[10,20,30]}"#)
    .execute(&pool)
    .await
    .expect("load profile detail fixtures should insert");

    sqlx::query(
        "INSERT INTO equipment_stations (id, user_id, gym_id, name, load_profile_id)
         VALUES
           ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid),
           ($6::uuid, $2::uuid, $3::uuid, $7, $5::uuid),
           ($8::uuid, $2::uuid, $3::uuid, $9, $10::uuid)",
    )
    .bind("6f000000-0000-0000-0000-000000000401")
    .bind(DEV_USER_ID)
    .bind("50000000-0000-0000-0000-000000000001")
    .bind("Detail Profile Station A")
    .bind("4f000000-0000-0000-0000-000000000402")
    .bind("6f000000-0000-0000-0000-000000000402")
    .bind("Detail Profile Station B")
    .bind("6f000000-0000-0000-0000-000000000403")
    .bind("Draft Detail Station")
    .bind("4f000000-0000-0000-0000-000000000401")
    .execute(&pool)
    .await
    .expect("detail profile stations should insert");

    let (formula_status, formula_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000401")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(formula_status, StatusCode::OK);
    assert_eq!(formula_body["name"], json!("Draft Formula Detail"));
    assert_eq!(formula_body["status"], json!("new"));
    assert_eq!(formula_body["weight_unit"], json!("LBS"));
    assert_eq!(formula_body["station_count"], json!(1));
    assert_eq!(formula_body["definition"]["kind"], json!("formula"));
    assert_eq!(formula_body["definition"]["min"], json!(45.0));
    assert_eq!(formula_body["definition"]["step"], json!(45.0));
    let formula_loads = formula_body["possible_loads_kg"]
        .as_array()
        .expect("formula possible loads should be array");
    let expected_formula_loads = [
        20.411_656_65,
        40.823_313_3,
        61.234_969_95,
        81.646_626_6,
        102.058_283_25,
        122.469_939_9,
        142.881_596_55,
        163.293_253_2,
    ];
    assert_eq!(formula_loads.len(), expected_formula_loads.len());
    for (actual, expected) in formula_loads.iter().zip(expected_formula_loads) {
        let actual = actual
            .as_f64()
            .expect("formula possible load should be numeric");
        assert!(
            (actual - expected).abs() <= PROFILE_LOAD_MATCH_TOLERANCE_KG,
            "expected {expected} but got {actual}"
        );
    }

    let (fixed_status, fixed_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000402")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(fixed_status, StatusCode::OK);
    assert_eq!(fixed_body["name"], json!("Active Fixed Detail"));
    assert_eq!(fixed_body["status"], json!("active"));
    assert_eq!(fixed_body["station_count"], json!(2));
    assert_eq!(fixed_body["definition"]["kind"], json!("fixed_list"));
    assert_eq!(
        fixed_body["definition"]["values"],
        json!([5.0, 185.0, 90.0, 190.0])
    );
    assert_eq!(fixed_body["possible_loads_kg"], json!([5.0, 90.0]));

    let (foreign_status, foreign_body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000403")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(foreign_status, StatusCode::NOT_FOUND);
    assert_eq!(foreign_body["message"], json!("Load profile not found"));
}

// @verifies REQ-0154
// @verifies REQ-0353, REQ-0348
#[tokio::test]
async fn load_profile_routes_enforce_duplicate_names_and_historical_mutation_rules() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    sqlx::query(
        "INSERT INTO load_profiles (id, user_id, name, status, weight_unit, definition)
         VALUES
           ($1::uuid, $2::uuid, $3, 'active', 'KG', $4::jsonb),
           ($5::uuid, $2::uuid, $6, 'inactive', 'KG', $7::jsonb),
           ($8::uuid, $2::uuid, $9, 'new', 'KG', $10::jsonb)",
    )
    .bind("4f000000-0000-0000-0000-000000000301")
    .bind(DEV_USER_ID)
    .bind("Historical Rename Source")
    .bind(r#"{"kind":"fixed_list","values":[5,10,15]}"#)
    .bind("4f000000-0000-0000-0000-000000000302")
    .bind("Inactive Rename Source")
    .bind(r#"{"kind":"fixed_list","values":[7,14,21]}"#)
    .bind("4f000000-0000-0000-0000-000000000303")
    .bind("Existing Duplicate Target")
    .bind(r#"{"kind":"fixed_list","values":[2,4,6]}"#)
    .execute(&pool)
    .await
    .expect("load profile fixtures should insert");

    let (duplicate_create_status, duplicate_create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/load-profiles")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_load_profile_payload("  existing duplicate target  ").to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(duplicate_create_status, StatusCode::CONFLICT);
    assert_eq!(
        duplicate_create_body["message"],
        json!("Load profile name already exists")
    );

    let (rename_status, rename_body) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000301")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                json!({
                    "name": "Historical Rename Success"
                })
                .to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(rename_status, StatusCode::OK);
    assert_eq!(rename_body["name"], json!("Historical Rename Success"));
    assert_eq!(rename_body["definition_kind"], json!("fixed_list"));
    assert_eq!(rename_body["weight_unit"], json!("KG"));

    let (inactive_rename_status, inactive_rename_body) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000302")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                json!({
                    "name": "Inactive Rename Success"
                })
                .to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(inactive_rename_status, StatusCode::OK);
    assert_eq!(
        inactive_rename_body["name"],
        json!("Inactive Rename Success")
    );
    assert_eq!(inactive_rename_body["definition_kind"], json!("fixed_list"));
    assert_eq!(inactive_rename_body["weight_unit"], json!("KG"));

    let (immutable_status, immutable_body) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000301")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                json!({
                    "name": "Historical Rename Success",
                    "weight_unit": "LBS",
                    "definition": {
                        "kind": "formula",
                        "min": 45.0,
                        "step": 5.0
                    }
                })
                .to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(immutable_status, StatusCode::CONFLICT);
    assert_eq!(
        immutable_body["message"],
        json!("Only draft load profiles can change weight_unit or definition")
    );

    let (inactive_immutable_status, inactive_immutable_body) = json_response(
        app.clone(),
        Request::builder()
            .method("PATCH")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000302")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                json!({
                    "name": "Inactive Rename Success",
                    "weight_unit": "LBS",
                    "definition": {
                        "kind": "formula",
                        "min": 35.0,
                        "step": 2.5
                    }
                })
                .to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(inactive_immutable_status, StatusCode::CONFLICT);
    assert_eq!(
        inactive_immutable_body["message"],
        json!("Only draft load profiles can change weight_unit or definition")
    );

    let (duplicate_rename_status, duplicate_rename_body) = json_response(
        app,
        Request::builder()
            .method("PATCH")
            .uri("/api/load-profiles/4f000000-0000-0000-0000-000000000301")
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(
                json!({
                    "name": "existing duplicate target"
                })
                .to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(duplicate_rename_status, StatusCode::CONFLICT);
    assert_eq!(
        duplicate_rename_body["message"],
        json!("Load profile name already exists")
    );
}

// @verifies REQ-0202, REQ-0241
#[tokio::test]
async fn active_workout_routes_report_missing_state_and_conflicts() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });

    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], "No active workout found");

    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(create_active_workout_payload().to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["workout"]["total_exercise_count"], 6);
    assert!(
        body["workout"]["exercises"][0]["suggested_set"]["suggested_load_input_kg"].is_number()
    );
    assert!(
        body["workout"]["exercises"][0]["suggested_set"]["suggested_load_total_kg"].is_number()
    );
    assert_eq!(
        body["workout"]["exercises"][0]["suggested_set"]["repetition_kind"],
        json!("REPS")
    );
    assert!(body["workout"]["exercises"][0]["suggested_set"]["repetition_value"].is_number());

    let created_suggested_set = suggested_set_for_position(&body, 1).clone();
    let (status, resumed_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        suggested_set_for_position(&resumed_body, 1),
        &created_suggested_set
    );

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(create_active_workout_payload().to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["message"], "An active workout already exists");
}

// @verifies REQ-0240
// @verifies REQ-0108, REQ-0154
#[tokio::test]
async fn active_workout_complete_hides_foreign_workout_existence() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let foreign_workout_id = "41000000-0000-0000-0000-000000009950";
    let missing_workout_id = "41000000-0000-0000-0000-000000009951";
    insert_user_b_active_workout(&pool, foreign_workout_id).await;

    let missing_payload = complete_active_workout_payload();
    let (missing_status, missing_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{missing_workout_id}/complete"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(missing_payload.to_string()))
            .expect("request should build"),
    )
    .await;

    let foreign_payload = complete_active_workout_payload();
    let (foreign_status, foreign_body) = json_response(
        app,
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{foreign_workout_id}/complete"))
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(foreign_payload.to_string()))
            .expect("request should build"),
    )
    .await;

    assert_eq!(foreign_status, missing_status);
    assert_eq!(foreign_body, missing_body);
    assert_eq!(foreign_status, StatusCode::NOT_FOUND);
    assert_eq!(foreign_body["message"], "Active workout not found");

    let foreign_completed_at: Option<String> = sqlx::query(
        "SELECT completed_at::text AS completed_at
         FROM workouts
         WHERE id = $1::uuid
           AND user_id = $2::uuid",
    )
    .bind(foreign_workout_id)
    .bind(USER_B_ID)
    .fetch_one(&pool)
    .await
    .expect("foreign active workout should remain")
    .get("completed_at");
    assert!(foreign_completed_at.is_none());
}

// @verifies REQ-0201, REQ-0207, REQ-0239, REQ-0241
// @verifies REQ-0164, REQ-0165
#[tokio::test]
async fn free_mode_active_workout_start_can_resume_and_cancel_before_any_completed_set() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });

    let cookie = make_auth_cookie(&pool).await;
    let (status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_free_mode_active_workout_start_payload().to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(create_body["workout"]["gym_id"], Value::Null);
    assert_eq!(
        create_body["workout"]["current_exercise_position"],
        json!(1)
    );
    assert_eq!(create_body["workout"]["total_exercise_count"], json!(6));
    let create_exercises = create_body["workout"]["exercises"]
        .as_array()
        .expect("created exercises should be an array");
    assert_eq!(create_exercises.len(), 6);
    assert_eq!(
        exercise_for_position(&create_body, 1)["completed_sets"],
        json!([])
    );
    assert!(
        exercise_for_position(&create_body, 1)["suggested_set"]["repetition_value"].is_number()
    );
    assert_eq!(
        exercise_for_position(&create_body, 1)["effective_guidance"],
        json!({ "rep_min": 5, "rep_max": 8, "target_sets": 3 })
    );

    let workout_id = create_body["workout"]["id"]
        .as_str()
        .expect("workout id should be present");

    let (status, resumed_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(resumed_body["workout"]["id"], json!(workout_id));
    assert_eq!(resumed_body["workout"]["gym_id"], Value::Null);
    assert_eq!(
        resumed_body["workout"]["exercises"]
            .as_array()
            .expect("resumed exercises should be an array")
            .len(),
        6
    );
    assert_eq!(
        exercise_for_position(&resumed_body, 6)["completed_sets"],
        json!([])
    );

    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("DELETE")
                .uri(format!("/api/active-workout/{workout_id}"))
                .header("cookie", cookie.clone())
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("request should succeed");
    assert_eq!(response.status(), StatusCode::NO_CONTENT);

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], "No active workout found");
}

#[tokio::test]
async fn workout_option_and_active_workout_guidance_use_identical_precedence() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    clear_user_workout_history(&pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO training_plan_exercise_variant_guidance_overrides (
             training_plan_id, exercise_id, exercise_variant_id,
             rep_min, rep_max, target_sets, user_id
         ) VALUES (
             '30000000-0000-0000-0000-000000000001'::uuid,
             '10000000-0000-0000-0000-000000000001'::uuid,
             '20000000-0000-0000-0000-000000000001'::uuid,
             3, 5, 1, $1::uuid
         )
         ON CONFLICT (training_plan_id, exercise_id, exercise_variant_id)
         DO UPDATE SET rep_min = EXCLUDED.rep_min,
                       rep_max = EXCLUDED.rep_max,
                       target_sets = EXCLUDED.target_sets",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("guidance override should persist");

    sqlx::query(
        "UPDATE training_plan_exercise_guidance
         SET rep_min = 7, rep_max = 9, target_sets = 4
         WHERE training_plan_id = '30000000-0000-0000-0000-000000000001'::uuid
           AND exercise_id = '10000000-0000-0000-0000-000000000002'::uuid
           AND user_id = $1::uuid",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("default guidance should update");

    sqlx::query(
        "DELETE FROM training_plan_exercise_guidance
         WHERE training_plan_id = '30000000-0000-0000-0000-000000000001'::uuid
           AND exercise_id = '10000000-0000-0000-0000-000000000012'::uuid
           AND user_id = $1::uuid",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("unguided exercise guidance should delete");

    let expected = [
        (1, json!({ "rep_min": 3, "rep_max": 5, "target_sets": 1 })),
        (2, json!({ "rep_min": 7, "rep_max": 9, "target_sets": 4 })),
        (
            3,
            json!({ "rep_min": null, "rep_max": null, "target_sets": null }),
        ),
    ];

    let (status, options_body) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri("/api/training-plans/30000000-0000-0000-0000-000000000001/options?gymId=50000000-0000-0000-0000-000000000001")
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    for (position, guidance) in &expected {
        let option = options_body["exercise_variants"]
            .as_array()
            .and_then(|options| {
                options
                    .iter()
                    .find(|option| option["exercise_position"] == json!(position))
            })
            .expect("option should exist for tested exercise position");
        assert_eq!(
            json!({
                "rep_min": option["rep_min"],
                "rep_max": option["rep_max"],
                "target_sets": option["target_sets"],
            }),
            guidance.clone()
        );
    }

    let (status, created_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_configured_gym_active_workout_payload().to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    for (position, guidance) in &expected {
        assert_eq!(
            exercise_for_position(&created_body, *position)["effective_guidance"],
            guidance.clone()
        );
    }

    let (status, resumed_body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    for (position, guidance) in &expected {
        assert_eq!(
            exercise_for_position(&resumed_body, *position)["effective_guidance"],
            guidance.clone()
        );
    }
}

// @verifies REQ-0228, REQ-0265, REQ-0227
// @verifies REQ-1209
#[tokio::test]
async fn active_workout_set_command_routes_confirm_and_delete_canonical_state() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });

    let cookie = make_auth_cookie(&pool).await;
    let (status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_free_mode_active_workout_start_payload().to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let workout_id = create_body["workout"]["id"]
        .as_str()
        .expect("workout id should be present");

    let confirm_payload = json!({
        "set": {
            "load_value": 20.0,
            "repetition_value": 10
        }
    });
    let (status, confirmed_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/1/sets"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(confirm_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let confirmed_exercise = exercise_for_position(&confirmed_body, 1);
    assert_eq!(
        confirmed_exercise["completed_sets"],
        json!([
            {
                "set_index": 1,
                "set_side": "BILATERAL",
                "load_value": 20.0,
                "load_value_per_side": 20.0,
                "repetition_kind": "REPS",
                "repetition_value": 10
            }
        ])
    );
    assert_eq!(confirmed_exercise["next_set"]["set_index"], json!(2));
    assert_eq!(
        confirmed_exercise["next_set"]["set_side"],
        json!("BILATERAL")
    );
    assert_eq!(confirmed_exercise["selected_variant_id"], Value::Null);
    assert_eq!(
        recorded_sets(&pool, workout_id).await,
        [RecordedSet {
            load: Some(20.0),
            repetitions: Some(10),
            suggested_load: None,
            suggested_repetitions: None,
            basis: None,
            action: None,
        }]
    );

    let (status, deleted_body) = json_response(
        app,
        Request::builder()
            .method("DELETE")
            .uri(format!(
                "/api/active-workout/{workout_id}/exercises/1/sets/latest"
            ))
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let deleted_exercise = exercise_for_position(&deleted_body, 1);
    assert_eq!(deleted_exercise["completed_sets"], json!([]));
    assert_eq!(deleted_exercise["next_set"]["set_index"], json!(1));
    assert_eq!(deleted_exercise["next_set"]["set_side"], json!("BILATERAL"));
}

#[derive(Debug, PartialEq, sqlx::FromRow)]
struct RecordedSet {
    load: Option<f64>,
    repetitions: Option<i32>,
    suggested_load: Option<f64>,
    suggested_repetitions: Option<i32>,
    basis: Option<String>,
    action: Option<String>,
}

async fn recorded_sets(pool: &PgPool, workout_id: &str) -> Vec<RecordedSet> {
    sqlx::query_as(
        "SELECT
             ws.load_canonical_kg::double precision AS load,
             ws.repetition_value AS repetitions,
             ws.suggested_load_canonical_kg::double precision AS suggested_load,
             ws.suggested_repetition_value AS suggested_repetitions,
             ws.suggestion_basis AS basis,
             ws.suggestion_progression_action AS action
         FROM workout_sets ws
         JOIN workout_exercises we ON we.id = ws.workout_exercise_id
         WHERE we.workout_id = $1::uuid
         ORDER BY ws.set_index",
    )
    .bind(workout_id)
    .fetch_all(pool)
    .await
    .expect("recorded sets should be readable")
}

fn recorded_as_shown(
    body: &Value,
    load: Option<f64>,
    repetitions: Option<i32>,
    action: &str,
) -> RecordedSet {
    let suggested = suggested_set_for_position(body, 1);
    RecordedSet {
        load,
        repetitions,
        suggested_load: suggested["suggested_load_total_kg"].as_f64(),
        suggested_repetitions: suggested["repetition_value"]
            .as_i64()
            .and_then(|value| i32::try_from(value).ok()),
        basis: suggested["basis"].as_str().map(str::to_owned),
        action: Some(action.to_owned()),
    }
}

// @verifies REQ-1209
#[tokio::test]
async fn recorded_sets_keep_the_suggestion_the_active_workout_showed() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    clear_user_workout_history(&pool, DEV_USER_ID).await;
    for day in ["15", "20"] {
        let mut history = create_workout_payload();
        history["started_at"] = json!(format!("2026-01-{day}T09:00:00Z"));
        history["completed_at"] = json!(format!("2026-01-{day}T09:20:00Z"));
        let (status, _) =
            authorized_json(&app, &cookie, "POST", "/api/workouts", Some(history)).await;
        assert_eq!(status, StatusCode::CREATED);
    }
    let (status, started) = authorized_json(
        &app,
        &cookie,
        "POST",
        "/api/active-workout",
        Some(create_configured_gym_active_workout_payload()),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let workout_id = started["workout"]["id"]
        .as_str()
        .expect("workout id should be present")
        .to_owned();
    let sets_uri = format!("/api/active-workout/{workout_id}/exercises/1/sets");

    let deviating = json!({ "set": { "load_value": 20.0, "repetition_value": 7 } });
    let (status, after_first) =
        authorized_json(&app, &cookie, "POST", &sets_uri, Some(deviating)).await;
    assert_eq!(status, StatusCode::OK, "{after_first}");
    let second_shown = suggested_set_for_position(&after_first, 1);
    let following = json!({ "set": {
        "load_value": second_shown["suggested_load_input_kg"],
        "repetition_value": second_shown["repetition_value"]
    } });
    let (status, after_second) =
        authorized_json(&app, &cookie, "POST", &sets_uri, Some(following)).await;
    assert_eq!(status, StatusCode::OK, "{after_second}");

    let first = recorded_as_shown(&started, Some(20.0), Some(7), "RAISE_REPETITIONS");
    let second = recorded_as_shown(
        &after_first,
        second_shown["suggested_load_total_kg"].as_f64(),
        second_shown["repetition_value"]
            .as_i64()
            .and_then(|value| i32::try_from(value).ok()),
        "RAISE_REPETITIONS",
    );
    assert_eq!(first.basis.as_deref(), Some("PROGRESSION"));
    assert_eq!(second.basis.as_deref(), Some("ADAPTED"));
    assert_eq!(recorded_sets(&pool, &workout_id).await, [first, second]);
}

// @verifies REQ-0220, REQ-0233
#[tokio::test]
async fn active_workout_current_exercise_commands_reject_non_current_positions() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });

    let cookie = make_auth_cookie(&pool).await;
    let (status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_free_mode_active_workout_start_payload().to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let workout_id = create_body["workout"]["id"]
        .as_str()
        .expect("workout id should be present");
    let confirm_payload = json!({
        "set": {
            "load_value": 20.0,
            "repetition_value": 10
        }
    });
    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/2/sets"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(confirm_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        "Only the current exercise can confirm a set"
    );

    let skip_payload = json!({
        "skipped_at": "2026-02-01T09:10:00Z",
        "current_exercise_position": 3
    });
    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/2/skip"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(skip_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["message"], "Only the current exercise can be skipped");

    let stale_skip_payload = json!({
        "skipped_at": "2026-02-01T09:11:00Z",
        "current_exercise_position": 3
    });
    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/1/skip"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(stale_skip_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        "current_exercise_position must move to the next exercise after skip"
    );

    let (status, _confirmed_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/1/sets"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(confirm_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let update_payload = json!({
        "current_exercise_position": 2
    });
    let (status, _updated_body) = json_response(
        app.clone(),
        Request::builder()
            .method("PUT")
            .uri(format!("/api/active-workout/{workout_id}"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(update_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("DELETE")
            .uri(format!(
                "/api/active-workout/{workout_id}/exercises/1/sets/latest"
            ))
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        "Only the current exercise can delete completed sets"
    );
}

// @verifies REQ-0224, REQ-0226
#[tokio::test]
async fn active_workout_set_command_accepts_seeded_configured_gym_profile_load_change() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });

    let cookie = make_auth_cookie(&pool).await;
    let (status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_configured_gym_active_workout_payload().to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let workout_id = create_body["workout"]["id"]
        .as_str()
        .expect("workout id should be present");
    let skip_payload = json!({
        "skipped_at": "2026-02-01T09:05:00Z",
        "current_exercise_position": 2
    });
    let (status, skipped_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/1/skip"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(skip_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(skipped_body["workout"]["current_exercise_position"], 2);

    let valid_payload = json!({
        "set": {
            "load_value": 12.5,
            "repetition_value": 10
        }
    });
    let (status, confirmed_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/2/sets"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(valid_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let confirmed_exercise = exercise_for_position(&confirmed_body, 2);
    assert_eq!(
        confirmed_exercise["completed_sets"][0]["set_side"],
        json!("LEFT")
    );
    assert_eq!(
        confirmed_exercise["completed_sets"][0]["load_value"],
        json!(25.0)
    );
    assert_eq!(
        confirmed_exercise["completed_sets"][0]["load_value_per_side"],
        json!(12.5)
    );

    let invalid_payload = json!({
        "set": {
            "load_value": 11.25,
            "repetition_value": 10
        }
    });
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/2/sets"))
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(invalid_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        "set.load_value must match selected station load profile values in configured-gym mode"
    );
}

#[tokio::test]
async fn seeded_configured_gym_workout_loads_match_station_profiles() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let rows = sqlx::query(
        "SELECT
            w.id::text AS workout_id,
            we.position AS exercise_position,
            ws.set_index,
            ws.load_canonical_kg::double precision AS load_canonical_kg,
            ev.load_input_mode,
            we.selected_station_id::text AS selected_station_id,
            lp.definition AS profile_definition,
            lp.weight_unit AS profile_weight_unit
         FROM workouts w
         JOIN workout_exercises we ON we.workout_id = w.id
         JOIN workout_sets ws ON ws.workout_exercise_id = we.id
         JOIN exercise_variants ev ON ev.id = we.selected_variant_id
         JOIN equipment_stations es ON es.id = we.selected_station_id
         JOIN load_profiles lp ON lp.id = es.load_profile_id
         WHERE w.user_id = $1::uuid
           AND w.gym_id IS NOT NULL
           AND w.completed_at IS NOT NULL
           AND ws.load_canonical_kg IS NOT NULL
         ORDER BY w.completed_at ASC, we.position ASC, ws.set_index ASC",
    )
    .bind(DEV_USER_ID)
    .fetch_all(&db.pool)
    .await
    .expect("seed profile rows should load");

    let mut mismatches = Vec::new();
    for row in rows {
        let workout_id: String = row.get("workout_id");
        let exercise_position: i32 = row.get("exercise_position");
        let set_index: i32 = row.get("set_index");
        let canonical_load: f64 = row.get("load_canonical_kg");
        let load_input_mode: String = row.get("load_input_mode");
        let selected_station_id: String = row.get("selected_station_id");
        let profile_definition: Value = row.get("profile_definition");
        let profile_weight_unit: String = row.get("profile_weight_unit");
        let profile_loads = DomainRepository::load_profile_definition_to_kg(
            &profile_definition,
            &profile_weight_unit,
        )
        .expect("seed profile definition should expand");
        let profile_candidate = if load_input_mode == "PER_SIDE" {
            canonical_load / 2.0
        } else {
            canonical_load
        };
        let snapped = DomainRepository::snap_to_profile_load(&profile_loads, profile_candidate);
        if snapped
            .is_none_or(|load| (load - profile_candidate).abs() > PROFILE_LOAD_MATCH_TOLERANCE_KG)
        {
            mismatches.push(format!(
                "{workout_id} position {exercise_position} set {set_index} station {selected_station_id} load {canonical_load} profile_candidate {profile_candidate}"
            ));
        }
    }

    assert!(
        mismatches.is_empty(),
        "seed configured-gym set loads must match station profiles: {}",
        mismatches.join("; ")
    );
}

// @verifies REQ-0159
#[tokio::test]
async fn create_workout_maps_invalid_timestamp_database_errors_to_validation() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let mut payload = create_workout_payload();
    payload["started_at"] = json!("not-a-timestamp");

    let cookie = make_auth_cookie(&pool).await;

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("POST")
            .uri("/api/workouts")
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(payload.to_string()))
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        "Workout payload contains an invalid identifier or timestamp"
    );
}

// @verifies REQ-0160
#[tokio::test]
async fn create_workout_maps_missing_foreign_keys_to_not_found() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let mut payload = create_workout_payload();
    payload["exercises"][0]["selected_variant_id"] = json!("00000000-0000-0000-0000-000000009999");

    let cookie = make_auth_cookie(&pool).await;

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("POST")
            .uri("/api/workouts")
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(payload.to_string()))
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], "A referenced record was not found");
}

// @verifies REQ-0205, REQ-0264
#[tokio::test]
async fn create_workout_validation_ignores_foreign_user_plan_rows() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    insert_user_b_owned_workout_reference_fixture(&pool).await;

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let payload = json!({
        "training_plan_id": USER_B_TRAINING_PLAN_ID,
        "gym_id": "",
        "started_at": "2026-02-01T09:00:00Z",
        "completed_at": "2026-02-01T10:00:00Z",
        "exercises": [
            {
                "training_plan_exercise_id": USER_B_TRAINING_PLAN_EXERCISE_ID,
                "position": 1,
                "selected_training_plan_exercise_variant_id": null,
                "selected_variant_id": null,
                "selected_station_id": null,
                "set": {
                    "load_value": 20.0,
                    "repetition_kind": "REPS",
                    "repetition_value": 10
                }
            }
        ]
    });

    let (status, body) = json_response(
        app,
        Request::builder()
            .method("POST")
            .uri("/api/workouts")
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(payload.to_string()))
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        "Each exercise must belong to the selected training plan"
    );
}

// @verifies REQ-0257
// @verifies REQ-0108
#[tokio::test]
async fn list_workouts_returns_user_scoped_completed_recency_order_and_duration_minutes() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    clear_user_workout_history(&pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO users (id, display_name, login_name)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_ID)
    .bind("User B")
    .bind("user-b")
    .execute(&pool)
    .await
    .expect("user-b insert should succeed");

    insert_user_b_owned_workout_reference_fixture(&pool).await;

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz)",
    )
    .bind("41000000-0000-0000-0000-000000009901")
    .bind("31000000-0000-0000-0000-000000000001")
    .bind("50000000-0000-0000-0000-000000000001")
    .bind(DEV_USER_ID)
    .bind("2026-02-01T08:00:00Z")
    .bind("2026-02-01T08:20:00Z")
    .execute(&pool)
    .await
    .expect("oldest workout insert should succeed");

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz)",
    )
    .bind("41000000-0000-0000-0000-000000009902")
    .bind("31000000-0000-0000-0000-000000000001")
    .bind("50000000-0000-0000-0000-000000000001")
    .bind(DEV_USER_ID)
    .bind("2026-02-01T09:00:00Z")
    .bind("2026-02-01T09:59:31Z")
    .execute(&pool)
    .await
    .expect("middle workout insert should succeed");

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz)",
    )
    .bind("41000000-0000-0000-0000-000000009903")
    .bind("31000000-0000-0000-0000-000000000001")
    .bind(None::<String>)
    .bind(DEV_USER_ID)
    .bind("2026-02-01T10:00:00Z")
    .bind(None::<String>)
    .execute(&pool)
    .await
    .expect("active workout insert should succeed");

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz)",
    )
    .bind("41000000-0000-0000-0000-000000009999")
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_GYM_ID)
    .bind(USER_B_ID)
    .bind("2026-02-01T11:00:00Z")
    .bind("2026-02-01T11:30:00Z")
    .execute(&pool)
    .await
    .expect("foreign-user workout insert should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);

    let rows = body
        .as_array()
        .expect("history response should be an array");
    assert_eq!(rows.len(), 2);

    let returned_ids: Vec<&str> = rows
        .iter()
        .map(|row| row["id"].as_str().expect("history id should be a string"))
        .collect();
    assert_eq!(
        returned_ids,
        vec![
            "41000000-0000-0000-0000-000000009902",
            "41000000-0000-0000-0000-000000009901",
        ]
    );
    assert!(!returned_ids.contains(&"41000000-0000-0000-0000-000000009903"));

    assert_eq!(rows[0]["duration_minutes"], json!(59));
    assert_eq!(rows[1]["duration_minutes"], json!(20));

    assert!(rows.iter().all(|row| row["completed_at"].is_string()));
    assert!(rows[0]["training_plan_name"].is_string());
}

// @verifies REQ-0261
#[tokio::test]
async fn get_workout_progress_returns_user_scoped_30_day_scores_and_tones() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    clear_user_workout_history(&pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO users (id, display_name, login_name)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_ID)
    .bind("User B")
    .bind("user-b")
    .execute(&pool)
    .await
    .expect("user-b insert should succeed");

    insert_user_b_owned_workout_reference_fixture(&pool).await;

    sqlx::query(
        "INSERT INTO workouts (id, training_plan_version_id, gym_id, user_id, started_at, completed_at) VALUES
         ($1::uuid, $2::uuid, $3::uuid, $4::uuid, NOW() - INTERVAL '20 days' - INTERVAL '45 minutes', NOW() - INTERVAL '20 days'),
         ($5::uuid, $2::uuid, $3::uuid, $4::uuid, NOW() - INTERVAL '15 days' - INTERVAL '45 minutes', NOW() - INTERVAL '15 days'),
         ($6::uuid, $2::uuid, $3::uuid, $4::uuid, NOW() - INTERVAL '10 days' - INTERVAL '45 minutes', NOW() - INTERVAL '10 days'),
         ($7::uuid, $2::uuid, $3::uuid, $4::uuid, NOW() - INTERVAL '5 days' - INTERVAL '45 minutes', NOW() - INTERVAL '5 days'),
         ($8::uuid, $2::uuid, $3::uuid, $4::uuid, NOW() - INTERVAL '40 days' - INTERVAL '45 minutes', NOW() - INTERVAL '40 days'),
         ($9::uuid, $11::uuid, $12::uuid, $10::uuid, NOW() - INTERVAL '12 days' - INTERVAL '45 minutes', NOW() - INTERVAL '12 days')",
    )
    .bind("41000000-0000-0000-0000-000000009931")
    .bind("31000000-0000-0000-0000-000000000001")
    .bind("50000000-0000-0000-0000-000000000001")
    .bind(DEV_USER_ID)
    .bind("41000000-0000-0000-0000-000000009932")
    .bind("41000000-0000-0000-0000-000000009933")
    .bind("41000000-0000-0000-0000-000000009934")
    .bind("41000000-0000-0000-0000-000000009935")
    .bind("41000000-0000-0000-0000-000000009936")
    .bind(USER_B_ID)
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_GYM_ID)
    .execute(&pool)
    .await
    .expect("workout inserts should succeed");

    sqlx::query(
        "INSERT INTO workout_exercises (
            id, workout_id, training_plan_exercise_id, user_id, position,
            selected_variant_id, selected_station_id, selected_training_plan_exercise_variant_id, performance_score
         ) VALUES
         ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 1, $5::uuid, $6::uuid, $7::uuid, $8),
         ($9::uuid, $10::uuid, $3::uuid, $4::uuid, 1, $5::uuid, $6::uuid, $7::uuid, $11),
         ($12::uuid, $13::uuid, $3::uuid, $4::uuid, 1, $5::uuid, $6::uuid, $7::uuid, $14),
         ($15::uuid, $16::uuid, $3::uuid, $4::uuid, 1, $5::uuid, $6::uuid, $7::uuid, $17),
         ($18::uuid, $19::uuid, $3::uuid, $4::uuid, 1, $20::uuid, $6::uuid, $21::uuid, $22),
         ($23::uuid, $24::uuid, $27::uuid, $25::uuid, 1, $28::uuid, $29::uuid, $30::uuid, $26)",
    )
    .bind("42000000-0000-0000-0000-000000009931")
    .bind("41000000-0000-0000-0000-000000009931")
    .bind("32000000-0000-0000-0000-000000000001")
    .bind(DEV_USER_ID)
    .bind("20000000-0000-0000-0000-000000000001")
    .bind("50000000-0000-0000-0000-000000000001")
    .bind("33000000-0000-0000-0000-000000000001")
    .bind(100_i32)
    .bind("42000000-0000-0000-0000-000000009932")
    .bind("41000000-0000-0000-0000-000000009932")
    .bind(120_i32)
    .bind("42000000-0000-0000-0000-000000009933")
    .bind("41000000-0000-0000-0000-000000009933")
    .bind(114_i32)
    .bind("42000000-0000-0000-0000-000000009934")
    .bind("41000000-0000-0000-0000-000000009934")
    .bind(84_i32)
    .bind("42000000-0000-0000-0000-000000009935")
    .bind("41000000-0000-0000-0000-000000009935")
    .bind("20000000-0000-0000-0000-000000000002")
    .bind("33000000-0000-0000-0000-000000000002")
    .bind(130_i32)
    .bind("42000000-0000-0000-0000-000000009936")
    .bind("41000000-0000-0000-0000-000000009936")
    .bind(USER_B_ID)
    .bind(150_i32)
    .bind(USER_B_TRAINING_PLAN_EXERCISE_ID)
    .bind(USER_B_VARIANT_ID)
    .bind(USER_B_STATION_ID)
    .bind(USER_B_TRAINING_PLAN_EXERCISE_VARIANT_ID)
    .execute(&pool)
    .await
    .expect("workout exercise inserts should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts/progress")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);

    let rows = body["workouts"]
        .as_array()
        .expect("progress response should include workouts array");
    assert_eq!(rows.len(), 4);

    assert_eq!(rows[0]["id"], json!("41000000-0000-0000-0000-000000009931"));
    assert_eq!(rows[1]["id"], json!("41000000-0000-0000-0000-000000009932"));
    assert_eq!(rows[2]["id"], json!("41000000-0000-0000-0000-000000009933"));
    assert_eq!(rows[3]["id"], json!("41000000-0000-0000-0000-000000009934"));

    assert!(rows[0]["workout_progress"].is_null());
    assert_eq!(rows[0]["workout_progress_status"], json!("NOT_ENOUGH_DATA"));
    assert_eq!(rows[0]["progress_tone"], json!("GRAY"));

    let progress_2 = rows[1]["workout_progress"]
        .as_f64()
        .expect("workout_progress should be numeric");
    let progress_3 = rows[2]["workout_progress"]
        .as_f64()
        .expect("workout_progress should be numeric");
    let progress_4 = rows[3]["workout_progress"]
        .as_f64()
        .expect("workout_progress should be numeric");
    assert!((progress_2 - 1.2).abs() < 1e-9);
    assert!((progress_3 - 0.95).abs() < 1e-9);
    assert!((progress_4 - 0.7).abs() < 1e-9);
    assert_eq!(rows[1]["progress_tone"], json!("GREEN"));
    assert_eq!(rows[2]["progress_tone"], json!("YELLOW"));
    assert_eq!(rows[3]["progress_tone"], json!("RED"));
}

// @verifies REQ-0263
#[tokio::test]
async fn get_workout_exercises_performance_groups_rows_and_station_tie_break_are_deterministic() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    clear_user_workout_history(&pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES
         ('41000000-0000-0000-0000-000000009981'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '50 days' - INTERVAL '30 minutes', NOW() - INTERVAL '50 days'),
         ('41000000-0000-0000-0000-000000009982'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '52 days' - INTERVAL '30 minutes', NOW() - INTERVAL '52 days'),
         ('41000000-0000-0000-0000-000000009983'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '25 days' - INTERVAL '30 minutes', NOW() - INTERVAL '25 days'),
         ('41000000-0000-0000-0000-000000009984'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '15 days' - INTERVAL '30 minutes', NOW() - INTERVAL '15 days'),
         ('41000000-0000-0000-0000-000000009985'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '12 days' - INTERVAL '30 minutes', NOW() - INTERVAL '12 days'),
         ('41000000-0000-0000-0000-000000009986'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '24 days' - INTERVAL '30 minutes', NOW() - INTERVAL '24 days'),
         ('41000000-0000-0000-0000-000000009987'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '14 days' - INTERVAL '30 minutes', NOW() - INTERVAL '14 days'),
         ('41000000-0000-0000-0000-000000009988'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '5 days' - INTERVAL '30 minutes', NOW() - INTERVAL '5 days'),
         ('41000000-0000-0000-0000-000000009989'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '60 days' - INTERVAL '30 minutes', NOW() - INTERVAL '60 days'),
         ('41000000-0000-0000-0000-000000009990'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '18 days' - INTERVAL '30 minutes', NOW() - INTERVAL '18 days'),
         ('41000000-0000-0000-0000-000000009991'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '8 days' - INTERVAL '30 minutes', NOW() - INTERVAL '8 days')",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout inserts should succeed");

    sqlx::query(
        "INSERT INTO workout_exercises (
            id,
            workout_id,
            training_plan_exercise_id,
            user_id,
            position,
            selected_variant_id,
            selected_station_id,
            selected_training_plan_exercise_variant_id,
            performance_score
         ) VALUES
         ('42000000-0000-0000-0000-000000009981'::uuid, '41000000-0000-0000-0000-000000009981'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 100),
         ('42000000-0000-0000-0000-000000009982'::uuid, '41000000-0000-0000-0000-000000009982'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 100),
         ('42000000-0000-0000-0000-000000009983'::uuid, '41000000-0000-0000-0000-000000009983'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 110),
         ('42000000-0000-0000-0000-000000009984'::uuid, '41000000-0000-0000-0000-000000009984'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 120),
         ('42000000-0000-0000-0000-000000009985'::uuid, '41000000-0000-0000-0000-000000009985'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 130),
         ('42000000-0000-0000-0000-000000009986'::uuid, '41000000-0000-0000-0000-000000009986'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 105),
         ('42000000-0000-0000-0000-000000009987'::uuid, '41000000-0000-0000-0000-000000009987'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 115),
         ('42000000-0000-0000-0000-000000009988'::uuid, '41000000-0000-0000-0000-000000009988'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 125),
         ('42000000-0000-0000-0000-000000009989'::uuid, '41000000-0000-0000-0000-000000009989'::uuid, '32000000-0000-0000-0000-000000000002'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000002'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 100),
         ('42000000-0000-0000-0000-000000009990'::uuid, '41000000-0000-0000-0000-000000009990'::uuid, '32000000-0000-0000-0000-000000000002'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000002'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 102),
         ('42000000-0000-0000-0000-000000009991'::uuid, '41000000-0000-0000-0000-000000009991'::uuid, '32000000-0000-0000-0000-000000000002'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000002'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 98)",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout exercise inserts should succeed");

    sqlx::query(
        "INSERT INTO workout_sets (
            id,
            workout_exercise_id,
            user_id,
            set_index,
            set_side,
            repetition_value,
            load_display_value,
            load_display_unit,
            load_canonical_kg,
            completed_at
         ) VALUES
         ('43000000-0000-0000-0000-000000009981'::uuid, '42000000-0000-0000-0000-000000009988'::uuid, $1::uuid, 1, 'BILATERAL', 8, 42.5, 'kg', 42.5, NOW() - INTERVAL '5 days'),
         ('43000000-0000-0000-0000-000000009982'::uuid, '42000000-0000-0000-0000-000000009991'::uuid, $1::uuid, 1, 'BILATERAL', 12, 32.0, 'kg', 32.0, NOW() - INTERVAL '8 days')",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout set inserts should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts/exercises-performance")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let groups = body["groups"].as_array().expect("groups should be present");
    assert_eq!(groups.len(), 2);
    assert_eq!(groups[0]["tone"], json!("GREEN"));
    assert_eq!(groups[1]["tone"], json!("GRAY"));

    let green_row = &groups[0]["rows"][0];
    assert_eq!(
        green_row["variant_id"],
        json!("20000000-0000-0000-0000-000000000001")
    );
    assert_eq!(green_row["variant_session_count_30d"], json!(6));
    assert_eq!(green_row["performance_status"], json!("AVAILABLE"));
    assert_eq!(green_row["performance_tone"], json!("GREEN"));
    assert_eq!(
        green_row["last_performed_first_set_display"],
        json!("42.5 kg x 8 reps")
    );

    let selected_average = green_row["selected_station_average_score_30d"]
        .as_f64()
        .expect("selected average should be numeric");
    let expected_station2_average = (1.05_f64 + (115.0 / 105.0) + (125.0 / 115.0)) / 3.0;
    assert!((selected_average - expected_station2_average).abs() < 1e-9);
    let station1_average = (1.10_f64 + (120.0 / 110.0) + (130.0 / 120.0)) / 3.0;
    assert!((selected_average - station1_average).abs() > 1e-4);

    let gray_row = &groups[1]["rows"][0];
    assert_eq!(
        gray_row["variant_id"],
        json!("20000000-0000-0000-0000-000000000002")
    );
    assert_eq!(gray_row["variant_session_count_30d"], json!(2));
    assert_eq!(gray_row["performance_status"], json!("NOT_ENOUGH_DATA"));
    assert_eq!(gray_row["performance_tone"], json!("GRAY"));
    assert!(gray_row["selected_station_average_score_30d"].is_null());
}

// @verifies REQ-0263
#[tokio::test]
async fn get_workout_exercises_performance_prefers_higher_scored_sample_count_over_recency() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    clear_user_workout_history(&pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES
         ('41000000-0000-0000-0000-000000009971'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '45 days' - INTERVAL '30 minutes', NOW() - INTERVAL '45 days'),
         ('41000000-0000-0000-0000-000000009972'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '46 days' - INTERVAL '30 minutes', NOW() - INTERVAL '46 days'),
         ('41000000-0000-0000-0000-000000009973'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '20 days' - INTERVAL '30 minutes', NOW() - INTERVAL '20 days'),
         ('41000000-0000-0000-0000-000000009974'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '15 days' - INTERVAL '30 minutes', NOW() - INTERVAL '15 days'),
         ('41000000-0000-0000-0000-000000009975'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '10 days' - INTERVAL '30 minutes', NOW() - INTERVAL '10 days'),
         ('41000000-0000-0000-0000-000000009976'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '5 days' - INTERVAL '30 minutes', NOW() - INTERVAL '5 days'),
         ('41000000-0000-0000-0000-000000009977'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, $1::uuid, NOW() - INTERVAL '4 days' - INTERVAL '30 minutes', NOW() - INTERVAL '4 days')",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout inserts should succeed");

    sqlx::query(
        "INSERT INTO workout_exercises (
            id,
            workout_id,
            training_plan_exercise_id,
            user_id,
            position,
            selected_variant_id,
            selected_station_id,
            selected_training_plan_exercise_variant_id,
            performance_score
         ) VALUES
         ('42000000-0000-0000-0000-000000009971'::uuid, '41000000-0000-0000-0000-000000009971'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 100),
         ('42000000-0000-0000-0000-000000009972'::uuid, '41000000-0000-0000-0000-000000009972'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 100),
         ('42000000-0000-0000-0000-000000009973'::uuid, '41000000-0000-0000-0000-000000009973'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 110),
         ('42000000-0000-0000-0000-000000009974'::uuid, '41000000-0000-0000-0000-000000009974'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 120),
         ('42000000-0000-0000-0000-000000009975'::uuid, '41000000-0000-0000-0000-000000009975'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 126),
         ('42000000-0000-0000-0000-000000009976'::uuid, '41000000-0000-0000-0000-000000009976'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 105),
         ('42000000-0000-0000-0000-000000009977'::uuid, '41000000-0000-0000-0000-000000009977'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000002'::uuid, '33000000-0000-0000-0000-000000000002'::uuid, 106)",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout exercise inserts should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts/exercises-performance")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let groups = body["groups"].as_array().expect("groups should be present");
    assert_eq!(groups.len(), 1);
    let row = &groups[0]["rows"][0];

    let selected_average = row["selected_station_average_score_30d"]
        .as_f64()
        .expect("selected average should be numeric");
    let expected_station1_average = (1.10_f64 + (120.0 / 110.0) + (126.0 / 120.0)) / 3.0;
    assert!((selected_average - expected_station1_average).abs() < 1e-9);
    assert_eq!(row["variant_session_count_30d"], json!(5));
}

// @verifies REQ-0263
#[tokio::test]
async fn get_workout_exercises_performance_counts_in_window_scores_after_out_of_window_predecessor()
{
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    clear_user_workout_history(&pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES
         ('41000000-0000-0000-0000-000000009961'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '70 days' - INTERVAL '30 minutes', NOW() - INTERVAL '70 days'),
         ('41000000-0000-0000-0000-000000009962'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '20 days' - INTERVAL '30 minutes', NOW() - INTERVAL '20 days'),
         ('41000000-0000-0000-0000-000000009963'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '10 days' - INTERVAL '30 minutes', NOW() - INTERVAL '10 days'),
         ('41000000-0000-0000-0000-000000009964'::uuid, '31000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, $1::uuid, NOW() - INTERVAL '5 days' - INTERVAL '30 minutes', NOW() - INTERVAL '5 days')",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout inserts should succeed");

    sqlx::query(
        "INSERT INTO workout_exercises (
            id,
            workout_id,
            training_plan_exercise_id,
            user_id,
            position,
            selected_variant_id,
            selected_station_id,
            selected_training_plan_exercise_variant_id,
            performance_score
         ) VALUES
         ('42000000-0000-0000-0000-000000009961'::uuid, '41000000-0000-0000-0000-000000009961'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 100),
         ('42000000-0000-0000-0000-000000009962'::uuid, '41000000-0000-0000-0000-000000009962'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 110),
         ('42000000-0000-0000-0000-000000009963'::uuid, '41000000-0000-0000-0000-000000009963'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 120),
         ('42000000-0000-0000-0000-000000009964'::uuid, '41000000-0000-0000-0000-000000009964'::uuid, '32000000-0000-0000-0000-000000000001'::uuid, $1::uuid, 1, '20000000-0000-0000-0000-000000000001'::uuid, '50000000-0000-0000-0000-000000000001'::uuid, '33000000-0000-0000-0000-000000000001'::uuid, 130)",
    )
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout exercise inserts should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts/exercises-performance")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let groups = body["groups"].as_array().expect("groups should be present");
    assert_eq!(groups.len(), 1);
    let row = &groups[0]["rows"][0];

    assert_eq!(row["variant_session_count_30d"], json!(3));
    assert_eq!(row["performance_status"], json!("AVAILABLE"));
    assert_eq!(row["performance_tone"], json!("GREEN"));

    let selected_average = row["selected_station_average_score_30d"]
        .as_f64()
        .expect("selected average should be numeric");
    let expected_average = (1.10_f64 + (120.0 / 110.0) + (130.0 / 120.0)) / 3.0;
    assert!((selected_average - expected_average).abs() < 1e-9);

    let score_trend_entries = row["score_trend_30d"]["entries"]
        .as_array()
        .expect("score trend entries should be present");
    assert_eq!(score_trend_entries.len(), 3);
}

// @verifies REQ-1107
#[tokio::test]
async fn get_workout_progress_includes_workouts_up_to_thirty_times_24_hours_old() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    clear_user_workout_history(&pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO workouts (id, training_plan_version_id, gym_id, user_id, started_at, completed_at) VALUES
         ($1::uuid, $3::uuid, $4::uuid, $5::uuid, NOW() - INTERVAL '30 days' + INTERVAL '1 minute' - INTERVAL '45 minutes', NOW() - INTERVAL '30 days' + INTERVAL '1 minute'),
         ($2::uuid, $3::uuid, $4::uuid, $5::uuid, NOW() - INTERVAL '30 days' - INTERVAL '1 minute' - INTERVAL '45 minutes', NOW() - INTERVAL '30 days' - INTERVAL '1 minute')",
    )
    .bind("41000000-0000-0000-0000-000000009941")
    .bind("41000000-0000-0000-0000-000000009942")
    .bind("31000000-0000-0000-0000-000000000001")
    .bind("50000000-0000-0000-0000-000000000001")
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("workout inserts should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts/progress")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let rows = body["workouts"]
        .as_array()
        .expect("progress response should include workouts array");
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["id"], json!("41000000-0000-0000-0000-000000009941"));
}

#[tokio::test]
async fn get_workout_detail_returns_contract_shape_with_ordered_exercises_and_sets() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz)",
    )
    .bind("41000000-0000-0000-0000-000000009920")
    .bind("31000000-0000-0000-0000-000000000001")
    .bind("50000000-0000-0000-0000-000000000001")
    .bind(DEV_USER_ID)
    .bind("2026-02-02T09:00:00Z")
    .bind("2026-02-02T09:30:00Z")
    .execute(&pool)
    .await
    .expect("workout insert should succeed");

    sqlx::query(
        "INSERT INTO workout_exercises (
            id,
            workout_id,
            training_plan_exercise_id,
            user_id,
            position,
            selected_variant_id,
            selected_station_id,
            selected_training_plan_exercise_variant_id,
            performance_score
         ) VALUES
         ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::uuid, $7::uuid, $8::uuid, $9),
         ($10::uuid, $2::uuid, $11::uuid, $4::uuid, $12, NULL, NULL, NULL, $13)",
    )
    .bind("42000000-0000-0000-0000-000000009920")
    .bind("41000000-0000-0000-0000-000000009920")
    .bind("32000000-0000-0000-0000-000000000002")
    .bind(DEV_USER_ID)
    .bind(2_i32)
    .bind("20000000-0000-0000-0000-000000000002")
    .bind("50000000-0000-0000-0000-000000000002")
    .bind("33000000-0000-0000-0000-000000000002")
    .bind(120_i32)
    .bind("42000000-0000-0000-0000-000000009921")
    .bind("32000000-0000-0000-0000-000000000001")
    .bind(1_i32)
    .bind(100_i32)
    .execute(&pool)
    .await
    .expect("workout exercises insert should succeed");

    sqlx::query(
        "INSERT INTO workout_sets (
            id,
            workout_exercise_id,
            user_id,
            set_index,
            set_side,
            repetition_value,
            load_display_value,
            load_display_unit,
            load_canonical_kg,
            completed_at
         ) VALUES
         ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, 'kg', $8, $9::timestamptz),
         ($10::uuid, $2::uuid, $3::uuid, $11, $12, $13, $14, 'kg', $15, $16::timestamptz),
         ($17::uuid, $18::uuid, $3::uuid, $19, $20, $21, $22, 'kg', $23, $24::timestamptz)",
    )
    .bind("43000000-0000-0000-0000-000000009920")
    .bind("42000000-0000-0000-0000-000000009920")
    .bind(DEV_USER_ID)
    .bind(1_i32)
    .bind("RIGHT")
    .bind(12_i32)
    .bind(30.0_f64)
    .bind(30.0_f64)
    .bind("2026-02-02T09:05:00Z")
    .bind("43000000-0000-0000-0000-000000009921")
    .bind(1_i32)
    .bind("LEFT")
    .bind(12_i32)
    .bind(30.0_f64)
    .bind(30.0_f64)
    .bind("2026-02-02T09:04:00Z")
    .bind("43000000-0000-0000-0000-000000009922")
    .bind("42000000-0000-0000-0000-000000009921")
    .bind(1_i32)
    .bind("BILATERAL")
    .bind(10_i32)
    .bind(20.0_f64)
    .bind(20.0_f64)
    .bind("2026-02-02T09:03:00Z")
    .execute(&pool)
    .await
    .expect("workout sets insert should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts/41000000-0000-0000-0000-000000009920")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["id"], json!("41000000-0000-0000-0000-000000009920"));
    assert_eq!(body["hero"]["duration_minutes"], json!(30));
    assert_eq!(body["completion_stats"]["exercise_count"], json!(2));
    assert_eq!(body["completion_stats"]["completed_set_count"], json!(2));
    assert_eq!(
        body["completion_stats"]["workout_progress_status"],
        json!("NOT_ENOUGH_DATA")
    );
    assert!(body["completion_stats"]["workout_progress"].is_null());

    let exercises = body["exercises"]
        .as_array()
        .expect("exercises should be an array");
    assert_eq!(exercises.len(), 2);
    assert_eq!(exercises[0]["exercise_position"], json!(1));
    assert!(exercises[0]["variant_name"].is_null());
    assert_eq!(exercises[1]["exercise_position"], json!(2));
    assert!(exercises[1]["variant_name"].is_string());
    assert!(exercises[1]["station_name"].is_string());
    assert_eq!(exercises[1]["set_tracking_mode"], json!("UNILATERAL"));

    let exercise_two_sets = exercises[1]["sets"]
        .as_array()
        .expect("sets should be an array");
    assert_eq!(exercise_two_sets.len(), 2);
    assert_eq!(exercise_two_sets[0]["set_side"], json!("LEFT"));
    assert_eq!(exercise_two_sets[1]["set_side"], json!("RIGHT"));
}

// @verifies REQ-0260
#[tokio::test]
async fn get_workout_detail_returns_not_found_for_inaccessible_workout() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    sqlx::query(
        "INSERT INTO users (id, display_name, login_name)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_ID)
    .bind("User B")
    .bind("user-b")
    .execute(&pool)
    .await
    .expect("user-b insert should succeed");

    insert_user_b_owned_workout_reference_fixture(&pool).await;

    sqlx::query(
        "INSERT INTO workouts (
            id,
            training_plan_version_id,
            gym_id,
            user_id,
            started_at,
            completed_at
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz)",
    )
    .bind("41000000-0000-0000-0000-000000009921")
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_GYM_ID)
    .bind(USER_B_ID)
    .bind("2026-02-02T10:00:00Z")
    .bind("2026-02-02T10:30:00Z")
    .execute(&pool)
    .await
    .expect("foreign workout insert should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/workouts/41000000-0000-0000-0000-000000009921")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], json!("Workout not found"));
}

// @verifies REQ-0209, REQ-0210
// @verifies REQ-0210
#[tokio::test]
async fn create_active_workout_returns_missing_exercise_context_when_gym_is_unrealizable() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    sqlx::query(
        "INSERT INTO gyms (id, name)
         VALUES ($1::uuid, $2)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind("00000000-0000-0000-0000-000000009001")
    .bind("No Options Gym")
    .execute(&pool)
    .await
    .expect("gym insert should succeed");

    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let mut payload = create_active_workout_payload();
    payload["gym_id"] = json!("00000000-0000-0000-0000-000000009001");

    let cookie = make_auth_cookie(&pool).await;
    let (status, body) = json_response(
        app,
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .body(Body::from(payload.to_string()))
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["message"],
        "Configured-gym workout start requires realizable options for every plan exercise"
    );
    assert_eq!(
        body["details"]["missing_exercises"]
            .as_array()
            .unwrap()
            .len(),
        4
    );
    assert_eq!(
        body["details"]["missing_exercises"][0]["reason"],
        "no_realizable_option_in_selected_gym"
    );
}

// @verifies REQ-0235, REQ-0233
#[tokio::test]
async fn skipped_exercise_state_persists_and_restores_on_resume() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    let (status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(create_active_workout_payload().to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let workout_id = create_body["workout"]["id"]
        .as_str()
        .expect("workout id should be present");
    let skipped_at = "2026-02-01T09:10:00Z";
    let skip_payload = json!({
        "skipped_at": skipped_at,
        "current_exercise_position": 2
    });

    let (status, update_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/1/skip"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(skip_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(update_body["workout"]["current_exercise_position"], 2);
    assert_eq!(
        suggested_set_for_position(&update_body, 1),
        suggested_set_for_position(&create_body, 1)
    );
    assert!(suggested_set_for_position(&update_body, 1)["suggested_load_input_kg"].is_number());
    assert_eq!(
        suggested_set_for_position(&update_body, 1)["repetition_kind"],
        json!("REPS")
    );
    assert!(suggested_set_for_position(&update_body, 1)["repetition_value"].is_number());

    let (status, resumed_body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(resumed_body["workout"]["current_exercise_position"], 2);
    assert_eq!(
        suggested_set_for_position(&resumed_body, 1),
        suggested_set_for_position(&update_body, 1)
    );

    let skipped_exercise = resumed_body["workout"]["exercises"]
        .as_array()
        .and_then(|exercises| {
            exercises
                .iter()
                .find(|exercise| exercise["position"] == json!(1))
        })
        .expect("skipped exercise should exist");
    let skipped_at_value = skipped_exercise["skipped_at"]
        .as_str()
        .expect("skipped_at should be a string");
    assert!(skipped_at_value.starts_with("2026-02-01 09:10:00"));
    assert_eq!(
        skipped_exercise["completed_sets"]
            .as_array()
            .expect("completed_sets should be an array")
            .len(),
        0
    );
}

// @verifies REQ-0243, REQ-0265
#[tokio::test]
async fn unilateral_left_progress_update_can_advance_while_preserving_missing_right_side() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    let (status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_configured_gym_active_workout_payload().to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let workout_id = create_body["workout"]["id"]
        .as_str()
        .expect("workout id should be present");

    let skip_payload = json!({
        "skipped_at": "2026-02-01T09:05:00Z",
        "current_exercise_position": 2
    });
    let (status, skipped_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/1/skip"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(skip_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(skipped_body["workout"]["current_exercise_position"], 2);

    let confirm_payload = json!({
        "set": {
            "load_value": 12.5,
            "repetition_value": 10
        }
    });
    let (status, confirmed_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/2/sets"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(confirm_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        suggested_set_for_position(&confirmed_body, 2)["set_side"],
        json!("RIGHT")
    );
    assert_eq!(
        suggested_set_for_position(&confirmed_body, 2)["set_index"],
        json!(1)
    );

    let update_payload = json!({
        "current_exercise_position": 3
    });

    let (status, update_body) = json_response(
        app.clone(),
        Request::builder()
            .method("PUT")
            .uri(format!("/api/active-workout/{workout_id}"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(update_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(update_body["workout"]["current_exercise_position"], 3);
    assert_eq!(
        suggested_set_for_position(&update_body, 2)["set_side"],
        json!("RIGHT")
    );
    assert_eq!(
        suggested_set_for_position(&update_body, 2)["set_index"],
        json!(1)
    );

    let (status, resumed_body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(resumed_body["workout"]["current_exercise_position"], 3);
    assert_eq!(
        suggested_set_for_position(&resumed_body, 2)["set_side"],
        json!("RIGHT")
    );
    assert_eq!(
        suggested_set_for_position(&resumed_body, 2)["set_index"],
        json!(1)
    );
}

// @verifies REQ-0242
// @verifies REQ-1182
#[tokio::test]
async fn active_workout_secs_variant_serializes_repetition_kind_and_value() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;

    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    let (status, create_body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri("/api/active-workout")
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(
                create_configured_gym_active_workout_payload().to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let workout_id = create_body["workout"]["id"]
        .as_str()
        .expect("workout id should be present");
    for position in 1..6 {
        let skip_payload = json!({
            "skipped_at": format!("2026-02-01T09:{position:02}:00Z"),
            "current_exercise_position": position + 1
        });
        let (status, _body) = json_response(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri(format!(
                    "/api/active-workout/{workout_id}/exercises/{position}/skip"
                ))
                .header("content-type", "application/json")
                .header("cookie", cookie.clone())
                .body(Body::from(skip_payload.to_string()))
                .expect("request should build"),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
    }

    let confirm_payload = json!({
        "set": {
            "load_value": null,
            "repetition_value": 45
        }
    });
    let (status, body) = json_response(
        app.clone(),
        Request::builder()
            .method("POST")
            .uri(format!("/api/active-workout/{workout_id}/exercises/6/sets"))
            .header("content-type", "application/json")
            .header("cookie", cookie.clone())
            .body(Body::from(confirm_payload.to_string()))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let secs_exercise = exercise_for_position(&body, 6);
    assert_eq!(
        secs_exercise["completed_sets"][0]["repetition_kind"],
        json!("SECS")
    );
    assert_eq!(
        secs_exercise["completed_sets"][0]["repetition_value"],
        json!(45)
    );
    assert_eq!(
        secs_exercise["suggested_set"]["repetition_kind"],
        json!("SECS")
    );
    assert_eq!(
        secs_exercise["suggested_set"]["repetition_value"],
        json!(40)
    );

    let (status, resumed_body) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri("/api/active-workout")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    let resumed_secs_exercise = exercise_for_position(&resumed_body, 6);
    assert_eq!(
        resumed_secs_exercise["completed_sets"][0]["repetition_kind"],
        json!("SECS")
    );
    assert_eq!(
        resumed_secs_exercise["completed_sets"][0]["repetition_value"],
        json!(45)
    );
    assert_eq!(
        resumed_secs_exercise["suggested_set"]["repetition_value"],
        json!(40)
    );
}

// @verifies REQ-0369
#[tokio::test]
async fn configurator_exercise_variant_compatibility_routes_reconcile_complete_station_selection() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let exercise_id = "10000000-0000-0000-0000-000000000001";
    let variant_id = "20000000-0000-0000-0000-000000000001";
    let station_id = "50000000-0000-0000-0000-000000000001";

    let (status, initial) = json_response(
        app.clone(),
        Request::builder()
            .method("GET")
            .uri(format!(
                "/api/exercises/{exercise_id}/variants/{variant_id}/compatibilities"
            ))
            .header("cookie", cookie.clone())
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(initial["exercise_id"], json!(exercise_id));
    assert!(
        initial["eligible_stations"]
            .as_array()
            .expect("eligible stations should be an array")
            .iter()
            .any(|station| station["station_id"] == json!(station_id))
    );

    let (status, reconciled) = json_response(
        app.clone(),
        Request::builder()
            .method("PUT")
            .uri(format!(
                "/api/exercises/{exercise_id}/variants/{variant_id}/compatibilities"
            ))
            .header("cookie", cookie.clone())
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "station_ids": [station_id] }).to_string(),
            ))
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        reconciled["enabled_stations"]
            .as_array()
            .expect("enabled stations should be an array")
            .iter()
            .map(|station| station["station_id"].clone())
            .collect::<Vec<_>>(),
        vec![json!(station_id)]
    );

    for payload in [
        json!({ "station_ids": ["not-a-uuid"] }),
        json!({ "station_ids": [station_id, station_id] }),
        json!({ "station_ids": [USER_B_STATION_ID] }),
    ] {
        let (status, _) = json_response(
            app.clone(),
            Request::builder()
                .method("PUT")
                .uri(format!(
                    "/api/exercises/{exercise_id}/variants/{variant_id}/compatibilities"
                ))
                .header("cookie", cookie.clone())
                .header("content-type", "application/json")
                .body(Body::from(payload.to_string()))
                .expect("request should build"),
        )
        .await;
        assert!(matches!(
            status,
            StatusCode::BAD_REQUEST | StatusCode::CONFLICT
        ));
    }

    let (status, unchanged) = json_response(
        app,
        Request::builder()
            .method("GET")
            .uri(format!(
                "/api/exercises/{exercise_id}/variants/{variant_id}/compatibilities"
            ))
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request should build"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        unchanged["enabled_stations"],
        reconciled["enabled_stations"]
    );
}

async fn start_postpone_workout(
    app: &axum::Router,
    cookie: &str,
    payload: Value,
) -> (String, Value) {
    let (status, body) =
        authorized_json(app, cookie, "POST", "/api/active-workout", Some(payload)).await;
    assert_eq!(status, StatusCode::CREATED);
    let workout_id = body["workout"]["id"]
        .as_str()
        .expect("workout id should be present")
        .to_owned();
    (workout_id, body)
}

async fn postpone(
    app: &axum::Router,
    cookie: &str,
    workout_id: &str,
    position: i64,
) -> (StatusCode, Value) {
    authorized_json(
        app,
        cookie,
        "POST",
        &format!("/api/active-workout/{workout_id}/postpone"),
        Some(json!({ "current_exercise_position": position })),
    )
    .await
}

// @verifies REQ-1161, REQ-1162
#[tokio::test]
async fn postponing_swaps_current_and_next_exercise_and_survives_a_resume() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;

    for start_payload in [
        create_active_workout_payload(),
        create_configured_gym_active_workout_payload(),
    ] {
        let (workout_id, created) = start_postpone_workout(&app, &cookie, start_payload).await;
        let original = exercise_names_in_order(&created);

        let (status, postponed) = postpone(&app, &cookie, &workout_id, 1).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(postponed["workout"]["current_exercise_position"], 1);
        let mut expected = original.clone();
        expected.swap(0, 1);
        assert_eq!(exercise_names_in_order(&postponed), expected);
        assert_eq!(
            exercise_for_position(&postponed, 2)["exercise_name"],
            json!(original[0])
        );

        let (status, resumed) =
            authorized_json(&app, &cookie, "GET", "/api/active-workout", None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(exercise_names_in_order(&resumed), expected);
        assert_eq!(resumed["workout"]["current_exercise_position"], 1);

        let status = empty_response_status(
            app.clone(),
            Request::builder()
                .method("DELETE")
                .uri(format!("/api/active-workout/{workout_id}"))
                .header("cookie", cookie.clone())
                .body(Body::empty())
                .expect("request should build"),
        )
        .await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }
}

// @verifies REQ-1161
#[tokio::test]
async fn postponed_exercise_keeps_its_data_and_can_be_postponed_repeatedly() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (workout_id, created) = start_postpone_workout(
        &app,
        &cookie,
        create_configured_gym_active_workout_payload(),
    )
    .await;
    let original = exercise_names_in_order(&created);
    let first_option =
        exercise_for_position(&created, 1)["selected_training_plan_exercise_variant_id"].clone();

    let (status, body) = postpone(&app, &cookie, &workout_id, 1).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        exercise_for_position(&body, 2)["selected_training_plan_exercise_variant_id"],
        first_option
    );

    let (status, body) = postpone(&app, &cookie, &workout_id, 1).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(exercise_names_in_order(&body), original);
}

// @verifies REQ-1160
#[tokio::test]
async fn postponing_is_refused_with_conflict_for_progress_skip_and_last_exercise() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (workout_id, created) =
        start_postpone_workout(&app, &cookie, create_active_workout_payload()).await;
    let last_position =
        i64::try_from(exercise_names_in_order(&created).len()).expect("exercise count should fit");

    let (status, _) = postpone(&app, &cookie, &workout_id, 2).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let (status, _) = postpone(&app, &cookie, &workout_id, last_position + 1).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let (status, _) = postpone(&app, &cookie, &workout_id, 0).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let (status, _) = postpone(&app, &cookie, "00000000-0000-0000-0000-0000000000ff", 1).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = authorized_json(
        &app,
        &cookie,
        "POST",
        &format!("/api/active-workout/{workout_id}/exercises/1/sets"),
        Some(json!({ "set": { "load_value": 20.0, "repetition_value": 10 } })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _) = postpone(&app, &cookie, &workout_id, 1).await;
    assert_eq!(status, StatusCode::CONFLICT);

    let (status, _) = authorized_json(
        &app,
        &cookie,
        "PUT",
        &format!("/api/active-workout/{workout_id}"),
        Some(json!({ "current_exercise_position": 2 })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    for position in 2..last_position {
        let (status, _) = authorized_json(
            &app,
            &cookie,
            "POST",
            &format!("/api/active-workout/{workout_id}/exercises/{position}/skip"),
            Some(json!({
                "skipped_at": "2026-02-01T09:11:00Z",
                "current_exercise_position": position + 1
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
    }
    let (status, _) = postpone(&app, &cookie, &workout_id, last_position).await;
    assert_eq!(status, StatusCode::CONFLICT);
}

// @verifies REQ-1163
#[tokio::test]
async fn completed_workout_stores_the_postponed_order() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let pool = db.pool.clone();
    let app = app_router(AppState {
        repository: DomainRepository::new(pool.clone()),
    });
    let cookie = make_auth_cookie(&pool).await;
    let (workout_id, created) =
        start_postpone_workout(&app, &cookie, create_active_workout_payload()).await;
    let original = exercise_names_in_order(&created);
    let count = i64::try_from(original.len()).expect("exercise count should fit");

    let (status, _) = postpone(&app, &cookie, &workout_id, 1).await;
    assert_eq!(status, StatusCode::OK);

    for position in 1..=count {
        let (status, _) = authorized_json(
            &app,
            &cookie,
            "POST",
            &format!("/api/active-workout/{workout_id}/exercises/{position}/sets"),
            Some(json!({ "set": { "load_value": 20.0, "repetition_value": 10 } })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        if position < count {
            let (status, _) = authorized_json(
                &app,
                &cookie,
                "PUT",
                &format!("/api/active-workout/{workout_id}"),
                Some(json!({ "current_exercise_position": position + 1 })),
            )
            .await;
            assert_eq!(status, StatusCode::OK);
        }
    }
    let (status, _) = authorized_json(
        &app,
        &cookie,
        "POST",
        &format!("/api/active-workout/{workout_id}/complete"),
        Some(complete_active_workout_payload()),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (status, detail) = authorized_json(
        &app,
        &cookie,
        "GET",
        &format!("/api/workouts/{workout_id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let mut expected = original;
    expected.swap(0, 1);
    let stored: Vec<String> = detail["exercises"]
        .as_array()
        .expect("detail exercises should be an array")
        .iter()
        .map(|exercise| exercise["exercise_name"].as_str().expect("name").to_owned())
        .collect();
    assert_eq!(stored, expected);
}
