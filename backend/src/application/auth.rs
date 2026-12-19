use crate::domain::SuggestionPreferences;
use crate::persistence::{
    ActiveUserSecret, AuthRepository, AuthenticatedSession as PersistedSession, LoginAttemptState,
    PersistenceError, SideMenuMiddleClickCounts, SideMenuMiddleScreen,
};
use argon2::{
    Argon2, PasswordVerifier,
    password_hash::{PasswordHasher, phc::PasswordHash},
};
use base64::{Engine as _, engine::general_purpose};
use sha2::{Digest, Sha256};
use uuid::Uuid;

const SESSION_TOKEN_BYTES: usize = 32;
const NEW_PASSWORD_MIN_LENGTH: usize = 8;
const MIN_MAX_LOAD_KG: f64 = 100.0;
const MAX_MAX_LOAD_KG: f64 = 999.0;
const SESSION_REVOKE_REASON_LOGOUT: &str = "logout";
const LOGIN_ATTEMPT_WINDOW_SECONDS: i32 = 5 * 60;
const LOGIN_ATTEMPT_PRINCIPAL_THRESHOLD: i32 = 5;
const LOGIN_ATTEMPT_LOCKOUT_SECONDS: i32 = 10 * 60;
const PASSWORD_CHANGE_ATTEMPT_KEY_PREFIX: &str = "password_change";
const INVALID_FAVORITE_GYM_ID_MESSAGE: &str = "favorite_gym_id is invalid";

#[derive(Debug)]
pub enum AuthError {
    InvalidCredentials,
    CurrentPasswordMismatch,
    Internal,
    Validation(String),
    Persistence(PersistenceError),
}

#[derive(Debug)]
pub struct LoginSession {
    pub session_token: String,
}

#[derive(Clone, Debug)]
pub struct AuthenticatedSession {
    pub user_id: String,
    pub display_name: String,
    pub login: Option<String>,
    pub registration_date: Option<String>,
    pub favorite_gym_id: Option<String>,
    pub max_load_kg: f64,
    pub suggestion_preferences: SuggestionPreferences,
    pub side_menu_middle_click_counts: SideMenuMiddleClickCounts,
}

impl From<PersistedSession> for AuthenticatedSession {
    fn from(session: PersistedSession) -> Self {
        Self {
            user_id: session.user_id,
            display_name: session.display_name,
            login: session.login,
            registration_date: session.registration_date,
            favorite_gym_id: session.favorite_gym_id,
            max_load_kg: session.max_load_kg,
            suggestion_preferences: session.suggestion_preferences,
            side_menu_middle_click_counts: session.side_menu_middle_click_counts,
        }
    }
}

pub async fn login_with_credentials(
    repository: &(impl AuthRepository + ?Sized),
    login: &str,
    password: &str,
    user_agent: Option<&str>,
) -> Result<LoginSession, AuthError> {
    let attempt_key = login.trim();

    let attempt_state = load_login_attempt_state(repository, attempt_key).await?;
    if is_currently_blocked(attempt_state.as_ref()) {
        log_login_failure_event("throttled", attempt_key, None);
        return Err(AuthError::InvalidCredentials);
    }

    if password.is_empty() {
        record_failed_login_attempt(repository, attempt_key).await?;
        log_login_failure_event("invalid_credentials", attempt_key, None);
        return Err(AuthError::InvalidCredentials);
    }

    if attempt_key.is_empty() {
        record_failed_login_attempt(repository, attempt_key).await?;
        log_login_failure_event("invalid_credentials", attempt_key, None);
        return Err(AuthError::InvalidCredentials);
    }

    let secret = repository
        .fetch_active_user_secret(attempt_key)
        .await
        .map_err(AuthError::Persistence)?;

    let Some(secret) = secret else {
        record_failed_login_attempt(repository, attempt_key).await?;
        log_login_failure_event("invalid_credentials", attempt_key, None);
        return Err(AuthError::InvalidCredentials);
    };

    match verify_password(password, &secret) {
        Ok(()) => {}
        Err(AuthError::InvalidCredentials) => {
            let attempt_after = record_failed_login_attempt(repository, attempt_key).await?;
            log_login_failure_event("invalid_credentials", attempt_key, Some(&attempt_after));
            return Err(AuthError::InvalidCredentials);
        }
        Err(other) => return Err(other),
    }

    let (session_token, session_token_hash) = generate_session_token_pair();

    clear_login_attempt(repository, attempt_key).await?;

    repository
        .create_login_session(&secret.id, &secret.user_id, &session_token_hash, user_agent)
        .await
        .map_err(AuthError::Persistence)?;

    Ok(LoginSession { session_token })
}

