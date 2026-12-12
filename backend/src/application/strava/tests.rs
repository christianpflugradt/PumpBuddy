use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use super::*;
use crate::strava::{
    ActivityError, Athlete, BoxFuture, NewActivity, NewUpload, StravaCipher, StravaClient,
    StravaClientError, StravaRuntime, TokenGrant, UploadProgress, UploadReceipt,
};

const KEY: &str = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const OTHER_KEY: &str = "H4+NjYyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIw=";
const USER: &str = "6f5f0c1e-2b8a-4a5e-9a0e-1c3d5e7f9a0b";
const NOW: i64 = 1_800_000_000;

#[derive(Default)]
struct FakeRepository {
    records: Mutex<HashMap<String, StravaConnectionRecord>>,
    states: Mutex<HashMap<String, (String, bool)>>,
}

impl FakeRepository {
    fn record(&self) -> Option<StravaConnectionRecord> {
        self.records.lock().expect("lock").get(USER).cloned()
    }

    fn expire_states(&self) {
        for (_, expired) in self.states.lock().expect("lock").values_mut() {
            *expired = true;
        }
    }

    fn stored_state_hashes(&self) -> Vec<String> {
        self.states.lock().expect("lock").keys().cloned().collect()
    }
}

impl StravaRepository for FakeRepository {
    fn fetch_strava_connection(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<Option<StravaConnectionRecord>, PersistenceError>> + Send
    {
        std::future::ready(Ok(self.records.lock().expect("lock").get(user_id).cloned()))
    }

    fn save_strava_connection(
        &self,
        record: &StravaConnectionRecord,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
        self.states.lock().expect("lock").clear();
        self.records
            .lock()
            .expect("lock")
            .insert(record.user_id.clone(), record.clone());
        std::future::ready(Ok(()))
    }

    fn delete_strava_connection(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
        self.records.lock().expect("lock").remove(user_id);
        std::future::ready(Ok(()))
    }

    fn store_strava_authorization_state(
        &self,
        user_id: &str,
        state_hash: &str,
        _valid_seconds: i32,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> + Send {
        self.states
            .lock()
            .expect("lock")
            .insert(state_hash.to_owned(), (user_id.to_owned(), false));
        std::future::ready(Ok(true))
    }

    fn consume_strava_authorization_state(
        &self,
        state_hash: &str,
    ) -> impl std::future::Future<Output = Result<Option<StravaConnectionRecord>, PersistenceError>> + Send
    {
        let consumed = self.states.lock().expect("lock").remove(state_hash);
        let record = consumed
            .filter(|(_, expired)| !expired)
            .and_then(|(user_id, _)| self.records.lock().expect("lock").get(&user_id).cloned());
        std::future::ready(Ok(record))
    }

    fn store_strava_tokens(
        &self,
        user_id: &str,
        update: &StravaTokenUpdate,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
        if let Some(record) = self.records.lock().expect("lock").get_mut(user_id) {
            record.access_token_enc = Some(update.access_token_enc.clone());
            record.refresh_token_enc = Some(update.refresh_token_enc.clone());
            record.access_token_expires_at_unix = Some(update.access_token_expires_at_unix);
            if let Some((id, name)) = &update.athlete {
                record.athlete_id = Some(*id);
                record.athlete_name = Some(name.clone());
            }
        }
        std::future::ready(Ok(()))
    }

    fn clear_strava_tokens(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
        if let Some(record) = self.records.lock().expect("lock").get_mut(user_id) {
            record.access_token_enc = None;
            record.refresh_token_enc = None;
            record.access_token_expires_at_unix = None;
            record.athlete_id = None;
            record.athlete_name = None;
        }
        std::future::ready(Ok(()))
    }
}

#[derive(Default)]
struct FakeClient {
    exchange: Mutex<Option<Result<TokenGrant, StravaClientError>>>,
    refresh: Mutex<Option<Result<TokenGrant, StravaClientError>>>,
    deauthorize_fails: Mutex<bool>,
    refresh_calls: Mutex<Vec<String>>,
    deauthorized: Mutex<Vec<String>>,
}

impl StravaClient for FakeClient {
    fn exchange_code<'a>(
        &'a self,
        _credentials: &'a crate::strava::ClientCredentials<'a>,
        _code: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        let result = self.exchange.lock().expect("lock").take();
        Box::pin(async move { result.unwrap_or(Err(StravaClientError::Unavailable)) })
    }

    fn refresh<'a>(
        &'a self,
        _credentials: &'a crate::strava::ClientCredentials<'a>,
        refresh_token: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        self.refresh_calls
            .lock()
            .expect("lock")
            .push(refresh_token.to_owned());
        let result = self.refresh.lock().expect("lock").take();
        Box::pin(async move { result.unwrap_or(Err(StravaClientError::Unavailable)) })
    }

