use super::{AuthError, hash_session_token, login_with_credentials};
use crate::test_support::{
    connect_with_retry, reset_test_database, resolve_test_database_url, test_db_lock,
};
use argon2::{Argon2, PasswordHasher};
use sqlx::{PgPool, Row};

fn test_password() -> String {
    format!("pw-{}", uuid::Uuid::new_v4().simple())
}

fn test_session_token() -> String {
    format!("session-{}", uuid::Uuid::new_v4().simple())
}

async fn require_pool() -> PgPool {
    let database_url = resolve_test_database_url().await;
    let pool = connect_with_retry(&database_url).await;

    reset_test_database(&pool).await;
    reset_auth_state(&pool).await;
    initialize_seed_data(&pool).await;
    pool
}

async fn reset_auth_state(pool: &PgPool) {
    sqlx::raw_sql("TRUNCATE TABLE sessions, user_secrets, users RESTART IDENTITY CASCADE")
        .execute(pool)
        .await
        .expect("auth tables should truncate cleanly");
}

async fn initialize_seed_data(pool: &PgPool) {
    sqlx::raw_sql(include_str!("../../../../runtime/database/10-seed-dev.sql"))
        .execute(pool)
        .await
        .expect("10-seed-dev.sql should apply cleanly");
}

async fn seed_user_secret(pool: &PgPool, login: &str, password: &str) -> (String, String) {
    let user_id: String = sqlx::query(
        "INSERT INTO users (display_name, login_name)
         VALUES ($1, $2)
         RETURNING id::text AS id",
    )
    .bind("Primary User")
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

    let secret_id: String = sqlx::query(
        "INSERT INTO user_secrets (user_id, secret_hash, label)
         VALUES ($1::uuid, $2, $3)
         RETURNING id::text AS id",
    )
    .bind(&user_id)
    .bind(secret_hash)
    .bind("primary")
    .fetch_one(pool)
    .await
    .expect("secret should insert")
    .get("id");

    (user_id, secret_id)
}

async fn insert_session(
    pool: &PgPool,
    user_id: &str,
    session_token_hash: &str,
    created_offset_seconds: i64,
    idle_offset_seconds: i64,
    absolute_offset_seconds: i64,
    revoked: bool,
) {
    sqlx::query(
        "INSERT INTO sessions (
            user_id,
            session_token_hash,
            created_at,
            last_seen_at,
            idle_expires_at,
            absolute_expires_at,
            revoked_at
         )
         VALUES (
            $1::uuid,
            $2,
            NOW() + make_interval(secs => $3),
            NOW() + make_interval(secs => $3),
            NOW() + make_interval(secs => $4),
            NOW() + make_interval(secs => $5),
            CASE WHEN $6 THEN NOW() ELSE NULL END
         )",
    )
    .bind(user_id)
    .bind(session_token_hash)
    .bind(created_offset_seconds)
    .bind(idle_offset_seconds)
    .bind(absolute_offset_seconds)
    .bind(revoked)
    .execute(pool)
    .await
    .expect("session should insert");
}

// @verifies REQ-0301, REQ-0310
#[tokio::test]
async fn login_with_credentials_creates_session_and_updates_secret_usage() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();
    let (user_id, secret_id) = seed_user_secret(&pool, "primary", &password).await;

    let repository = crate::persistence::new_repository(pool.clone());
    let session = login_with_credentials(&repository, "primary", &password, Some("PumpBuddy Test"))
        .await
        .expect("login should succeed");

    let session_hash = hash_session_token(&session.session_token);
    let count: i64 = sqlx::query(
        "SELECT COUNT(*)::bigint AS count
         FROM sessions
         WHERE user_id = $1::uuid AND session_token_hash = $2",
    )
    .bind(&user_id)
    .bind(&session_hash)
    .fetch_one(&pool)
    .await
    .expect("session query should succeed")
    .get("count");
    assert_eq!(count, 1);

    let last_used_at: Option<String> = sqlx::query(
        "SELECT last_used_at::text AS last_used_at
         FROM user_secrets
         WHERE id = $1::uuid",
    )
    .bind(&secret_id)
    .fetch_one(&pool)
    .await
    .expect("secret query should succeed")
    .get("last_used_at");

    assert!(last_used_at.is_some());
}

