use super::{DomainRepository, PersistenceError, logging};
use crate::domain::SuggestionPreferences;
use serde_json::Value;
use sqlx::{Row, postgres::PgRow};

const FAVORITE_GYM_PREFERENCE_KEY: &str = "favorite_gym_id";
const MAX_LOAD_KG_PREFERENCE_KEY: &str = "max_load_kg";
const SIDE_MENU_MIDDLE_CLICK_COUNTS_PREFERENCE_KEY: &str = "side_menu_middle_click_counts";
const SET_DROP_PERCENT_KEY: &str = "set_drop_percent";
const PROGRESSION_GAP_DAYS_KEY: &str = "progression_gap_days";
const DEFAULT_MAX_LOAD_KG: f64 = 200.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SideMenuMiddleScreen {
    Progress,
    History,
    Exercises,
    TrainingPlans,
    Gyms,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SideMenuMiddleClickCounts {
    pub progress: i64,
    pub history: i64,
    pub exercises: i64,
    pub training_plans: i64,
    pub gyms: i64,
}

impl SideMenuMiddleClickCounts {
    fn increment(&mut self, screen: SideMenuMiddleScreen) {
        match screen {
            SideMenuMiddleScreen::Progress => {
                self.progress = self.progress.saturating_add(1);
            }
            SideMenuMiddleScreen::History => {
                self.history = self.history.saturating_add(1);
            }
            SideMenuMiddleScreen::Exercises => {
                self.exercises = self.exercises.saturating_add(1);
            }
            SideMenuMiddleScreen::TrainingPlans => {
                self.training_plans = self.training_plans.saturating_add(1);
            }
            SideMenuMiddleScreen::Gyms => {
                self.gyms = self.gyms.saturating_add(1);
            }
        }
    }
}

#[derive(Debug, Clone)]
pub struct ActiveUserSecret {
    pub id: String,
    pub user_id: String,
    pub secret_hash: String,
}

#[derive(Debug, Clone)]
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

#[derive(Debug, Clone)]
pub struct LoginAttemptState {
    pub failure_count: i32,
    pub blocked_until: Option<String>,
}

pub(super) async fn fetch_active_user_secret(
    repository: &DomainRepository,
    login: &str,
) -> Result<Option<ActiveUserSecret>, PersistenceError> {
    let row = sqlx::query(
        "SELECT
            us.id::text AS id,
            us.user_id::text AS user_id,
            us.secret_hash AS secret_hash
         FROM user_secrets us
         JOIN users u ON u.id = us.user_id
         WHERE us.revoked_at IS NULL
           AND u.disabled_at IS NULL
           AND u.login_name = $1
         ORDER BY us.created_at DESC
         LIMIT 1",
    )
    .bind(login)
    .fetch_optional(&repository.pool)
    .await?;

    Ok(row.map(|row| ActiveUserSecret {
        id: row.get("id"),
        user_id: row.get("user_id"),
        secret_hash: row.get("secret_hash"),
    }))
}

pub(super) async fn fetch_active_user_secret_for_user(
    repository: &DomainRepository,
    user_id: &str,
) -> Result<Option<ActiveUserSecret>, PersistenceError> {
    let row = sqlx::query(
        "SELECT
            us.id::text AS id,
            us.user_id::text AS user_id,
            us.secret_hash AS secret_hash
         FROM user_secrets us
         JOIN users u ON u.id = us.user_id
         WHERE us.user_id = $1::uuid
           AND us.revoked_at IS NULL
           AND u.disabled_at IS NULL
         ORDER BY us.created_at DESC
         LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(&repository.pool)
    .await?;

    Ok(row.map(|row| ActiveUserSecret {
        id: row.get("id"),
        user_id: row.get("user_id"),
        secret_hash: row.get("secret_hash"),
    }))
}

pub(super) async fn fetch_login_attempt_state(
    repository: &DomainRepository,
    attempt_key: &str,
    window_seconds: i32,
) -> Result<Option<LoginAttemptState>, PersistenceError> {
    let row = sqlx::query(
        "SELECT
            CASE
                WHEN window_started_at <= NOW() - make_interval(secs => $2)
                    THEN 0
                ELSE failure_count
            END AS failure_count,
            CASE
                WHEN blocked_until > NOW() THEN blocked_until::text
                ELSE NULL
            END AS blocked_until
         FROM auth_login_attempts
         WHERE attempt_key = $1",
    )
    .bind(attempt_key)
    .bind(window_seconds)
    .fetch_optional(&repository.pool)
    .await?;

    Ok(row.map(|row| LoginAttemptState {
        failure_count: row.get("failure_count"),
        blocked_until: row.get("blocked_until"),
    }))
}

pub(super) async fn record_failed_login_attempt(
    repository: &DomainRepository,
    attempt_key: &str,
    window_seconds: i32,
    lockout_threshold: i32,
    lockout_seconds: i32,
) -> Result<LoginAttemptState, PersistenceError> {
    let row = sqlx::query(
        "INSERT INTO auth_login_attempts (
            attempt_key,
            window_started_at,
            failure_count,
            last_failure_at,
            blocked_until
         )
         VALUES (
            $1,
            NOW(),
            1,
            NOW(),
            CASE
                WHEN $3 <= 1 THEN NOW() + make_interval(secs => $4)
                ELSE NULL
            END
         )
         ON CONFLICT (attempt_key)
         DO UPDATE SET
            window_started_at = CASE
                WHEN auth_login_attempts.window_started_at <= NOW() - make_interval(secs => $2)
                    THEN NOW()
                ELSE auth_login_attempts.window_started_at
            END,
            failure_count = CASE
                WHEN auth_login_attempts.window_started_at <= NOW() - make_interval(secs => $2)
                    THEN 1
                ELSE auth_login_attempts.failure_count + 1
            END,
            last_failure_at = NOW(),
            blocked_until = CASE
                WHEN auth_login_attempts.blocked_until > NOW()
                    THEN auth_login_attempts.blocked_until
                WHEN (
                    CASE
                        WHEN auth_login_attempts.window_started_at <= NOW() - make_interval(secs => $2)
                            THEN 1
                        ELSE auth_login_attempts.failure_count + 1
                    END
                ) >= $3
                    THEN NOW() + make_interval(secs => $4)
                ELSE NULL
            END
         RETURNING
            failure_count,
            CASE
                WHEN blocked_until > NOW() THEN blocked_until::text
                ELSE NULL
            END AS blocked_until",
    )
    .bind(attempt_key)
    .bind(window_seconds)
    .bind(lockout_threshold)
    .bind(lockout_seconds)
    .fetch_one(&repository.pool)
    .await?;

    Ok(LoginAttemptState {
        failure_count: row.get("failure_count"),
        blocked_until: row.get("blocked_until"),
    })
}

pub(super) async fn clear_login_attempt_state(
    repository: &DomainRepository,
    attempt_key: &str,
) -> Result<(), PersistenceError> {
    sqlx::query(
        "DELETE FROM auth_login_attempts
         WHERE attempt_key = $1",
    )
    .bind(attempt_key)
    .execute(&repository.pool)
    .await?;

    Ok(())
}

pub(super) async fn create_login_session(
    repository: &DomainRepository,
    secret_id: &str,
    user_id: &str,
    session_token_hash: &str,
    user_agent: Option<&str>,
) -> Result<(), PersistenceError> {
    let mut tx =
        logging::begin_transaction(&repository.pool, "create_login_session", "session").await?;

    sqlx::query(
        "INSERT INTO sessions (
            user_id,
            session_token_hash,
            idle_expires_at,
            absolute_expires_at,
            user_agent
         )
         VALUES (
            $1::uuid,
            $2,
            NOW() + interval '7 days',
            NOW() + interval '90 days',
            $3
         )",
    )
    .bind(user_id)
    .bind(session_token_hash)
    .bind(user_agent)
    .execute(&mut *tx)
    .await?;

    let update_result = sqlx::query(
        "UPDATE user_secrets
         SET last_used_at = NOW()
         WHERE id = $1::uuid",
    )
    .bind(secret_id)
    .execute(&mut *tx)
    .await?;

    if update_result.rows_affected() == 0 {
        logging::rollback_transaction(tx, "create_login_session", "session").await;
        return Err(PersistenceError::NotFound(
            "Active user secret not found".to_owned(),
        ));
    }

    logging::commit_transaction(tx, "create_login_session", "session").await?;

    Ok(())
}