async fn load_login_attempt_state(
    repository: &(impl AuthRepository + ?Sized),
    attempt_key: &str,
) -> Result<Option<LoginAttemptState>, AuthError> {
    repository
        .fetch_login_attempt_state(attempt_key, LOGIN_ATTEMPT_WINDOW_SECONDS)
        .await
        .map_err(AuthError::Persistence)
}

async fn record_failed_login_attempt(
    repository: &(impl AuthRepository + ?Sized),
    attempt_key: &str,
) -> Result<LoginAttemptState, AuthError> {
    repository
        .record_failed_login_attempt(
            attempt_key,
            LOGIN_ATTEMPT_WINDOW_SECONDS,
            LOGIN_ATTEMPT_PRINCIPAL_THRESHOLD,
            LOGIN_ATTEMPT_LOCKOUT_SECONDS,
        )
        .await
        .map_err(AuthError::Persistence)
}

async fn clear_login_attempt(
    repository: &(impl AuthRepository + ?Sized),
    attempt_key: &str,
) -> Result<(), AuthError> {
    repository
        .clear_login_attempt_state(attempt_key)
        .await
        .map_err(AuthError::Persistence)?;
    Ok(())
}

fn is_currently_blocked(state: Option<&LoginAttemptState>) -> bool {
    state
        .and_then(|snapshot| snapshot.blocked_until.as_ref())
        .is_some()
}

fn log_login_failure_event(
    reason: &str,
    attempt_key: &str,
    attempt_state: Option<&LoginAttemptState>,
) {
    let blocked = attempt_state
        .and_then(|value| value.blocked_until.as_ref())
        .is_some();

    eprintln!(
        "event=auth_login_failure reason=\"{}\" attempt_hash=\"{}\" failures=\"{}\" blocked=\"{}\"",
        sanitize_telemetry(reason),
        hash_telemetry_key(attempt_key),
        attempt_state.map_or_else(Default::default, |value| value.failure_count),
        blocked
    );
}

fn hash_telemetry_key(value: &str) -> String {
    let digest = Sha256::digest(value.as_bytes());
    let encoded = general_purpose::STANDARD_NO_PAD.encode(digest);
    encoded.chars().take(16).collect()
}

