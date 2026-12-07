use super::AppState;
use axum::{extract::State, http::StatusCode};

pub(super) async fn ready(State(state): State<AppState>) -> StatusCode {
    if state.repository.schema_is_current().await {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    }
}
