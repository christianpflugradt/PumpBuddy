use super::{ApiError, map_persistence_error};

// @verifies REQ-0161
#[test]
fn map_persistence_error_converts_non_database_errors_to_internal() {
    match map_persistence_error(crate::persistence::PersistenceError::Sqlx(
        sqlx::Error::RowNotFound,
    )) {
        ApiError::Internal => {}
        other => panic!("unexpected error: {other:?}"),
    }
}

use super::{ErrorDetails, MissingExerciseDetail};
use crate::persistence::PersistenceError;
use axum::{body::to_bytes, http::StatusCode, response::IntoResponse};
use serde_json::{Value, json};
use std::borrow::Cow;

const INVALID_INPUT_MESSAGE: &str = "Workout payload contains an invalid identifier or timestamp";
const MISSING_REFERENCE_MESSAGE: &str = "A referenced record was not found";

async fn parts(error: ApiError) -> (StatusCode, Vec<u8>) {
    let response = error.into_response();
    let status = response.status();
    let body = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body should read")
        .to_vec();
    (status, body)
}

async fn json_parts(error: ApiError) -> (StatusCode, Value) {
    let (status, body) = parts(error).await;
    (
        status,
        serde_json::from_slice(&body).expect("body should be json"),
    )
}

#[derive(Debug)]
struct FakeDatabaseError {
    code: Option<&'static str>,
    message: &'static str,
}

impl std::fmt::Display for FakeDatabaseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for FakeDatabaseError {}

impl sqlx::error::DatabaseError for FakeDatabaseError {
    fn message(&self) -> &str {
        self.message
    }

    fn code(&self) -> Option<Cow<'_, str>> {
        self.code.map(Cow::Borrowed)
    }

    fn as_error(&self) -> &(dyn std::error::Error + Send + Sync + 'static) {
        self
    }

    fn as_error_mut(&mut self) -> &mut (dyn std::error::Error + Send + Sync + 'static) {
        self
    }

    fn into_error(self: Box<Self>) -> Box<dyn std::error::Error + Send + Sync + 'static> {
        self
    }

    fn kind(&self) -> sqlx::error::ErrorKind {
        sqlx::error::ErrorKind::Other
    }
}

fn database_error(code: Option<&'static str>, message: &'static str) -> ApiError {
    map_persistence_error(PersistenceError::Sqlx(sqlx::Error::Database(Box::new(
        FakeDatabaseError { code, message },
    ))))
}

// @verifies REQ-0153
#[tokio::test]
async fn unauthorized_error_answers_401_with_an_empty_body() {
    let (status, body) = parts(ApiError::Unauthorized).await;

    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body, Vec::<u8>::new());
}

// @verifies REQ-0154
#[tokio::test]
async fn validation_error_answers_400_with_json_message() {
    let (status, body) = json_parts(ApiError::Validation("name is required".to_owned())).await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body, json!({ "message": "name is required" }));
}

// @verifies REQ-0155
#[tokio::test]
async fn not_found_error_answers_404_with_json_message() {
    let (status, body) = json_parts(ApiError::NotFound("Gym not found".to_owned())).await;

    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body, json!({ "message": "Gym not found" }));
}

// @verifies REQ-0156
#[tokio::test]
async fn conflict_error_answers_409_with_json_message() {
    let (status, body) = json_parts(ApiError::Conflict("Name already used".to_owned())).await;

    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body, json!({ "message": "Name already used" }));
}

// @verifies REQ-0157, REQ-0149
#[tokio::test]
async fn internal_error_answers_500_with_a_generic_message_only() {
    let (status, body) = json_parts(ApiError::Internal).await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(body, json!({ "message": "Internal server error" }));

    let translated = ApiError::from(crate::api::boundary::EnumTranslationError {
        field: "repetition_kind",
        value: "secret-internal-value".to_owned(),
    });
    let (status, body) = json_parts(translated).await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(body, json!({ "message": "Internal server error" }));
}

// @verifies REQ-0152, REQ-0210
#[tokio::test]
async fn validation_details_contain_only_populated_members() {
    let (status, body) = json_parts(ApiError::ValidationWithDetails {
        message: "blocked".to_owned(),
        details: ErrorDetails::default(),
    })
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body, json!({ "message": "blocked", "details": {} }));

    let (_, body) = json_parts(ApiError::ValidationWithDetails {
        message: "blocked".to_owned(),
        details: ErrorDetails {
            selected_gym_id: Some("gym-1".to_owned()),
            missing_exercises: vec![MissingExerciseDetail {
                training_plan_exercise_id: "tpe-1".to_owned(),
                exercise_name: "Squat".to_owned(),
                exercise_position: 2,
                reason: "no_realizable_option_in_selected_gym".to_owned(),
            }],
        },
    })
    .await;
    assert_eq!(body["details"]["selected_gym_id"], json!("gym-1"));
    assert_eq!(
        body["details"]["missing_exercises"][0]["exercise_position"],
        json!(2)
    );
}

// @verifies REQ-0158
#[tokio::test]
async fn persistence_conflict_and_not_found_keep_their_messages() {
    let (status, body) = json_parts(map_persistence_error(PersistenceError::Conflict(
        "in use".to_owned(),
    )))
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["message"], json!("in use"));

    let (status, body) = json_parts(map_persistence_error(PersistenceError::NotFound(
        "missing".to_owned(),
    )))
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], json!("missing"));
}

// @verifies REQ-0159
#[tokio::test]
async fn malformed_identifier_and_timestamp_database_errors_answer_400() {
    for code in ["22P02", "22007"] {
        let (status, body) = json_parts(database_error(Some(code), "db text")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(body["message"], json!(INVALID_INPUT_MESSAGE));
    }
}

// @verifies REQ-0160
#[tokio::test]
async fn foreign_key_violation_database_error_answers_404() {
    let (status, body) = json_parts(database_error(Some("23503"), "db text")).await;

    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], json!(MISSING_REFERENCE_MESSAGE));
}

// @verifies REQ-0161
#[tokio::test]
async fn unrecognized_database_errors_answer_a_generic_500() {
    let (status, body) = json_parts(database_error(Some("XX000"), "secret table name")).await;

    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(body, json!({ "message": "Internal server error" }));
}

// @verifies REQ-0162
#[tokio::test]
async fn database_errors_without_code_are_classified_by_message() {
    let (status, body) = json_parts(database_error(
        None,
        "insert or update on table violates foreign key constraint",
    ))
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["message"], json!(MISSING_REFERENCE_MESSAGE));

    let (status, body) =
        json_parts(database_error(None, "invalid input syntax for type uuid")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["message"], json!(INVALID_INPUT_MESSAGE));

    let (status, _) = json_parts(database_error(None, "connection reset")).await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
}