pub(super) async fn rotate_user_secret(
    repository: &DomainRepository,
    user_id: &str,
    active_secret_id: &str,
    replacement_secret_hash: &str,
) -> Result<(), PersistenceError> {
    let mut tx = logging::begin_transaction(&repository.pool, "rotate_user_secret", "auth").await?;

    let revoked_row = sqlx::query(
        "UPDATE user_secrets
         SET revoked_at = NOW(),
             rotated_by_user_id = $1::uuid,
             rotation_reason = 'password_change'
         WHERE id = $2::uuid
           AND user_id = $1::uuid
           AND revoked_at IS NULL
         RETURNING label",
    )
    .bind(user_id)
    .bind(active_secret_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(revoked_row) = revoked_row else {
        logging::rollback_transaction(tx, "rotate_user_secret", "auth").await;
        return Err(PersistenceError::NotFound(
            "Active user secret not found".to_owned(),
        ));
    };

    let prior_label: Option<String> = revoked_row.get("label");
    let next_label = prior_label
        .as_deref()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("primary");

    sqlx::query(
        "INSERT INTO user_secrets (user_id, secret_hash, label)
         VALUES ($1::uuid, $2, $3)",
    )
    .bind(user_id)
    .bind(replacement_secret_hash)
    .bind(next_label)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "UPDATE sessions
         SET revoked_at = NOW(),
             revoke_reason = 'password_change'
         WHERE user_id = $1::uuid
           AND revoked_at IS NULL",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;

    logging::commit_transaction(tx, "rotate_user_secret", "auth").await?;
    Ok(())
}

pub(super) async fn touch_session(
    repository: &DomainRepository,
    session_token_hash: &str,
) -> Result<Option<AuthenticatedSession>, PersistenceError> {
    let row = sqlx::query(
        "WITH updated AS (
            UPDATE sessions s
            SET last_seen_at = NOW(),
                idle_expires_at = LEAST(s.absolute_expires_at, NOW() + interval '7 days')
            FROM users u
            WHERE s.session_token_hash = $1
              AND s.user_id = u.id
              AND u.disabled_at IS NULL
              AND s.revoked_at IS NULL
              AND s.idle_expires_at > NOW()
              AND s.absolute_expires_at > NOW()
            RETURNING s.user_id
         )
         SELECT
            u.id::text AS user_id,
            u.display_name AS display_name,
            u.login_name AS login,
            u.created_at::text AS registration_date,
            up.preference_value AS favorite_gym_id,
            ump.preference_value AS max_load_kg,
            sdp.preference_value AS set_drop_percent,
            pgp.preference_value AS progression_gap_days,
            smp.preference_value AS side_menu_middle_click_counts
         FROM updated
         JOIN users u ON u.id = updated.user_id
         LEFT JOIN user_preferences up
           ON up.user_id = u.id
          AND up.preference_key = $2
         LEFT JOIN user_preferences ump
           ON ump.user_id = u.id
          AND ump.preference_key = $3
         LEFT JOIN user_preferences smp
           ON smp.user_id = u.id
          AND smp.preference_key = $4
          LEFT JOIN user_preferences sdp
            ON sdp.user_id = u.id AND sdp.preference_key = $5
          LEFT JOIN user_preferences pgp
            ON pgp.user_id = u.id AND pgp.preference_key = $6",
    )
    .bind(session_token_hash)
    .bind(FAVORITE_GYM_PREFERENCE_KEY)
    .bind(MAX_LOAD_KG_PREFERENCE_KEY)
    .bind(SIDE_MENU_MIDDLE_CLICK_COUNTS_PREFERENCE_KEY)
    .bind(SET_DROP_PERCENT_KEY)
    .bind(PROGRESSION_GAP_DAYS_KEY)
    .fetch_optional(&repository.pool)
    .await?;

    Ok(row.map(|row| authenticated_session_from_row(&row)))
}

