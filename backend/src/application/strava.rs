use base64::{Engine as _, engine::general_purpose};
use rand::{RngCore, rngs::OsRng};

use crate::application::auth::hash_session_token;
use crate::persistence::{
    PersistenceError, StravaConnectionRecord, StravaRepository, StravaTokenUpdate,
};
use crate::strava::{ClientCredentials, StravaClientError, StravaRuntime, authorize_url};

const STATE_BYTES: usize = 32;
const AUTHORIZATION_STATE_VALID_SECONDS: i32 = 10 * 60;
const REFRESH_MARGIN_SECONDS: i64 = 5 * 60;
const MAX_CLIENT_ID_LENGTH: usize = 64;
const MAX_CLIENT_SECRET_LENGTH: usize = 128;

const CLIENT_SECRET_COLUMN: &str = "client_secret_enc";
const ACCESS_TOKEN_COLUMN: &str = "access_token_enc";
const REFRESH_TOKEN_COLUMN: &str = "refresh_token_enc";

#[derive(Debug)]
pub enum StravaError {
    Disabled,
    Validation(String),
    Internal,
    Persistence(PersistenceError),
}

impl From<PersistenceError> for StravaError {
    fn from(error: PersistenceError) -> Self {
        Self::Persistence(error)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StravaSettings {
    pub client_id: Option<String>,
    pub has_client_secret: bool,
    pub connected: bool,
    pub athlete_name: Option<String>,
    pub sharing: StravaSharing,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StravaSharing {
    pub auto_share: bool,
    pub include_gym_name: bool,
    pub share_exercises: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct StravaSettingsUpdate {
    pub client_id: Option<String>,
    pub client_secret: Option<String>,
    pub auto_share: Option<bool>,
    pub include_gym_name: Option<bool>,
    pub share_exercises: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StravaTokenError {
    Disabled,
    NotConnected,
    /// Strava rejected the refresh; the stored tokens are gone and the user must reconnect.
    ReconnectRequired,
    Unavailable,
    Internal,
}

#[derive(Debug, PartialEq, Eq)]
pub enum StravaCallbackFailure {
    Disabled,
    InvalidState,
    Rejected,
    Unavailable,
    Internal,
}

fn require_cipher(strava: &StravaRuntime) -> Result<&crate::strava::StravaCipher, StravaError> {
    strava.cipher().ok_or(StravaError::Disabled)
}

fn decrypt(
    cipher: &crate::strava::StravaCipher,
    user_id: &str,
    column: &str,
    stored: Option<&[u8]>,
) -> Option<String> {
    cipher.decrypt(user_id, column, stored?).ok()
}

fn view_of(
    cipher: &crate::strava::StravaCipher,
    record: Option<&StravaConnectionRecord>,
) -> StravaSettings {
    let Some(record) = record else {
        return StravaSettings {
            client_id: None,
            has_client_secret: false,
            connected: false,
            athlete_name: None,
            sharing: StravaSharing {
                auto_share: false,
                include_gym_name: true,
                share_exercises: false,
            },
        };
    };
    let user_id = record.user_id.as_str();
    let has_client_secret = decrypt(
        cipher,
        user_id,
        CLIENT_SECRET_COLUMN,
        Some(&record.client_secret_enc),
    )
    .is_some();
    let connected = decrypt(
        cipher,
        user_id,
        REFRESH_TOKEN_COLUMN,
        record.refresh_token_enc.as_deref(),
    )
    .is_some();
    StravaSettings {
        client_id: Some(record.client_id.clone()),
        has_client_secret,
        connected,
        athlete_name: connected.then(|| record.athlete_name.clone()).flatten(),
        sharing: StravaSharing {
            auto_share: record.auto_share,
            include_gym_name: record.include_gym_name,
            share_exercises: record.share_exercises,
        },
    }
}

pub async fn load_settings(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
) -> Result<StravaSettings, StravaError> {
    let cipher = require_cipher(strava)?;
    let record = repository.fetch_strava_connection(user_id).await?;
    Ok(view_of(cipher, record.as_ref()))
}

fn validated(
    value: Option<String>,
    field: &str,
    max_length: usize,
) -> Result<Option<String>, StravaError> {
    let Some(value) = value else {
        return Ok(None);
    };
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.chars().count() > max_length {
        return Err(StravaError::Validation(format!(
            "{field} must not be blank and at most {max_length} characters"
        )));
    }
    Ok(Some(trimmed.to_owned()))
}

pub async fn update_settings(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    update: StravaSettingsUpdate,
) -> Result<StravaSettings, StravaError> {
    let cipher = require_cipher(strava)?;
    let client_id = validated(update.client_id, "client_id", MAX_CLIENT_ID_LENGTH)?;
    let client_secret = validated(
        update.client_secret,
        "client_secret",
        MAX_CLIENT_SECRET_LENGTH,
    )?;

    let encrypted_secret = client_secret
        .map(|secret| {
            cipher
                .encrypt(user_id, CLIENT_SECRET_COLUMN, &secret)
                .map_err(|_| StravaError::Internal)
        })
        .transpose()?;

    let record = match repository.fetch_strava_connection(user_id).await? {
        None => {
            let (Some(client_id), Some(client_secret_enc)) = (client_id, encrypted_secret) else {
                return Err(StravaError::Validation(
                    "client_id and client_secret are required".to_owned(),
                ));
            };
            StravaConnectionRecord {
                user_id: user_id.to_owned(),
                client_id,
                client_secret_enc,
                access_token_enc: None,
                refresh_token_enc: None,
                access_token_expires_at_unix: None,
                athlete_id: None,
                athlete_name: None,
                auto_share: update.auto_share.unwrap_or(false),
                include_gym_name: update.include_gym_name.unwrap_or(true),
                share_exercises: update.share_exercises.unwrap_or(false),
            }
        }
        Some(mut record) => {
            let credentials_changed = encrypted_secret.is_some()
                || client_id
                    .as_deref()
                    .is_some_and(|candidate| candidate != record.client_id);
            if let Some(client_id) = client_id {
                record.client_id = client_id;
            }
            if let Some(secret_enc) = encrypted_secret {
                record.client_secret_enc = secret_enc;
            }
            if credentials_changed {
                record.access_token_enc = None;
                record.refresh_token_enc = None;
                record.access_token_expires_at_unix = None;
                record.athlete_id = None;
                record.athlete_name = None;
            }
            record.auto_share = update.auto_share.unwrap_or(record.auto_share);
            record.include_gym_name = update.include_gym_name.unwrap_or(record.include_gym_name);
            record.share_exercises = update.share_exercises.unwrap_or(record.share_exercises);
            record
        }
    };

    repository.save_strava_connection(&record).await?;
    Ok(view_of(cipher, Some(&record)))
}

pub async fn disconnect(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    now_unix: i64,
) -> Result<(), StravaError> {
    require_cipher(strava)?;
    if let (Some(client), Ok(access_token)) = (
        strava.client(),
        access_token_for(repository, strava, user_id, now_unix).await,
    ) {
        // Best effort: the connection is removed locally even when Strava cannot be reached.
        let _ = client.deauthorize(&access_token).await;
    }
    repository.delete_strava_connection(user_id).await?;
    Ok(())
}

pub async fn start_authorization(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    origin: &str,
) -> Result<String, StravaError> {
    require_cipher(strava)?;
    let Some(record) = repository.fetch_strava_connection(user_id).await? else {
        return Err(StravaError::Validation(
            "Store the client ID and client secret first".to_owned(),
        ));
    };

    let mut raw_state = [0u8; STATE_BYTES];
    OsRng.fill_bytes(&mut raw_state);
    let state = general_purpose::URL_SAFE_NO_PAD.encode(raw_state);
    repository
        .store_strava_authorization_state(
            user_id,
            &hash_session_token(&state),
            AUTHORIZATION_STATE_VALID_SECONDS,
        )
        .await?;

    authorize_url(
        &record.client_id,
        &format!("{origin}/auth/strava/callback"),
        &state,
    )
    .ok_or(StravaError::Internal)
}

pub async fn complete_authorization(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    state: &str,
    code: &str,
) -> Result<(), StravaCallbackFailure> {
    let (Some(cipher), Some(client)) = (strava.cipher(), strava.client()) else {
        return Err(StravaCallbackFailure::Disabled);
    };
    let record = repository
        .consume_strava_authorization_state(&hash_session_token(state))
        .await
        .map_err(|_| StravaCallbackFailure::Internal)?
        .ok_or(StravaCallbackFailure::InvalidState)?;
    let user_id = record.user_id.as_str();
    let client_secret = decrypt(
        cipher,
        user_id,
        CLIENT_SECRET_COLUMN,
        Some(&record.client_secret_enc),
    )
    .ok_or(StravaCallbackFailure::Rejected)?;

    let grant = client
        .exchange_code(
            &ClientCredentials {
                client_id: &record.client_id,
                client_secret: &client_secret,
            },
            code,
        )
        .await
        .map_err(|error| match error {
            StravaClientError::Rejected => StravaCallbackFailure::Rejected,
            StravaClientError::Unavailable => StravaCallbackFailure::Unavailable,
        })?;

    let update =
        encrypted_update(cipher, user_id, &grant).ok_or(StravaCallbackFailure::Internal)?;
    repository
        .store_strava_tokens(user_id, &update)
        .await
        .map_err(|_| StravaCallbackFailure::Internal)
}

fn encrypted_update(
    cipher: &crate::strava::StravaCipher,
    user_id: &str,
    grant: &crate::strava::TokenGrant,
) -> Option<StravaTokenUpdate> {
    Some(StravaTokenUpdate {
        access_token_enc: cipher
            .encrypt(user_id, ACCESS_TOKEN_COLUMN, &grant.access_token)
            .ok()?,
        refresh_token_enc: cipher
            .encrypt(user_id, REFRESH_TOKEN_COLUMN, &grant.refresh_token)
            .ok()?,
        access_token_expires_at_unix: grant.expires_at_unix,
        athlete: grant
            .athlete
            .as_ref()
            .map(|athlete| (athlete.id, athlete.name.clone())),
    })
}

/// Returns a usable access token, refreshing it first when it is expired or about to expire.
/// A rotated refresh token is stored; a rejected refresh removes the tokens.
pub async fn access_token_for(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    now_unix: i64,
) -> Result<String, StravaTokenError> {
    obtain_access_token(repository, strava, user_id, now_unix, false).await
}

/// Like [`access_token_for`], but refreshes even when the stored token looks valid, for a
/// token Strava just refused.
pub async fn refreshed_access_token_for(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    now_unix: i64,
) -> Result<String, StravaTokenError> {
    obtain_access_token(repository, strava, user_id, now_unix, true).await
}

async fn obtain_access_token(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    now_unix: i64,
    force_refresh: bool,
) -> Result<String, StravaTokenError> {
    let (Some(cipher), Some(client)) = (strava.cipher(), strava.client()) else {
        return Err(StravaTokenError::Disabled);
    };
    let record = repository
        .fetch_strava_connection(user_id)
        .await
        .map_err(|_| StravaTokenError::Internal)?
        .ok_or(StravaTokenError::NotConnected)?;

    let refresh_token = decrypt(
        cipher,
        user_id,
        REFRESH_TOKEN_COLUMN,
        record.refresh_token_enc.as_deref(),
    )
    .ok_or(StravaTokenError::NotConnected)?;

    let access_token = decrypt(
        cipher,
        user_id,
        ACCESS_TOKEN_COLUMN,
        record.access_token_enc.as_deref(),
    );
    if let (false, Some(access_token), Some(expires_at)) = (
        force_refresh,
        access_token,
        record.access_token_expires_at_unix,
    ) && expires_at - now_unix > REFRESH_MARGIN_SECONDS
    {
        return Ok(access_token);
    }

    let client_secret = decrypt(
        cipher,
        user_id,
        CLIENT_SECRET_COLUMN,
        Some(&record.client_secret_enc),
    )
    .ok_or(StravaTokenError::NotConnected)?;

    match client
        .refresh(
            &ClientCredentials {
                client_id: &record.client_id,
                client_secret: &client_secret,
            },
            &refresh_token,
        )
        .await
    {
        Ok(grant) => {
            let update =
                encrypted_update(cipher, user_id, &grant).ok_or(StravaTokenError::Internal)?;
            repository
                .store_strava_tokens(user_id, &update)
                .await
                .map_err(|_| StravaTokenError::Internal)?;
            Ok(grant.access_token)
        }
        Err(StravaClientError::Rejected) => {
            repository
                .clear_strava_tokens(user_id)
                .await
                .map_err(|_| StravaTokenError::Internal)?;
            Err(StravaTokenError::ReconnectRequired)
        }
        Err(StravaClientError::Unavailable) => Err(StravaTokenError::Unavailable),
    }
}

#[cfg(test)]
mod tests;