    fn deauthorize<'a>(
        &'a self,
        access_token: &'a str,
    ) -> BoxFuture<'a, Result<(), StravaClientError>> {
        self.deauthorized
            .lock()
            .expect("lock")
            .push(access_token.to_owned());
        let fails = *self.deauthorize_fails.lock().expect("lock");
        Box::pin(async move {
            if fails {
                Err(StravaClientError::Unavailable)
            } else {
                Ok(())
            }
        })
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

fn runtime(client: &Arc<FakeClient>) -> StravaRuntime {
    StravaRuntime::enabled(
        StravaCipher::from_base64_key(KEY).expect("key"),
        client.clone(),
    )
}

fn grant(access: &str, refresh: &str, expires_at: i64) -> TokenGrant {
    TokenGrant {
        access_token: access.to_owned(),
        refresh_token: refresh.to_owned(),
        expires_at_unix: expires_at,
        athlete: Some(Athlete {
            id: 42,
            name: "Ada Lovelace".to_owned(),
        }),
    }
}

fn credentials(client_id: &str, secret: &str) -> StravaSettingsUpdate {
    StravaSettingsUpdate {
        client_id: Some(client_id.to_owned()),
        client_secret: Some(secret.to_owned()),
        ..StravaSettingsUpdate::default()
    }
}

async fn stored(repository: &FakeRepository, strava: &StravaRuntime) {
    update_settings(
        repository,
        strava,
        USER,
        credentials("12345", "synthetic-secret"),
    )
    .await
    .expect("credentials should store");
}

async fn authorize(
    repository: &FakeRepository,
    client: &Arc<FakeClient>,
    strava: &StravaRuntime,
    access_expires_at: i64,
) {
    stored(repository, strava).await;
    let url = start_authorization(repository, strava, USER, "https://pump.example")
        .await
        .expect("authorization should start");
    let state = state_from(&url);
    *client.exchange.lock().expect("lock") =
        Some(Ok(grant("access-1", "refresh-1", access_expires_at)));
    complete_authorization(repository, strava, &state, "code-1")
        .await
        .expect("authorization should complete");
}

fn state_from(url: &str) -> String {
    url.split(['?', '&'])
        .find_map(|pair| pair.strip_prefix("state="))
        .expect("url carries a state")
        .to_owned()
}

// @verifies REQ-1122
// @verifies REQ-1123
#[tokio::test]
async fn stores_credentials_encrypted_and_never_reads_the_secret_back() {
    let repository = FakeRepository::default();
    let strava = runtime(&Arc::new(FakeClient::default()));

    let settings = update_settings(
        &repository,
        &strava,
        USER,
        credentials("12345", "synthetic-secret"),
    )
    .await
    .expect("update");

    assert_eq!(settings.client_id.as_deref(), Some("12345"));
    assert!(settings.has_client_secret);
    assert!(!settings.connected);
    assert!(!format!("{settings:?}").contains("synthetic-secret"));
    let record = repository.record().expect("record");
    assert!(!String::from_utf8_lossy(&record.client_secret_enc).contains("synthetic-secret"));
}