fn sanitize_telemetry(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

pub(crate) async fn resolve_session(
    repository: &(impl AuthRepository + ?Sized),
    session_token: &str,
) -> Result<Option<AuthenticatedSession>, AuthError> {
    let session_token = session_token.trim();
    if session_token.is_empty() {
        return Ok(None);
    }

    let session_token_hash = hash_session_token(session_token);
    let session = repository
        .touch_session(&session_token_hash)
        .await
        .map_err(AuthError::Persistence)?;

    Ok(session.map(AuthenticatedSession::from))
}

pub(crate) async fn logout_session(
    repository: &(impl AuthRepository + ?Sized),
    session_token: &str,
) -> Result<(), AuthError> {
    let session_token = session_token.trim();
    if session_token.is_empty() {
        return Ok(());
    }

    let session_token_hash = hash_session_token(session_token);
    repository
        .revoke_session(&session_token_hash, SESSION_REVOKE_REASON_LOGOUT)
        .await
        .map_err(AuthError::Persistence)?;

    Ok(())
}

pub(crate) enum FavoriteGymUpdate<'a> {
    Unchanged,
    Clear,
    Set(&'a str),
}

pub(crate) async fn update_session_display_name(
    repository: &(impl AuthRepository + ?Sized),
    user_id: &str,
    display_name: &str,
    favorite_gym: FavoriteGymUpdate<'_>,
    max_load_kg: Option<f64>,
    set_drop_percent: Option<i32>,
    progression_gap_days: Option<i32>,
) -> Result<Option<AuthenticatedSession>, AuthError> {
    let normalized = display_name.trim();
    if normalized.is_empty() {
        return Err(AuthError::Validation("display_name is required".to_owned()));
    }

    if normalized.len() > 120 {
        return Err(AuthError::Validation(
            "display_name must be 120 characters or fewer".to_owned(),
        ));
    }

    if set_drop_percent.is_some_and(|value| !(0..=30).contains(&value)) {
        return Err(AuthError::Validation(
            "set_drop_percent must be between 0 and 30".to_owned(),
        ));
    }
    if progression_gap_days.is_some_and(|value| !(1..=365).contains(&value)) {
        return Err(AuthError::Validation(
            "progression_gap_days must be between 1 and 365".to_owned(),
        ));
    }
    if let Some(max_load_kg) = max_load_kg {
        validate_max_load_kg(max_load_kg)?;
    }

    let favorite_gym_id = match favorite_gym {
        FavoriteGymUpdate::Unchanged => None,
        FavoriteGymUpdate::Clear => Some(None),
        FavoriteGymUpdate::Set(id) => Some(Some(id)),
    };
    if let Some(favorite_gym_id) = favorite_gym_id {
        let normalized_favorite_gym_id = normalize_favorite_gym_id(favorite_gym_id)?;
        if let Some(favorite_gym_id) = normalized_favorite_gym_id.as_deref() {
            let favorite_gym_exists = repository
                .favorite_gym_exists_for_user(user_id, favorite_gym_id)
                .await
                .map_err(AuthError::Persistence)?;
            if !favorite_gym_exists {
                return Err(AuthError::Validation(
                    INVALID_FAVORITE_GYM_ID_MESSAGE.to_owned(),
                ));
            }
        }
        repository
            .update_favorite_gym_preference_for_user(user_id, normalized_favorite_gym_id.as_deref())
            .await
            .map_err(AuthError::Persistence)?;
    }

    if let Some(max_load_kg) = max_load_kg {
        repository
            .update_max_load_kg_preference_for_user(user_id, max_load_kg)
            .await
            .map_err(AuthError::Persistence)?;
    }

    if set_drop_percent.is_some() || progression_gap_days.is_some() {
        repository
            .update_suggestion_preferences_for_user(user_id, set_drop_percent, progression_gap_days)
            .await
            .map_err(AuthError::Persistence)?;
    }

    let session = repository
        .update_session_display_name(user_id, normalized)
        .await
        .map_err(AuthError::Persistence)?;

    Ok(session.map(AuthenticatedSession::from))
}

pub(crate) async fn increment_side_menu_middle_click_count(
    repository: &(impl AuthRepository + ?Sized),
    user_id: &str,
    screen: SideMenuMiddleScreen,
) -> Result<SideMenuMiddleClickCounts, AuthError> {
    repository
        .increment_side_menu_middle_click_count_for_user(user_id, screen)
        .await
        .map_err(AuthError::Persistence)
}

pub(crate) async fn update_password(
    repository: &(impl AuthRepository + ?Sized),
    user_id: &str,
    current_password: &str,
    new_password: &str,
    confirm_new_password: &str,
) -> Result<(), AuthError> {
    if current_password.is_empty() {
        return Err(AuthError::Validation(
            "current_password is required".to_owned(),
        ));
    }

    if new_password.is_empty() {
        return Err(AuthError::Validation("new_password is required".to_owned()));
    }

    if new_password.chars().count() < NEW_PASSWORD_MIN_LENGTH {
        return Err(AuthError::Validation(
            "new_password must be at least 8 characters".to_owned(),
        ));
    }

    if confirm_new_password.is_empty() {
        return Err(AuthError::Validation(
            "confirm_new_password is required".to_owned(),
        ));
    }

    if new_password != confirm_new_password {
        return Err(AuthError::Validation(
            "new_password and confirm_new_password must match".to_owned(),
        ));
    }

    let attempt_key = password_change_attempt_key(user_id);
    let attempt_state = repository
        .fetch_login_attempt_state(attempt_key.as_str(), LOGIN_ATTEMPT_WINDOW_SECONDS)
        .await
        .map_err(AuthError::Persistence)?;
    if is_currently_blocked(attempt_state.as_ref()) {
        return Err(AuthError::CurrentPasswordMismatch);
    }

    let Some(secret) = repository
        .fetch_active_user_secret_for_user(user_id)
        .await
        .map_err(AuthError::Persistence)?
    else {
        return Err(AuthError::Internal);
    };

    match verify_password(current_password, &secret) {
        Ok(()) => {}
        Err(AuthError::InvalidCredentials) => {
            repository
                .record_failed_login_attempt(
                    attempt_key.as_str(),
                    LOGIN_ATTEMPT_WINDOW_SECONDS,
                    LOGIN_ATTEMPT_PRINCIPAL_THRESHOLD,
                    LOGIN_ATTEMPT_LOCKOUT_SECONDS,
                )
                .await
                .map_err(AuthError::Persistence)?;
            return Err(AuthError::CurrentPasswordMismatch);
        }
        Err(other) => return Err(other),
    }

    let replacement_secret_hash = hash_password(new_password)?;

    repository
        .clear_login_attempt_state(attempt_key.as_str())
        .await
        .map_err(AuthError::Persistence)?;

    repository
        .rotate_user_secret(user_id, &secret.id, &replacement_secret_hash)
        .await
        .map_err(AuthError::Persistence)?;

    Ok(())
}

fn password_change_attempt_key(user_id: &str) -> String {
    format!("{PASSWORD_CHANGE_ATTEMPT_KEY_PREFIX}:{user_id}")
}

fn normalize_favorite_gym_id(favorite_gym_id: Option<&str>) -> Result<Option<String>, AuthError> {
    let Some(favorite_gym_id) = favorite_gym_id else {
        return Ok(None);
    };

    let normalized = favorite_gym_id.trim();
    if normalized.is_empty() {
        return Err(AuthError::Validation(
            "favorite_gym_id must be a valid uuid".to_owned(),
        ));
    }

    Uuid::parse_str(normalized)
        .map_err(|_| AuthError::Validation("favorite_gym_id must be a valid uuid".to_owned()))?;

    Ok(Some(normalized.to_owned()))
}

fn validate_max_load_kg(max_load_kg: f64) -> Result<(), AuthError> {
    if !max_load_kg.is_finite() || !(MIN_MAX_LOAD_KG..=MAX_MAX_LOAD_KG).contains(&max_load_kg) {
        return Err(AuthError::Validation(
            "max_load_kg must be between 100 and 999".to_owned(),
        ));
    }

    Ok(())
}

fn verify_password(password: &str, secret: &ActiveUserSecret) -> Result<(), AuthError> {
    let parsed_hash = PasswordHash::new(&secret.secret_hash).map_err(|_| AuthError::Internal)?;
    let argon2 = Argon2::default();

    argon2
        .verify_password(password.as_bytes(), &parsed_hash)
        .map_err(|_| AuthError::InvalidCredentials)
}

fn hash_password(password: &str) -> Result<String, AuthError> {
    let argon2 = Argon2::default();

    argon2
        .hash_password(password.as_bytes())
        .map_err(|_| AuthError::Internal)
        .map(|hash| hash.to_string())
}

fn generate_session_token_pair() -> (String, String) {
    let mut raw_token = [0u8; SESSION_TOKEN_BYTES];
    rand::fill(&mut raw_token);

    let session_token = general_purpose::URL_SAFE_NO_PAD.encode(raw_token);
    let session_token_hash = hash_session_token(&session_token);

    (session_token, session_token_hash)
}

pub(crate) fn hash_session_token(session_token: &str) -> String {
    let digest = Sha256::digest(session_token.as_bytes());
    general_purpose::STANDARD_NO_PAD.encode(digest)
}

#[cfg(test)]
mod tests;