fn authenticated_session_from_row(row: &PgRow) -> AuthenticatedSession {
    AuthenticatedSession {
        user_id: row.get("user_id"),
        display_name: row.get("display_name"),
        login: row.get("login"),
        registration_date: row.get("registration_date"),
        favorite_gym_id: row.get("favorite_gym_id"),
        max_load_kg: parse_max_load_kg_preference(row.get("max_load_kg")),
        suggestion_preferences: suggestion_preferences_from_row(row),
        side_menu_middle_click_counts: parse_side_menu_middle_click_counts(
            row.get("side_menu_middle_click_counts"),
        ),
    }
}

pub(super) async fn revoke_session(
    repository: &DomainRepository,
    session_token_hash: &str,
    revoke_reason: &str,
) -> Result<(), PersistenceError> {
    sqlx::query(
        "UPDATE sessions
         SET revoked_at = NOW(),
             revoke_reason = $2
         WHERE session_token_hash = $1
           AND revoked_at IS NULL",
    )
    .bind(session_token_hash)
    .bind(revoke_reason)
    .execute(&repository.pool)
    .await?;

    Ok(())
}

pub(super) async fn update_session_display_name(
    repository: &DomainRepository,
    user_id: &str,
    display_name: &str,
) -> Result<Option<AuthenticatedSession>, PersistenceError> {
    let row = sqlx::query(
        "WITH updated_user AS (
            UPDATE users
            SET display_name = $2
            WHERE id = $1::uuid
              AND disabled_at IS NULL
            RETURNING
              id,
              display_name,
              login_name,
              created_at
          )
          SELECT
            uu.id::text AS user_id,
            uu.display_name AS display_name,
            uu.login_name AS login,
            uu.created_at::text AS registration_date,
            up.preference_value AS favorite_gym_id,
            ump.preference_value AS max_load_kg,
            sdp.preference_value AS set_drop_percent,
            pgp.preference_value AS progression_gap_days,
            smp.preference_value AS side_menu_middle_click_counts
          FROM updated_user uu
          LEFT JOIN user_preferences up
            ON up.user_id = uu.id
           AND up.preference_key = $3
          LEFT JOIN user_preferences ump
            ON ump.user_id = uu.id
           AND ump.preference_key = $4
          LEFT JOIN user_preferences smp
            ON smp.user_id = uu.id
           AND smp.preference_key = $5
          LEFT JOIN user_preferences sdp
            ON sdp.user_id = uu.id AND sdp.preference_key = $6
          LEFT JOIN user_preferences pgp
            ON pgp.user_id = uu.id AND pgp.preference_key = $7",
    )
    .bind(user_id)
    .bind(display_name)
    .bind(FAVORITE_GYM_PREFERENCE_KEY)
    .bind(MAX_LOAD_KG_PREFERENCE_KEY)
    .bind(SIDE_MENU_MIDDLE_CLICK_COUNTS_PREFERENCE_KEY)
    .bind(SET_DROP_PERCENT_KEY)
    .bind(PROGRESSION_GAP_DAYS_KEY)
    .fetch_optional(&repository.pool)
    .await?;

    Ok(row.map(|row| authenticated_session_from_row(&row)))
}

