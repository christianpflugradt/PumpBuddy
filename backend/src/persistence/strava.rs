use sqlx::{Row, postgres::PgRow};

use super::{DomainRepository, PersistenceError};

macro_rules! record_columns {
    () => {
        "user_id::text AS user_id,
        client_id,
        client_secret_enc,
        access_token_enc,
        refresh_token_enc,
        EXTRACT(EPOCH FROM access_token_expires_at)::bigint AS access_token_expires_at_unix,
        athlete_id,
        athlete_name,
        auto_share,
        include_gym_name,
        share_exercises"
    };
}

/// One row of `strava_connections`. The `*_enc` values are opaque ciphertext:
/// persistence never sees a secret or a token in the clear.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StravaConnectionRecord {
    pub user_id: String,
    pub client_id: String,
    pub client_secret_enc: Vec<u8>,
    pub access_token_enc: Option<Vec<u8>>,
    pub refresh_token_enc: Option<Vec<u8>>,
    pub access_token_expires_at_unix: Option<i64>,
    pub athlete_id: Option<i64>,
    pub athlete_name: Option<String>,
    pub auto_share: bool,
    pub include_gym_name: bool,
    pub share_exercises: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StravaTokenUpdate {
    pub access_token_enc: Vec<u8>,
    pub refresh_token_enc: Vec<u8>,
    pub access_token_expires_at_unix: i64,
    /// `None` keeps the stored athlete, as after a token refresh.
    pub athlete: Option<(i64, String)>,
}

fn record_from_row(row: &PgRow) -> StravaConnectionRecord {
    StravaConnectionRecord {
        user_id: row.get("user_id"),
        client_id: row.get("client_id"),
        client_secret_enc: row.get("client_secret_enc"),
        access_token_enc: row.get("access_token_enc"),
        refresh_token_enc: row.get("refresh_token_enc"),
        access_token_expires_at_unix: row.get("access_token_expires_at_unix"),
        athlete_id: row.get("athlete_id"),
        athlete_name: row.get("athlete_name"),
        auto_share: row.get("auto_share"),
        include_gym_name: row.get("include_gym_name"),
        share_exercises: row.get("share_exercises"),
    }
}

pub trait StravaRepository {
    fn fetch_strava_connection(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<Option<StravaConnectionRecord>, PersistenceError>> + Send;

    /// Inserts or replaces the whole connection row and drops any pending authorization state.
    fn save_strava_connection(
        &self,
        record: &StravaConnectionRecord,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn delete_strava_connection(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    /// Returns `false` when the user has no connection row to hold the state.
    fn store_strava_authorization_state(
        &self,
        user_id: &str,
        state_hash: &str,
        valid_seconds: i32,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> + Send;

    /// Atomically clears and returns the connection whose unexpired state matches.
    fn consume_strava_authorization_state(
        &self,
        state_hash: &str,
    ) -> impl std::future::Future<Output = Result<Option<StravaConnectionRecord>, PersistenceError>> + Send;

    fn store_strava_tokens(
        &self,
        user_id: &str,
        update: &StravaTokenUpdate,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn clear_strava_tokens(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;
}

impl StravaRepository for DomainRepository {
    async fn fetch_strava_connection(
        &self,
        user_id: &str,
    ) -> Result<Option<StravaConnectionRecord>, PersistenceError> {
        let row = sqlx::query(concat!(
            "SELECT ",
            record_columns!(),
            " FROM strava_connections WHERE user_id = $1::uuid"
        ))
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.as_ref().map(record_from_row))
    }

    async fn save_strava_connection(
        &self,
        record: &StravaConnectionRecord,
    ) -> Result<(), PersistenceError> {
        sqlx::query(
            "INSERT INTO strava_connections (
                user_id, client_id, client_secret_enc, access_token_enc, refresh_token_enc,
                access_token_expires_at, athlete_id, athlete_name, auto_share, include_gym_name,
                share_exercises
             )
             VALUES (
                $1::uuid, $2, $3, $4, $5,
                to_timestamp($6::bigint::double precision), $7, $8, $9, $10, $11
             )
             ON CONFLICT (user_id) DO UPDATE SET
                client_id = EXCLUDED.client_id,
                client_secret_enc = EXCLUDED.client_secret_enc,
                access_token_enc = EXCLUDED.access_token_enc,
                refresh_token_enc = EXCLUDED.refresh_token_enc,
                access_token_expires_at = EXCLUDED.access_token_expires_at,
                athlete_id = EXCLUDED.athlete_id,
                athlete_name = EXCLUDED.athlete_name,
                auto_share = EXCLUDED.auto_share,
                include_gym_name = EXCLUDED.include_gym_name,
                share_exercises = EXCLUDED.share_exercises,
                oauth_state_hash = NULL,
                oauth_state_expires_at = NULL",
        )
        .bind(&record.user_id)
        .bind(&record.client_id)
        .bind(&record.client_secret_enc)
        .bind(&record.access_token_enc)
        .bind(&record.refresh_token_enc)
        .bind(record.access_token_expires_at_unix)
        .bind(record.athlete_id)
        .bind(&record.athlete_name)
        .bind(record.auto_share)
        .bind(record.include_gym_name)
        .bind(record.share_exercises)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn delete_strava_connection(&self, user_id: &str) -> Result<(), PersistenceError> {
        sqlx::query("DELETE FROM strava_connections WHERE user_id = $1::uuid")
            .bind(user_id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn store_strava_authorization_state(
        &self,
        user_id: &str,
        state_hash: &str,
        valid_seconds: i32,
    ) -> Result<bool, PersistenceError> {
        let result = sqlx::query(
            "UPDATE strava_connections
             SET oauth_state_hash = $2,
                 oauth_state_expires_at = NOW() + make_interval(secs => $3)
             WHERE user_id = $1::uuid",
        )
        .bind(user_id)
        .bind(state_hash)
        .bind(valid_seconds)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    async fn consume_strava_authorization_state(
        &self,
        state_hash: &str,
    ) -> Result<Option<StravaConnectionRecord>, PersistenceError> {
        let row = sqlx::query(concat!(
            "UPDATE strava_connections
             SET oauth_state_hash = NULL, oauth_state_expires_at = NULL
             WHERE oauth_state_hash = $1 AND oauth_state_expires_at > NOW()
             RETURNING ",
            record_columns!()
        ))
        .bind(state_hash)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.as_ref().map(record_from_row))
    }

    async fn store_strava_tokens(
        &self,
        user_id: &str,
        update: &StravaTokenUpdate,
    ) -> Result<(), PersistenceError> {
        sqlx::query(
            "UPDATE strava_connections
             SET access_token_enc = $2,
                 refresh_token_enc = $3,
                 access_token_expires_at = to_timestamp($4::bigint::double precision),
                 athlete_id = COALESCE($5, athlete_id),
                 athlete_name = COALESCE($6, athlete_name)
             WHERE user_id = $1::uuid",
        )
        .bind(user_id)
        .bind(&update.access_token_enc)
        .bind(&update.refresh_token_enc)
        .bind(update.access_token_expires_at_unix)
        .bind(update.athlete.as_ref().map(|(id, _)| *id))
        .bind(update.athlete.as_ref().map(|(_, name)| name.as_str()))
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn clear_strava_tokens(&self, user_id: &str) -> Result<(), PersistenceError> {
        sqlx::query(
            "UPDATE strava_connections
             SET access_token_enc = NULL,
                 refresh_token_enc = NULL,
                 access_token_expires_at = NULL,
                 athlete_id = NULL,
                 athlete_name = NULL
             WHERE user_id = $1::uuid",
        )
        .bind(user_id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
