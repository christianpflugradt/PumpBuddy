use axum::{
    Extension, Json,
    extract::{Path, Query, State},
    http::{
        HeaderMap, StatusCode,
        header::{HOST, LOCATION, ORIGIN},
    },
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::{
    application::strava::{
        StravaCallbackFailure, StravaError, StravaSettings, StravaSettingsUpdate,
        complete_authorization, disconnect, load_settings, start_authorization, update_settings,
    },
    application::strava_share::{
        ShareFailure, ShareState, ShareView, StravaShareError, share_view, share_workout,
    },
    persistence::DomainRepository,
    strava::StravaRuntime,
};

use super::models::validate_utc_offset;
use super::{ApiError, AppState, error::map_persistence_error, session::AuthenticatedSession};
use crate::models::{
    ShareWorkoutOnStravaRequest, StravaAuthorizationResponse, StravaSettingsResponse,
    StravaSettingsUpdateRequest, StravaShare, StravaSharingOptions, strava_share,
};

const NOT_ENABLED_MESSAGE: &str = "The Strava integration is not enabled";
const SETTINGS_REDIRECT_CONNECTED: &str = "/?strava=connected";
const SETTINGS_REDIRECT_ERROR: &str = "/?strava=error";

pub(crate) async fn get_strava_settings(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    headers: HeaderMap,
) -> Result<Json<StravaSettingsResponse>, ApiError> {
    let settings = load_settings(&state.repository, &strava, &session.user_id)
        .await
        .map_err(map_strava_error)?;
    Ok(Json(settings_response(
        settings,
        request_origin(&headers)?.domain,
    )))
}

pub(crate) async fn put_strava_settings(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    headers: HeaderMap,
    Json(payload): Json<StravaSettingsUpdateRequest>,
) -> Result<Json<StravaSettingsResponse>, ApiError> {
    let settings = update_settings(
        &state.repository,
        &strava,
        &session.user_id,
        StravaSettingsUpdate {
            client_id: payload.client_id,
            client_secret: payload.client_secret,
            auto_share: payload.auto_share,
            include_gym_name: payload.include_gym_name,
            share_exercises: payload.share_exercises,
        },
    )
    .await
    .map_err(map_strava_error)?;
    Ok(Json(settings_response(
        settings,
        request_origin(&headers)?.domain,
    )))
}

pub(crate) async fn delete_strava_settings(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
) -> Result<StatusCode, ApiError> {
    disconnect(&state.repository, &strava, &session.user_id, now_unix())
        .await
        .map_err(map_strava_error)?;
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn post_strava_authorization(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    headers: HeaderMap,
) -> Result<Json<StravaAuthorizationResponse>, ApiError> {
    let origin = request_origin(&headers)?.origin;
    let authorize_url = start_authorization(&state.repository, &strava, &session.user_id, &origin)
        .await
        .map_err(map_strava_error)?;
    Ok(Json(StravaAuthorizationResponse { authorize_url }))
}

#[derive(Debug, Deserialize)]
pub(crate) struct StravaCallbackQuery {
    state: Option<String>,
    code: Option<String>,
    error: Option<String>,
}

/// Public route: the session cookie is not sent on the cross-site redirect from Strava,
/// so the single-use state is the only credential.
pub(crate) async fn strava_callback(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Query(query): Query<StravaCallbackQuery>,
) -> Response {
    let outcome = match (query.state, query.code, query.error) {
        (Some(state_value), Some(code), None) => {
            complete_authorization(&state.repository, &strava, &state_value, &code).await
        }
        _ => Err(StravaCallbackFailure::Rejected),
    };
    let target = match outcome {
        Ok(()) => SETTINGS_REDIRECT_CONNECTED,
        Err(_) => SETTINGS_REDIRECT_ERROR,
    };
    (StatusCode::SEE_OTHER, [(LOCATION, target)]).into_response()
}

pub(crate) async fn share_workout_on_strava(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    Path(workout_id): Path<String>,
    Json(payload): Json<ShareWorkoutOnStravaRequest>,
) -> Result<Response, ApiError> {
    let utc_offset_minutes = validate_utc_offset(Some(payload.utc_offset_minutes))?;
    let outcome = share_workout(
        &state.repository,
        &strava,
        &session.user_id,
        &workout_id,
        utc_offset_minutes,
        now_unix(),
    )
    .await;
    match outcome {
        Ok(view) => Ok(Json(strava_share_response(view)).into_response()),
        Err(StravaShareError::AlreadyShared(view)) => {
            Ok((StatusCode::CONFLICT, Json(strava_share_response(view))).into_response())
        }
        Err(error) => Err(map_share_error(error)),
    }
}

/// The share to show on a workout answer; `None` while the user has no connection.
pub(crate) async fn share_response(
    repository: &DomainRepository,
    strava: &StravaRuntime,
    user_id: &str,
    workout_id: &str,
) -> Result<Option<Box<StravaShare>>, ApiError> {
    let view = share_view(repository, strava, user_id, workout_id, now_unix())
        .await
        .map_err(map_share_error)?;
    Ok(view.map(|view| Box::new(strava_share_response(view))))
}

pub(crate) fn pending_share_response() -> StravaShare {
    strava_share_response(crate::application::strava_share::pending_view())
}

fn strava_share_response(view: ShareView) -> StravaShare {
    StravaShare {
        status: match view.state {
            ShareState::NotShared => strava_share::Status::NotShared,
            ShareState::Pending => strava_share::Status::Pending,
            ShareState::Shared => strava_share::Status::Shared,
            ShareState::Failed => strava_share::Status::Failed,
        },
        strava_activity_id: view.strava_activity_id,
        error_code: view.failure.map(|failure| match failure {
            ShareFailure::ReconnectRequired => strava_share::ErrorCode::ReconnectRequired,
            ShareFailure::RateLimited => strava_share::ErrorCode::RateLimited,
            ShareFailure::Unavailable => strava_share::ErrorCode::Unavailable,
            ShareFailure::Rejected => strava_share::ErrorCode::Rejected,
            ShareFailure::Stalled => strava_share::ErrorCode::Stalled,
            ShareFailure::UnmappedExercises => strava_share::ErrorCode::UnmappedExercises,
        }),
    }
}

fn map_share_error(error: StravaShareError) -> ApiError {
    match error {
        StravaShareError::Disabled => ApiError::ServiceDisabled(NOT_ENABLED_MESSAGE.to_owned()),
        StravaShareError::NotConnected => {
            ApiError::Validation("Strava is not connected".to_owned())
        }
        StravaShareError::NotFound => ApiError::NotFound("Workout not found".to_owned()),
        StravaShareError::NotCompleted => {
            ApiError::Validation("Only a completed workout can be shared".to_owned())
        }
        StravaShareError::MissingStartTime => {
            ApiError::Validation("The workout has no start time and cannot be shared".to_owned())
        }
        StravaShareError::AlreadyShared(_) | StravaShareError::Internal => ApiError::Internal,
        StravaShareError::Persistence(error) => map_persistence_error(error),
    }
}

fn settings_response(settings: StravaSettings, callback_domain: String) -> StravaSettingsResponse {
    StravaSettingsResponse {
        client_id: settings.client_id,
        has_client_secret: settings.has_client_secret,
        connected: settings.connected,
        athlete_name: settings.athlete_name,
        sharing: Box::new(StravaSharingOptions {
            auto_share: settings.sharing.auto_share,
            include_gym_name: settings.sharing.include_gym_name,
            share_exercises: settings.sharing.share_exercises,
        }),
        callback_domain,
    }
}

fn map_strava_error(error: StravaError) -> ApiError {
    match error {
        StravaError::Disabled => ApiError::ServiceDisabled(NOT_ENABLED_MESSAGE.to_owned()),
        StravaError::Validation(message) => ApiError::Validation(message),
        StravaError::Internal => ApiError::Internal,
        StravaError::Persistence(error) => map_persistence_error(error),
    }
}

pub(crate) fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|elapsed| i64::try_from(elapsed.as_secs()).ok())
        .unwrap_or_default()
}