pub(super) async fn fetch_favorite_gym_preference(
    repository: &DomainRepository,
    user_id: &str,
) -> Result<Option<String>, PersistenceError> {
    fetch_user_preference(repository, user_id, FAVORITE_GYM_PREFERENCE_KEY).await
}

pub(super) async fn fetch_max_load_kg_preference(
    repository: &DomainRepository,
    user_id: &str,
) -> Result<f64, PersistenceError> {
    let raw = fetch_user_preference(repository, user_id, MAX_LOAD_KG_PREFERENCE_KEY).await?;
    Ok(parse_max_load_kg_preference(raw))
}

pub(super) async fn fetch_workout_preferences(
    repository: &DomainRepository,
    user_id: &str,
) -> Result<super::WorkoutPreferences, PersistenceError> {
    let row = sqlx::query(
        "SELECT
             MAX(preference_value) FILTER (WHERE preference_key = $2) AS max_load_kg,
             MAX(preference_value) FILTER (WHERE preference_key = $3) AS set_drop_percent,
             MAX(preference_value) FILTER (WHERE preference_key = $4) AS progression_gap_days
         FROM user_preferences
         WHERE user_id = $1::uuid AND preference_key IN ($2, $3, $4)",
    )
    .bind(user_id)
    .bind(MAX_LOAD_KG_PREFERENCE_KEY)
    .bind(SET_DROP_PERCENT_KEY)
    .bind(PROGRESSION_GAP_DAYS_KEY)
    .fetch_one(&repository.pool)
    .await?;
    Ok(super::WorkoutPreferences {
        max_load_kg: parse_max_load_kg_preference(row.get("max_load_kg")),
        suggestion: suggestion_preferences_from_row(&row),
    })
}