// @verifies REQ-0302
#[tokio::test]
async fn login_with_credentials_rejects_invalid_password() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();
    let wrong_password = format!("wrong-{password}");
    let (_, secret_id) = seed_user_secret(&pool, "primary", &password).await;

    let repository = crate::persistence::new_repository(pool.clone());
    let error = login_with_credentials(&repository, "primary", &wrong_password, None)
        .await
        .expect_err("invalid credentials should fail");

    match error {
        AuthError::InvalidCredentials => {}
        other => panic!("unexpected error: {other:?}"),
    }

    let session_count: i64 = sqlx::query("SELECT COUNT(*)::bigint AS count FROM sessions")
        .fetch_one(&pool)
        .await
        .expect("session count should succeed")
        .get("count");
    assert_eq!(session_count, 0);

    let last_used_at: Option<String> = sqlx::query(
        "SELECT last_used_at::text AS last_used_at
         FROM user_secrets
         WHERE id = $1::uuid",
    )
    .bind(&secret_id)
    .fetch_one(&pool)
    .await
    .expect("secret query should succeed")
    .get("last_used_at");
    assert!(last_used_at.is_none());
}

// @verifies REQ-0303
#[tokio::test]
async fn login_with_credentials_rejects_empty_login_even_when_bootstrap_user_exists() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();
    let empty_login = "";

    let argon2 = Argon2::default();
    let secret_hash = argon2
        .hash_password(password.as_bytes())
        .expect("hash should succeed")
        .to_string();

    let secret_id: String = sqlx::query(
        "INSERT INTO user_secrets (user_id, secret_hash, label)
         VALUES ($1::uuid, $2, $3)
         RETURNING id::text AS id",
    )
    .bind("00000000-0000-0000-0000-000000000001")
    .bind(secret_hash)
    .bind("default")
    .fetch_one(&pool)
    .await
    .expect("secret should insert")
    .get("id");

    let repository = crate::persistence::new_repository(pool.clone());
    let error = login_with_credentials(&repository, empty_login, &password, Some("PumpBuddy Test"))
        .await
        .expect_err("blank login should fail");

    match error {
        AuthError::InvalidCredentials => {}
        other => panic!("unexpected error: {other:?}"),
    }

    let count: i64 = sqlx::query("SELECT COUNT(*)::bigint AS count FROM sessions")
        .fetch_one(&pool)
        .await
        .expect("session query should succeed")
        .get("count");
    assert_eq!(count, 0);

    let last_used_at: Option<String> = sqlx::query(
        "SELECT last_used_at::text AS last_used_at
         FROM user_secrets
         WHERE id = $1::uuid",
    )
    .bind(&secret_id)
    .fetch_one(&pool)
    .await
    .expect("secret query should succeed")
    .get("last_used_at");
    assert!(last_used_at.is_none());
}

