use axum::{
    Extension, Json,
    extract::{Query, State},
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
    strava::StravaRuntime,
};

use super::{ApiError, AppState, error::map_persistence_error, session::AuthenticatedSession};
use crate::models::{
    StravaAuthorizationResponse, StravaSettingsResponse, StravaSettingsUpdateRequest,
    StravaSharingOptions,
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

fn settings_response(settings: StravaSettings, callback_domain: String) -> StravaSettingsResponse {
    StravaSettingsResponse {
        client_id: settings.client_id,
        has_client_secret: settings.has_client_secret,
        connected: settings.connected,
        athlete_name: settings.athlete_name,
        sharing: Box::new(StravaSharingOptions {
            auto_share: settings.sharing.auto_share,
            include_gym_name: settings.sharing.include_gym_name,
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

fn now_unix() -> i64 {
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