pub(super) async fn update_suggestion_preferences(
    repository: &DomainRepository,
    user_id: &str,
    set_drop_percent: Option<i32>,
    progression_gap_days: Option<i32>,
) -> Result<(), PersistenceError> {
    sqlx::query(
        "INSERT INTO user_preferences (user_id, preference_key, preference_value)
         SELECT $1::uuid, preference_key, preference_value
         FROM (VALUES ($2::text, $3::text), ($4::text, $5::text)) AS updates(preference_key, preference_value)
         WHERE preference_value IS NOT NULL
         ON CONFLICT (user_id, preference_key)
         DO UPDATE SET preference_value = EXCLUDED.preference_value",
    )
    .bind(user_id)
    .bind(SET_DROP_PERCENT_KEY)
    .bind(set_drop_percent.map(|value| value.to_string()))
    .bind(PROGRESSION_GAP_DAYS_KEY)
    .bind(progression_gap_days.map(|value| value.to_string()))
    .execute(&repository.pool)
    .await?;
    Ok(())
}

fn suggestion_preferences_from_row(row: &PgRow) -> SuggestionPreferences {
    let parse = |key| {
        row.get::<Option<String>, _>(key)
            .and_then(|value| value.parse().ok())
    };
    let defaults = SuggestionPreferences::default();
    SuggestionPreferences {
        set_drop_percent: parse(SET_DROP_PERCENT_KEY).unwrap_or(defaults.set_drop_percent),
        progression_gap_days: parse(PROGRESSION_GAP_DAYS_KEY)
            .unwrap_or(defaults.progression_gap_days),
    }
}

pub(super) async fn update_favorite_gym_preference(
    repository: &DomainRepository,
    user_id: &str,
    favorite_gym_id: Option<&str>,
) -> Result<Option<String>, PersistenceError> {
    if let Some(favorite_gym_id) = favorite_gym_id {
        upsert_user_preference(
            repository,
            user_id,
            FAVORITE_GYM_PREFERENCE_KEY,
            favorite_gym_id,
        )
        .await
    } else {
        clear_user_preference(repository, user_id, FAVORITE_GYM_PREFERENCE_KEY).await?;
        Ok(None)
    }
}

pub(super) async fn update_max_load_kg_preference(
    repository: &DomainRepository,
    user_id: &str,
    max_load_kg: f64,
) -> Result<f64, PersistenceError> {
    let serialized_value = max_load_kg.to_string();
    let updated = upsert_user_preference(
        repository,
        user_id,
        MAX_LOAD_KG_PREFERENCE_KEY,
        serialized_value.as_str(),
    )
    .await?;

    Ok(parse_max_load_kg_preference(updated))
}

pub(super) async fn increment_side_menu_middle_click_count(
    repository: &DomainRepository,
    user_id: &str,
    screen: SideMenuMiddleScreen,
) -> Result<SideMenuMiddleClickCounts, PersistenceError> {
    let mut tx = logging::begin_transaction(
        &repository.pool,
        "increment_side_menu_middle_click_count",
        "user_preference",
    )
    .await?;

    let default_value =
        serialize_side_menu_middle_click_counts(&SideMenuMiddleClickCounts::default());
    sqlx::query(
        "INSERT INTO user_preferences (
             user_id,
             preference_key,
             preference_value
         )
         VALUES (
             $1::uuid,
             $2,
             $3
         )
         ON CONFLICT (user_id, preference_key) DO NOTHING",
    )
    .bind(user_id)
    .bind(SIDE_MENU_MIDDLE_CLICK_COUNTS_PREFERENCE_KEY)
    .bind(default_value)
    .execute(&mut *tx)
    .await?;

    let row = sqlx::query(
        "SELECT preference_value
         FROM user_preferences
         WHERE user_id = $1::uuid
           AND preference_key = $2
         FOR UPDATE",
    )
    .bind(user_id)
    .bind(SIDE_MENU_MIDDLE_CLICK_COUNTS_PREFERENCE_KEY)
    .fetch_one(&mut *tx)
    .await?;

    let mut counts = parse_side_menu_middle_click_counts(Some(row.get("preference_value")));
    counts.increment(screen);

    let serialized_value = serialize_side_menu_middle_click_counts(&counts);
    let updated = sqlx::query(
        "UPDATE user_preferences
         SET preference_value = $3
         WHERE user_id = $1::uuid
           AND preference_key = $2
         RETURNING preference_value",
    )
    .bind(user_id)
    .bind(SIDE_MENU_MIDDLE_CLICK_COUNTS_PREFERENCE_KEY)
    .bind(serialized_value)
    .fetch_one(&mut *tx)
    .await?;

    logging::commit_transaction(
        tx,
        "increment_side_menu_middle_click_count",
        "user_preference",
    )
    .await?;

    Ok(parse_side_menu_middle_click_counts(Some(
        updated.get("preference_value"),
    )))
}