// @verifies REQ-0304
#[tokio::test]
async fn login_with_credentials_rejects_unknown_login_even_when_default_user_secret_exists() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();

    let argon2 = Argon2::default();
    let secret_hash = argon2
        .hash_password(password.as_bytes())
        .expect("hash should succeed")
        .to_string();

    sqlx::query(
        "INSERT INTO user_secrets (user_id, secret_hash, label)
         VALUES ($1::uuid, $2, $3)",
    )
    .bind("00000000-0000-0000-0000-000000000001")
    .bind(secret_hash)
    .bind("default")
    .execute(&pool)
    .await
    .expect("secret should insert");

    let repository = crate::persistence::new_repository(pool.clone());
    let error = login_with_credentials(&repository, "does-not-exist", &password, None)
        .await
        .expect_err("unknown login should fail");

    match error {
        AuthError::InvalidCredentials => {}
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0317
#[tokio::test]
async fn resolve_session_accepts_valid_session_and_updates_idle_expiry() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();
    let (user_id, _) = seed_user_secret(&pool, "primary", &password).await;

    let session_token = test_session_token();
    let session_hash = hash_session_token(&session_token);
    insert_session(
        &pool,
        &user_id,
        &session_hash,
        -60 * 60 * 24,
        60 * 60,
        60 * 60 * 24 * 30,
        false,
    )
    .await;

    let before_row = sqlx::query(
        "SELECT created_at::text AS created_at,
                last_seen_at::text AS last_seen_at,
                idle_expires_at::text AS idle_expires_at
         FROM sessions
         WHERE session_token_hash = $1",
    )
    .bind(&session_hash)
    .fetch_one(&pool)
    .await
    .expect("session should fetch");
    let before_created_at: String = before_row.get("created_at");
    let before_last_seen: String = before_row.get("last_seen_at");
    let before_idle_expires_at: String = before_row.get("idle_expires_at");

    let repository = crate::persistence::new_repository(pool.clone());
    let session = super::resolve_session(&repository, &session_token)
        .await
        .expect("session check should succeed")
        .expect("session should be valid");

    assert_eq!(session.user_id, user_id);
    assert_eq!(session.display_name, "Primary User");
    assert_eq!(session.login.as_deref(), Some("primary"));
    assert!(session.registration_date.is_some());

    let after_row = sqlx::query(
        "SELECT created_at::text AS created_at,
                last_seen_at::text AS last_seen_at,
                idle_expires_at::text AS idle_expires_at
         FROM sessions
         WHERE session_token_hash = $1",
    )
    .bind(&session_hash)
    .fetch_one(&pool)
    .await
    .expect("session should fetch after update");
    let after_created_at: String = after_row.get("created_at");
    let after_last_seen: String = after_row.get("last_seen_at");
    let after_idle_expires_at: String = after_row.get("idle_expires_at");

    assert_eq!(before_created_at, after_created_at);
    assert_ne!(before_last_seen, after_last_seen);
    assert_ne!(before_idle_expires_at, after_idle_expires_at);
}

// @verifies REQ-0319
#[tokio::test]
async fn resolve_session_rejects_revoked_session() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();
    let (user_id, _) = seed_user_secret(&pool, "primary", &password).await;

    let session_token = test_session_token();
    let session_hash = hash_session_token(&session_token);
    insert_session(
        &pool,
        &user_id,
        &session_hash,
        -60 * 60 * 24,
        60 * 60,
        60 * 60 * 24,
        true,
    )
    .await;

    let repository = crate::persistence::new_repository(pool.clone());
    let session = super::resolve_session(&repository, &session_token)
        .await
        .expect("session check should succeed");

    assert!(session.is_none());
}

// @verifies REQ-0320
#[tokio::test]
async fn resolve_session_rejects_idle_expired_session() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();
    let (user_id, _) = seed_user_secret(&pool, "primary", &password).await;

    let session_token = test_session_token();
    let session_hash = hash_session_token(&session_token);
    insert_session(
        &pool,
        &user_id,
        &session_hash,
        -60 * 60 * 24,
        -60,
        60 * 60 * 24,
        false,
    )
    .await;

    let repository = crate::persistence::new_repository(pool.clone());
    let session = super::resolve_session(&repository, &session_token)
        .await
        .expect("session check should succeed");

    assert!(session.is_none());
}

// @verifies REQ-0321
#[tokio::test]
async fn resolve_session_rejects_absolute_expired_session() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;
    let password = test_password();
    let (user_id, _) = seed_user_secret(&pool, "primary", &password).await;

    let session_token = test_session_token();
    let session_hash = hash_session_token(&session_token);
    insert_session(
        &pool,
        &user_id,
        &session_hash,
        -60 * 60 * 24,
        60 * 60,
        -60,
        false,
    )
    .await;

    let repository = crate::persistence::new_repository(pool.clone());
    let session = super::resolve_session(&repository, &session_token)
        .await
        .expect("session check should succeed");

    assert!(session.is_none());
}