// @verifies REQ-1122
#[tokio::test]
async fn a_first_save_needs_client_id_and_secret_and_rejects_blank_values() {
    let repository = FakeRepository::default();
    let strava = runtime(&Arc::new(FakeClient::default()));

    for update in [
        StravaSettingsUpdate {
            client_id: Some("12345".to_owned()),
            ..StravaSettingsUpdate::default()
        },
        credentials("  ", "secret"),
        credentials("12345", ""),
        credentials(&"1".repeat(65), "secret"),
    ] {
        assert!(matches!(
            update_settings(&repository, &strava, USER, update).await,
            Err(StravaError::Validation(_))
        ));
    }
    assert!(repository.record().is_none());
}

// @verifies REQ-1122
#[tokio::test]
async fn replaces_the_secret_and_keeps_it_when_omitted() {
    let repository = FakeRepository::default();
    let strava = runtime(&Arc::new(FakeClient::default()));
    stored(&repository, &strava).await;
    let first = repository.record().expect("record").client_secret_enc;

    update_settings(
        &repository,
        &strava,
        USER,
        StravaSettingsUpdate {
            auto_share: Some(true),
            ..StravaSettingsUpdate::default()
        },
    )
    .await
    .expect("toggle");
    assert_eq!(
        repository.record().expect("record").client_secret_enc,
        first
    );

    update_settings(
        &repository,
        &strava,
        USER,
        StravaSettingsUpdate {
            client_secret: Some("another-secret".to_owned()),
            ..StravaSettingsUpdate::default()
        },
    )
    .await
    .expect("replace");
    assert_ne!(
        repository.record().expect("record").client_secret_enc,
        first
    );
}

// @verifies REQ-1126
#[tokio::test]
async fn changing_client_credentials_discards_tokens_but_toggles_keep_them() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    let strava = runtime(&client);
    authorize(&repository, &client, &strava, NOW + 21_600).await;

    let toggled = update_settings(
        &repository,
        &strava,
        USER,
        StravaSettingsUpdate {
            include_gym_name: Some(false),
            auto_share: Some(true),
            ..StravaSettingsUpdate::default()
        },
    )
    .await
    .expect("toggle");
    assert!(toggled.connected && toggled.sharing.auto_share && !toggled.sharing.include_gym_name);

    let same_id = update_settings(
        &repository,
        &strava,
        USER,
        StravaSettingsUpdate {
            client_id: Some("12345".to_owned()),
            ..StravaSettingsUpdate::default()
        },
    )
    .await
    .expect("same id");
    assert!(same_id.connected);

    let new_id = update_settings(
        &repository,
        &strava,
        USER,
        StravaSettingsUpdate {
            client_id: Some("67890".to_owned()),
            ..StravaSettingsUpdate::default()
        },
    )
    .await
    .expect("new id");
    assert!(!new_id.connected);
    assert_eq!(new_id.athlete_name, None);
    assert_eq!(repository.record().expect("record").athlete_id, None);

    authorize(&repository, &client, &strava, NOW + 21_600).await;
    let new_secret = update_settings(
        &repository,
        &strava,
        USER,
        StravaSettingsUpdate {
            client_secret: Some("new-secret".to_owned()),
            ..StravaSettingsUpdate::default()
        },
    )
    .await
    .expect("new secret");
    assert!(!new_secret.connected);
}

// @verifies REQ-1125
#[tokio::test]
async fn every_operation_reports_a_disabled_feature_without_a_key() {
    let repository = FakeRepository::default();
    let strava = StravaRuntime::disabled();

    assert!(matches!(
        load_settings(&repository, &strava, USER).await,
        Err(StravaError::Disabled)
    ));
    assert!(matches!(
        update_settings(&repository, &strava, USER, credentials("1", "2")).await,
        Err(StravaError::Disabled)
    ));
    assert!(matches!(
        start_authorization(&repository, &strava, USER, "https://pump.example").await,
        Err(StravaError::Disabled)
    ));
    assert!(matches!(
        disconnect(&repository, &strava, USER, NOW).await,
        Err(StravaError::Disabled)
    ));
    assert_eq!(
        complete_authorization(&repository, &strava, "state", "code").await,
        Err(StravaCallbackFailure::Disabled)
    );
    assert_eq!(
        access_token_for(&repository, &strava, USER, NOW).await,
        Err(StravaTokenError::Disabled)
    );
}