async fn fetch_user_preference(
    repository: &DomainRepository,
    user_id: &str,
    preference_key: &str,
) -> Result<Option<String>, PersistenceError> {
    let row = sqlx::query(
        "SELECT preference_value
         FROM user_preferences
         WHERE user_id = $1::uuid
           AND preference_key = $2",
    )
    .bind(user_id)
    .bind(preference_key)
    .fetch_optional(&repository.pool)
    .await?;

    Ok(row.map(|row| row.get("preference_value")))
}

async fn upsert_user_preference(
    repository: &DomainRepository,
    user_id: &str,
    preference_key: &str,
    preference_value: &str,
) -> Result<Option<String>, PersistenceError> {
    let row = sqlx::query(
        "INSERT INTO user_preferences (
             user_id,
             preference_key,
             preference_value
         )
         VALUES (
             $1::uuid,
             $2,
             $3
         )
         ON CONFLICT (user_id, preference_key)
         DO UPDATE SET preference_value = EXCLUDED.preference_value
         RETURNING preference_value",
    )
    .bind(user_id)
    .bind(preference_key)
    .bind(preference_value)
    .fetch_one(&repository.pool)
    .await?;

    Ok(Some(row.get("preference_value")))
}

async fn clear_user_preference(
    repository: &DomainRepository,
    user_id: &str,
    preference_key: &str,
) -> Result<(), PersistenceError> {
    sqlx::query(
        "DELETE FROM user_preferences
         WHERE user_id = $1::uuid
           AND preference_key = $2",
    )
    .bind(user_id)
    .bind(preference_key)
    .execute(&repository.pool)
    .await?;

    Ok(())
}

fn parse_max_load_kg_preference(raw: Option<String>) -> f64 {
    let Some(raw) = raw else {
        return DEFAULT_MAX_LOAD_KG;
    };

    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return DEFAULT_MAX_LOAD_KG;
    }

    match trimmed.parse::<f64>() {
        Ok(parsed) if parsed.is_finite() && parsed > 0.0 => parsed,
        _ => DEFAULT_MAX_LOAD_KG,
    }
}

fn parse_side_menu_middle_click_counts(raw: Option<String>) -> SideMenuMiddleClickCounts {
    let Some(raw) = raw else {
        return SideMenuMiddleClickCounts::default();
    };

    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return SideMenuMiddleClickCounts::default();
    }

    let Ok(parsed) = serde_json::from_str::<Value>(trimmed) else {
        return SideMenuMiddleClickCounts::default();
    };

    let Some(object) = parsed.as_object() else {
        return SideMenuMiddleClickCounts::default();
    };

    let Some(progress) = parse_side_menu_count_field(object.get("progress")) else {
        return SideMenuMiddleClickCounts::default();
    };
    let Some(history) = parse_side_menu_count_field(object.get("history")) else {
        return SideMenuMiddleClickCounts::default();
    };
    let Some(exercises) = parse_side_menu_count_field(object.get("exercises")) else {
        return SideMenuMiddleClickCounts::default();
    };
    let Some(training_plans) = parse_side_menu_count_field(object.get("training_plans")) else {
        return SideMenuMiddleClickCounts::default();
    };
    let Some(gyms) = parse_side_menu_count_field(object.get("gyms")) else {
        return SideMenuMiddleClickCounts::default();
    };

    SideMenuMiddleClickCounts {
        progress,
        history,
        exercises,
        training_plans,
        gyms,
    }
}

fn parse_side_menu_count_field(value: Option<&Value>) -> Option<i64> {
    let Some(value) = value else {
        return Some(0);
    };

    value.as_i64().filter(|count| *count >= 0)
}

fn serialize_side_menu_middle_click_counts(counts: &SideMenuMiddleClickCounts) -> String {
    format!(
        "{{\"progress\":{},\"history\":{},\"exercises\":{},\"training_plans\":{},\"gyms\":{}}}",
        counts.progress, counts.history, counts.exercises, counts.training_plans, counts.gyms
    )
}

#[cfg(test)]
mod tests;