mod without_database {
    use crate::application::auth::{
        AuthError, FavoriteGymUpdate, generate_session_token_pair, hash_password,
        hash_session_token, hash_telemetry_key, login_with_credentials, logout_session,
        resolve_session, sanitize_telemetry, update_password, update_session_display_name,
        verify_password,
    };
    use crate::persistence::{
        ActiveUserSecret, AuthRepository, AuthenticatedSession, LoginAttemptState,
        PersistenceError, SideMenuMiddleClickCounts, SideMenuMiddleScreen,
    };
    use base64::{Engine as _, engine::general_purpose};
    use sha2::{Digest, Sha256};
    use std::sync::Mutex;

    #[derive(Default)]
    struct FakeAuthRepository {
        calls: Mutex<Vec<String>>,
        rotated_hash: Mutex<Option<String>>,
        secret: Option<ActiveUserSecret>,
        attempt_state: Option<LoginAttemptState>,
        favorite_gym_exists: bool,
    }

    impl FakeAuthRepository {
        fn record(&self, entry: String) {
            self.calls.lock().expect("calls lock").push(entry);
        }

        fn calls(&self) -> Vec<String> {
            self.calls.lock().expect("calls lock").clone()
        }

        fn called(&self, prefix: &str) -> bool {
            self.calls().iter().any(|call| call.starts_with(prefix))
        }

        fn with_secret(password: &str) -> Self {
            Self {
                secret: Some(secret_for(password)),
                ..Self::default()
            }
        }

        fn blocked(mut self) -> Self {
            self.attempt_state = Some(LoginAttemptState {
                failure_count: 5,
                blocked_until: Some("2999-01-01 00:00:00+00".to_owned()),
            });
            self
        }
    }

    fn secret_for(password: &str) -> ActiveUserSecret {
        ActiveUserSecret {
            id: "secret-id".to_owned(),
            user_id: "user-id".to_owned(),
            secret_hash: hash_password(password).expect("hash should succeed"),
        }
    }

    impl AuthRepository for FakeAuthRepository {
        fn fetch_active_user_secret(
            &self,
            login: &str,
        ) -> impl std::future::Future<Output = Result<Option<ActiveUserSecret>, PersistenceError>> + Send
        {
            self.record(format!("fetch_secret:{login}"));
            std::future::ready(Ok(self.secret.clone()))
        }

        fn create_login_session(
            &self,
            _secret_id: &str,
            _user_id: &str,
            _session_token_hash: &str,
            _user_agent: Option<&str>,
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
            self.record("create_session".to_owned());
            std::future::ready(Ok(()))
        }

        fn fetch_login_attempt_state(
            &self,
            attempt_key: &str,
            _window_seconds: i32,
        ) -> impl std::future::Future<Output = Result<Option<LoginAttemptState>, PersistenceError>> + Send
        {
            self.record(format!("fetch_state:{attempt_key}"));
            std::future::ready(Ok(self.attempt_state.clone()))
        }

        fn record_failed_login_attempt(
            &self,
            attempt_key: &str,
            window_seconds: i32,
            lockout_threshold: i32,
            lockout_seconds: i32,
        ) -> impl std::future::Future<Output = Result<LoginAttemptState, PersistenceError>> + Send
        {
            self.record(format!(
                "record_failure:{attempt_key}:{window_seconds}:{lockout_threshold}:{lockout_seconds}"
            ));
            std::future::ready(Ok(LoginAttemptState {
                failure_count: 1,
                blocked_until: None,
            }))
        }

        fn clear_login_attempt_state(
            &self,
            attempt_key: &str,
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
            self.record(format!("clear:{attempt_key}"));
            std::future::ready(Ok(()))
        }

        fn fetch_active_user_secret_for_user(
            &self,
            user_id: &str,
        ) -> impl std::future::Future<Output = Result<Option<ActiveUserSecret>, PersistenceError>> + Send
        {
            self.record(format!("fetch_user_secret:{user_id}"));
            std::future::ready(Ok(self.secret.clone()))
        }

        fn rotate_user_secret(
            &self,
            _user_id: &str,
            _active_secret_id: &str,
            replacement_secret_hash: &str,
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
            self.record("rotate".to_owned());
            *self.rotated_hash.lock().expect("rotated lock") =
                Some(replacement_secret_hash.to_owned());
            std::future::ready(Ok(()))
        }