// @verifies REQ-1124
#[tokio::test]
async fn the_state_is_random_hashed_at_rest_and_the_only_thing_the_callback_needs() {
    let repository = FakeRepository::default();
    let strava = runtime(&Arc::new(FakeClient::default()));
    stored(&repository, &strava).await;

    let first = start_authorization(&repository, &strava, USER, "https://pump.example")
        .await
        .expect("first");
    let second = start_authorization(&repository, &strava, USER, "https://pump.example")
        .await
        .expect("second");

    assert!(first.contains("redirect_uri=https%3A%2F%2Fpump.example%2Fauth%2Fstrava%2Fcallback"));
    assert_ne!(state_from(&first), state_from(&second));
    for hash in repository.stored_state_hashes() {
        assert_ne!(hash, state_from(&first));
        assert_ne!(hash, state_from(&second));
    }
}

// @verifies REQ-1124
#[tokio::test]
async fn authorization_cannot_start_without_stored_credentials() {
    let repository = FakeRepository::default();
    let strava = runtime(&Arc::new(FakeClient::default()));

    assert!(matches!(
        start_authorization(&repository, &strava, USER, "https://pump.example").await,
        Err(StravaError::Validation(_))
    ));
}

// @verifies REQ-1124
// @verifies REQ-1126
#[tokio::test]
async fn the_callback_connects_once_and_rejects_reuse_unknown_and_expired_states() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    let strava = runtime(&client);
    stored(&repository, &strava).await;
    let url = start_authorization(&repository, &strava, USER, "https://pump.example")
        .await
        .expect("start");
    let state = state_from(&url);
    *client.exchange.lock().expect("lock") = Some(Ok(grant("access-1", "refresh-1", NOW + 21_600)));

    complete_authorization(&repository, &strava, &state, "code-1")
        .await
        .expect("first use connects");
    let settings = load_settings(&repository, &strava, USER)
        .await
        .expect("settings");
    assert!(settings.connected);
    assert_eq!(settings.athlete_name.as_deref(), Some("Ada Lovelace"));

    assert_eq!(
        complete_authorization(&repository, &strava, &state, "code-1").await,
        Err(StravaCallbackFailure::InvalidState)
    );
    assert_eq!(
        complete_authorization(&repository, &strava, "unknown", "code-1").await,
        Err(StravaCallbackFailure::InvalidState)
    );

    let expiring = state_from(
        &start_authorization(&repository, &strava, USER, "https://pump.example")
            .await
            .expect("start"),
    );
    repository.expire_states();
    assert_eq!(
        complete_authorization(&repository, &strava, &expiring, "code-1").await,
        Err(StravaCallbackFailure::InvalidState)
    );
}

// @verifies REQ-1126
#[tokio::test]
async fn a_failed_exchange_leaves_the_connection_unconnected() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    let strava = runtime(&client);
    stored(&repository, &strava).await;
    let state = state_from(
        &start_authorization(&repository, &strava, USER, "https://pump.example")
            .await
            .expect("start"),
    );
    *client.exchange.lock().expect("lock") = Some(Err(StravaClientError::Rejected));

    assert_eq!(
        complete_authorization(&repository, &strava, &state, "bad").await,
        Err(StravaCallbackFailure::Rejected)
    );
    assert!(
        !load_settings(&repository, &strava, USER)
            .await
            .expect("settings")
            .connected
    );
}

// @verifies REQ-1127
#[tokio::test]
async fn a_fresh_token_is_returned_without_calling_strava() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    let strava = runtime(&client);
    authorize(&repository, &client, &strava, NOW + 21_600).await;

    assert_eq!(
        access_token_for(&repository, &strava, USER, NOW).await,
        Ok("access-1".to_owned())
    );
    assert!(client.refresh_calls.lock().expect("lock").is_empty());
}