struct RequestOrigin {
    origin: String,
    domain: String,
}

/// The public origin the browser used. The browser's `Origin` header wins, because the
/// proxy in front of the backend only sees plain HTTP.
fn request_origin(headers: &HeaderMap) -> Result<RequestOrigin, ApiError> {
    let header = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
    let browser_origin = header(ORIGIN.as_str()).and_then(|value| value.split_once("://"));

    let scheme = browser_origin
        .map(|(scheme, _)| scheme)
        .or_else(|| header("x-forwarded-proto"))
        .unwrap_or("http");
    let host = browser_origin
        .map(|(_, host)| host)
        .or_else(|| header("x-forwarded-host"))
        .or_else(|| header(HOST.as_str()))
        .ok_or_else(|| ApiError::Validation("The request carries no host".to_owned()))?;

    let valid_scheme = matches!(scheme, "http" | "https");
    let valid_host = !host.is_empty()
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']'));
    if !valid_scheme || !valid_host {
        return Err(ApiError::Validation(
            "The request origin is not valid".to_owned(),
        ));
    }

    let domain = host
        .rsplit_once(':')
        .filter(|(_, port)| port.chars().all(|c| c.is_ascii_digit()))
        .map_or(host, |(name, _)| name);
    Ok(RequestOrigin {
        origin: format!("{scheme}://{host}"),
        domain: domain.to_owned(),
    })
}

#[cfg(test)]
mod tests;