        fn touch_session(
            &self,
            session_token_hash: &str,
        ) -> impl std::future::Future<
            Output = Result<Option<AuthenticatedSession>, PersistenceError>,
        > + Send {
            self.record(format!("touch:{session_token_hash}"));
            std::future::ready(Ok(None))
        }

        fn revoke_session(
            &self,
            session_token_hash: &str,
            revoke_reason: &str,
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
            self.record(format!("revoke:{session_token_hash}:{revoke_reason}"));
            std::future::ready(Ok(()))
        }

        fn update_session_display_name(
            &self,
            user_id: &str,
            display_name: &str,
        ) -> impl std::future::Future<
            Output = Result<Option<AuthenticatedSession>, PersistenceError>,
        > + Send {
            self.record(format!("display_name:{display_name}"));
            std::future::ready(Ok(Some(AuthenticatedSession {
                user_id: user_id.to_owned(),
                display_name: display_name.to_owned(),
                login: None,
                registration_date: None,
                favorite_gym_id: None,
                max_load_kg: 200.0,
                suggestion_preferences: crate::domain::SuggestionPreferences::default(),
                side_menu_middle_click_counts: SideMenuMiddleClickCounts::default(),
            })))
        }

        fn favorite_gym_exists_for_user(
            &self,
            _user_id: &str,
            gym_id: &str,
        ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> + Send {
            self.record(format!("gym_exists:{gym_id}"));
            std::future::ready(Ok(self.favorite_gym_exists))
        }

        fn update_favorite_gym_preference_for_user(
            &self,
            _user_id: &str,
            favorite_gym_id: Option<&str>,
        ) -> impl std::future::Future<Output = Result<Option<String>, PersistenceError>> + Send
        {
            self.record(format!("favorite:{favorite_gym_id:?}"));
            std::future::ready(Ok(favorite_gym_id.map(str::to_owned)))
        }

        fn update_max_load_kg_preference_for_user(
            &self,
            _user_id: &str,
            max_load_kg: f64,
        ) -> impl std::future::Future<Output = Result<f64, PersistenceError>> + Send {
            self.record(format!("max_load:{max_load_kg}"));
            std::future::ready(Ok(max_load_kg))
        }

        fn update_suggestion_preferences_for_user(
            &self,
            _user_id: &str,
            set_drop_percent: Option<i32>,
            progression_gap_days: Option<i32>,
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send {
            self.record(format!(
                "suggestion_preferences:{set_drop_percent:?}:{progression_gap_days:?}"
            ));
            std::future::ready(Ok(()))
        }

        fn increment_side_menu_middle_click_count_for_user(
            &self,
            _user_id: &str,
            _screen: SideMenuMiddleScreen,
        ) -> impl std::future::Future<Output = Result<SideMenuMiddleClickCounts, PersistenceError>> + Send
        {
            self.record("increment".to_owned());
            std::future::ready(Ok(SideMenuMiddleClickCounts::default()))
        }
    }

    // @verifies REQ-0305, REQ-0311
    #[tokio::test]
    async fn blank_access_key_is_rejected_and_counted_with_the_lockout_policy() {
        let repository = FakeAuthRepository::with_secret("right-pass");

        let result = login_with_credentials(&repository, "alice", "", None).await;

        assert!(matches!(result, Err(AuthError::InvalidCredentials)));
        assert!(repository.called("record_failure:alice:300:5:600"));
        assert!(!repository.called("fetch_secret"));
        assert!(!repository.called("create_session"));
    }

    // @verifies REQ-0312
    #[tokio::test]
    async fn blocked_login_name_is_rejected_before_the_access_key_is_looked_up() {
        let repository = FakeAuthRepository::with_secret("right-pass").blocked();

        let result = login_with_credentials(&repository, "alice", "right-pass", None).await;

        assert!(matches!(result, Err(AuthError::InvalidCredentials)));
        assert!(!repository.called("fetch_secret"));
        assert!(!repository.called("create_session"));
    }

    // @verifies REQ-0306, REQ-0313
    #[tokio::test]
    async fn login_trims_the_name_for_lookup_and_throttle_state() {
        let repository = FakeAuthRepository::with_secret("right-pass");

        login_with_credentials(&repository, "  alice  ", "right-pass", None)
            .await
            .expect("login should succeed");

        assert!(repository.called("fetch_state:alice"));
        assert!(repository.called("fetch_secret:alice"));
        assert!(repository.called("clear:alice"));
        assert!(repository.called("create_session"));
    }

    // @verifies REQ-0308
    #[tokio::test]
    async fn unreadable_stored_hash_is_an_internal_error_and_not_a_counted_failure() {
        let repository = FakeAuthRepository {
            secret: Some(ActiveUserSecret {
                id: "secret-id".to_owned(),
                user_id: "user-id".to_owned(),
                secret_hash: "not-a-hash".to_owned(),
            }),
            ..FakeAuthRepository::default()
        };

        let result = login_with_credentials(&repository, "alice", "right-pass", None).await;

        assert!(matches!(result, Err(AuthError::Internal)));
        assert!(!repository.called("record_failure"));
    }

    // @verifies REQ-0318, REQ-0323
    #[tokio::test]
    async fn blank_session_tokens_never_reach_persistence() {
        let repository = FakeAuthRepository::default();

        assert!(
            resolve_session(&repository, "   ")
                .await
                .expect("blank token should resolve")
                .is_none()
        );
        logout_session(&repository, "   ")
            .await
            .expect("blank logout should succeed");

        assert_eq!(repository.calls(), Vec::<String>::new());
    }

    // @verifies REQ-0310, REQ-0322
    #[tokio::test]
    async fn sessions_are_looked_up_and_revoked_by_the_token_hash() {
        let repository = FakeAuthRepository::default();
        let expected_hash = hash_session_token("token-value");

        resolve_session(&repository, " token-value ")
            .await
            .expect("resolution should succeed");
        logout_session(&repository, " token-value ")
            .await
            .expect("logout should succeed");

        assert_eq!(
            repository.calls(),
            vec![
                format!("touch:{expected_hash}"),
                format!("revoke:{expected_hash}:logout"),
            ]
        );
        assert!(
            !repository
                .calls()
                .iter()
                .any(|call| call.contains("token-value"))
        );
    }

    // @verifies REQ-0309, REQ-0310
    // @verifies REQ-1086
    #[test]
    fn session_tokens_are_random_32_byte_values_stored_as_digests() {
        let (first_token, first_hash) = generate_session_token_pair();
        let (second_token, _) = generate_session_token_pair();

        assert_ne!(first_token, second_token);
        let decoded = general_purpose::URL_SAFE_NO_PAD
            .decode(&first_token)
            .expect("token should be url-safe base64 without padding");
        assert_eq!(decoded.len(), 32);
        assert_eq!(first_hash, hash_session_token(&first_token));
        assert_ne!(first_hash, first_token);
        assert_eq!(first_hash.len(), 43);
        assert!(!first_hash.contains('='));
        assert_eq!(
            first_hash,
            general_purpose::STANDARD_NO_PAD.encode(Sha256::digest(first_token.as_bytes()))
        );
    }

    // @verifies REQ-0340
    #[test]
    fn access_keys_are_hashed_with_argon2_and_a_random_salt() {
        let first = hash_password("secret-key").expect("hash should succeed");
        let second = hash_password("secret-key").expect("hash should succeed");
        assert_ne!(first, second);
        assert!(first.starts_with("$argon2"));

        let secret = ActiveUserSecret {
            id: "secret-id".to_owned(),
            user_id: "user-id".to_owned(),
            secret_hash: first,
        };
        assert!(verify_password("secret-key", &secret).is_ok());
        assert!(matches!(
            verify_password("other-key", &secret),
            Err(AuthError::InvalidCredentials)
        ));
    }

    // @verifies REQ-0316
    #[test]
    fn failure_telemetry_uses_a_truncated_hash_and_escapes_fields() {
        let hashed = hash_telemetry_key("alice");

        assert_eq!(hashed.len(), 16);
        assert!(!hashed.contains("alice"));
        assert_eq!(hashed, hash_telemetry_key("alice"));
        assert_ne!(hashed, hash_telemetry_key("bob"));
        assert_eq!(sanitize_telemetry("a\"b\\c"), "a\\\"b\\\\c");
    }

    // @verifies REQ-0324
    #[tokio::test]
    async fn display_name_is_required_and_stored_trimmed() {
        let repository = FakeAuthRepository::default();

        assert!(matches!(
            update_session_display_name(&repository, "user-id", "   ", FavoriteGymUpdate::Unchanged, None, None, None).await,
            Err(AuthError::Validation(message)) if message == "display_name is required"
        ));
        assert_eq!(repository.calls(), Vec::<String>::new());

        let session = update_session_display_name(
            &repository,
            "user-id",
            "  Pat  ",
            FavoriteGymUpdate::Unchanged,
            None,
            None,
            None,
        )
        .await
        .expect("update should succeed")
        .expect("session should be returned");

        assert_eq!(session.display_name, "Pat");
        assert!(repository.called("display_name:Pat"));
    }

    // @verifies REQ-0325
    #[tokio::test]
    async fn display_name_is_limited_to_120_characters() {
        let repository = FakeAuthRepository::default();

        assert!(matches!(
            update_session_display_name(&repository, "user-id", &"a".repeat(121), FavoriteGymUpdate::Unchanged, None, None, None).await,
            Err(AuthError::Validation(message)) if message == "display_name must be 120 characters or fewer"
        ));
        assert!(
            update_session_display_name(
                &repository,
                "user-id",
                &"a".repeat(120),
                FavoriteGymUpdate::Unchanged,
                None,
                None,
                None,
            )
            .await
            .is_ok()
        );
    }

    // @verifies REQ-0326
    #[tokio::test]
    async fn favorite_gym_must_be_a_uuid() {
        let repository = FakeAuthRepository::default();

        for invalid in ["not-a-uuid", "   "] {
            assert!(matches!(
                update_session_display_name(&repository, "user-id", "Pat", FavoriteGymUpdate::Set(invalid), None, None, None).await,
                Err(AuthError::Validation(message)) if message == "favorite_gym_id must be a valid uuid"
            ));
        }
        assert!(!repository.called("favorite:"));
    }

    // @verifies REQ-0327
    #[tokio::test]
    async fn favorite_gym_must_exist_for_the_user() {
        let repository = FakeAuthRepository::default();
        let gym_id = "50000000-0000-0000-0000-000000000001";

        assert!(matches!(
            update_session_display_name(&repository, "user-id", "Pat", FavoriteGymUpdate::Set(gym_id), None, None, None).await,
            Err(AuthError::Validation(message)) if message == "favorite_gym_id is invalid"
        ));
        assert!(!repository.called("favorite:"));
    }

    // @verifies REQ-0328
    #[tokio::test]
    async fn favorite_gym_can_be_cleared_and_is_kept_when_omitted() {
        let repository = FakeAuthRepository::default();

        update_session_display_name(
            &repository,
            "user-id",
            "Pat",
            FavoriteGymUpdate::Clear,
            None,
            None,
            None,
        )
        .await
        .expect("clearing should succeed");
        assert!(repository.called("favorite:None"));

        let repository = FakeAuthRepository::default();
        update_session_display_name(
            &repository,
            "user-id",
            "Pat",
            FavoriteGymUpdate::Unchanged,
            None,
            None,
            None,
        )
        .await
        .expect("update should succeed");
        assert!(!repository.called("favorite:"));
    }

    // @verifies REQ-0329
    #[tokio::test]
    async fn maximum_load_accepts_only_finite_values_from_100_to_999() {
        for invalid in [99.9, 1000.0, f64::NAN, f64::INFINITY] {
            let repository = FakeAuthRepository::default();
            assert!(matches!(
                update_session_display_name(&repository, "user-id", "Pat", FavoriteGymUpdate::Unchanged, Some(invalid), None, None).await,
                Err(AuthError::Validation(message)) if message == "max_load_kg must be between 100 and 999"
            ));
            assert!(!repository.called("max_load:"));
        }
        for valid in [100.0, 999.0] {
            let repository = FakeAuthRepository::default();
            update_session_display_name(
                &repository,
                "user-id",
                "Pat",
                FavoriteGymUpdate::Unchanged,
                Some(valid),
                None,
                None,
            )
            .await
            .expect("boundary value should be accepted");
            assert!(repository.called(&format!("max_load:{valid}")));
        }
    }

    // @verifies REQ-0333
    #[tokio::test]
    async fn password_change_requires_all_three_fields() {
        let repository = FakeAuthRepository::with_secret("current-pass");

        for (current, new, confirm, expected) in [
            (
                "",
                "new-password",
                "new-password",
                "current_password is required",
            ),
            ("current-pass", "", "", "new_password is required"),
            (
                "current-pass",
                "new-password",
                "",
                "confirm_new_password is required",
            ),
        ] {
            assert!(matches!(
                update_password(&repository, "user-id", current, new, confirm).await,
                Err(AuthError::Validation(message)) if message == expected
            ));
        }
        assert!(!repository.called("rotate"));
    }

    // @verifies REQ-0334
    #[tokio::test]
    async fn new_password_needs_8_unicode_characters() {
        let repository = FakeAuthRepository::with_secret("current-pass");

        assert!(matches!(
            update_password(&repository, "user-id", "current-pass", "short77", "short77").await,
            Err(AuthError::Validation(message)) if message == "new_password must be at least 8 characters"
        ));
        assert!(!repository.called("rotate"));

        update_password(
            &repository,
            "user-id",
            "current-pass",
            "äöüäöüäö",
            "äöüäöüäö",
        )
        .await
        .expect("eight characters should be accepted");
        assert!(repository.called("rotate"));
    }

    // @verifies REQ-0335
    #[tokio::test]
    async fn new_password_must_match_its_confirmation() {
        let repository = FakeAuthRepository::with_secret("current-pass");

        assert!(matches!(
            update_password(&repository, "user-id", "current-pass", "new-password", "other-password").await,
            Err(AuthError::Validation(message)) if message == "new_password and confirm_new_password must match"
        ));
        assert!(!repository.called("rotate"));
    }

    // @verifies REQ-0336, REQ-0337
    #[tokio::test]
    async fn wrong_current_password_is_counted_per_user_and_does_not_rotate() {
        let repository = FakeAuthRepository::with_secret("current-pass");

        let result = update_password(
            &repository,
            "user-id",
            "wrong-pass",
            "new-password",
            "new-password",
        )
        .await;

        assert!(matches!(result, Err(AuthError::CurrentPasswordMismatch)));
        assert!(repository.called("record_failure:password_change:user-id:300:5:600"));
        assert!(!repository.called("rotate"));
    }

    // @verifies REQ-0337
    #[tokio::test]
    async fn locked_password_change_fails_even_with_the_correct_current_password() {
        let repository = FakeAuthRepository::with_secret("current-pass").blocked();

        let result = update_password(
            &repository,
            "user-id",
            "current-pass",
            "new-password",
            "new-password",
        )
        .await;

        assert!(matches!(result, Err(AuthError::CurrentPasswordMismatch)));
        assert!(repository.called("fetch_state:password_change:user-id"));
        assert!(!repository.called("fetch_user_secret"));
        assert!(!repository.called("rotate"));
    }

    // @verifies REQ-0338, REQ-0340
    #[tokio::test]
    async fn successful_password_change_rotates_to_a_fresh_hash_and_clears_failures() {
        let repository = FakeAuthRepository::with_secret("current-pass");

        update_password(
            &repository,
            "user-id",
            "current-pass",
            "new-password",
            "new-password",
        )
        .await
        .expect("password change should succeed");

        let rotated = repository
            .rotated_hash
            .lock()
            .expect("rotated lock")
            .clone()
            .expect("secret should be rotated");
        let replacement = ActiveUserSecret {
            id: "secret-id".to_owned(),
            user_id: "user-id".to_owned(),
            secret_hash: rotated,
        };
        assert!(verify_password("new-password", &replacement).is_ok());
        assert!(verify_password("current-pass", &replacement).is_err());
        assert!(repository.called("clear:password_change:user-id"));
    }
}