// @verifies REQ-1127
#[tokio::test]
async fn an_expiring_token_is_refreshed_and_the_rotated_refresh_token_is_stored() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    let strava = runtime(&client);
    authorize(&repository, &client, &strava, NOW + 60).await;
    *client.refresh.lock().expect("lock") = Some(Ok(TokenGrant {
        athlete: None,
        ..grant("access-2", "refresh-2", NOW + 21_600)
    }));

    assert_eq!(
        access_token_for(&repository, &strava, USER, NOW).await,
        Ok("access-2".to_owned())
    );
    assert_eq!(
        client.refresh_calls.lock().expect("lock").as_slice(),
        ["refresh-1"]
    );
    assert_eq!(
        access_token_for(&repository, &strava, USER, NOW).await,
        Ok("access-2".to_owned())
    );
    let settings = load_settings(&repository, &strava, USER)
        .await
        .expect("settings");
    assert_eq!(settings.athlete_name.as_deref(), Some("Ada Lovelace"));

    *client.refresh.lock().expect("lock") = Some(Ok(grant("access-3", "refresh-3", NOW + 60)));
    let _ = access_token_for(&repository, &strava, USER, NOW + 30_000).await;
    assert_eq!(
        client
            .refresh_calls
            .lock()
            .expect("lock")
            .last()
            .map(String::as_str),
        Some("refresh-2")
    );
}

// @verifies REQ-1127
#[tokio::test]
async fn a_rejected_refresh_requires_reconnection_and_an_outage_keeps_the_tokens() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    let strava = runtime(&client);
    authorize(&repository, &client, &strava, NOW + 60).await;

    *client.refresh.lock().expect("lock") = Some(Err(StravaClientError::Unavailable));
    assert_eq!(
        access_token_for(&repository, &strava, USER, NOW).await,
        Err(StravaTokenError::Unavailable)
    );
    assert!(
        load_settings(&repository, &strava, USER)
            .await
            .expect("settings")
            .connected
    );

    *client.refresh.lock().expect("lock") = Some(Err(StravaClientError::Rejected));
    assert_eq!(
        access_token_for(&repository, &strava, USER, NOW).await,
        Err(StravaTokenError::ReconnectRequired)
    );
    let settings = load_settings(&repository, &strava, USER)
        .await
        .expect("settings");
    assert!(!settings.connected);
    assert_eq!(settings.client_id.as_deref(), Some("12345"));
    assert_eq!(
        access_token_for(&repository, &strava, USER, NOW).await,
        Err(StravaTokenError::NotConnected)
    );
}

// @verifies REQ-1125
#[tokio::test]
async fn values_that_cannot_be_decrypted_count_as_not_connected() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    authorize(&repository, &client, &runtime(&client), NOW + 21_600).await;
    let other_key = StravaRuntime::enabled(
        StravaCipher::from_base64_key(OTHER_KEY).expect("key"),
        client.clone(),
    );

    let settings = load_settings(&repository, &other_key, USER)
        .await
        .expect("settings");

    assert!(!settings.connected);
    assert!(!settings.has_client_secret);
    assert_eq!(settings.athlete_name, None);
    assert_eq!(
        access_token_for(&repository, &other_key, USER, NOW).await,
        Err(StravaTokenError::NotConnected)
    );
}

// @verifies REQ-1126
#[tokio::test]
async fn disconnecting_deletes_the_row_and_asks_strava_on_a_best_effort_basis() {
    let repository = FakeRepository::default();
    let client = Arc::new(FakeClient::default());
    let strava = runtime(&client);
    authorize(&repository, &client, &strava, NOW + 21_600).await;

    disconnect(&repository, &strava, USER, NOW)
        .await
        .expect("disconnect");
    assert!(repository.record().is_none());
    assert_eq!(
        client.deauthorized.lock().expect("lock").as_slice(),
        ["access-1"]
    );

    authorize(&repository, &client, &strava, NOW + 21_600).await;
    *client.deauthorize_fails.lock().expect("lock") = true;
    disconnect(&repository, &strava, USER, NOW)
        .await
        .expect("disconnect");
    assert!(repository.record().is_none());
}
