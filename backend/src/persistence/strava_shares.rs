use sqlx::Row;

use super::{DomainRepository, PersistenceError};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StravaShareStatus {
    Pending,
    Shared,
    Failed,
}

impl StravaShareStatus {
    fn parse(value: &str) -> Result<Self, PersistenceError> {
        match value {
            "PENDING" => Ok(Self::Pending),
            "SHARED" => Ok(Self::Shared),
            "FAILED" => Ok(Self::Failed),
            _ => Err(sqlx::Error::Decode("Unknown Strava share status".into()).into()),
        }
    }
}

/// One row of `strava_shares`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StravaShareRecord {
    pub status: StravaShareStatus,
    pub strava_activity_id: Option<i64>,
    pub error_code: Option<String>,
    pub attempted_at_unix: i64,
    /// The Strava upload of a structured share, once Strava accepted it.
    pub upload_id: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StravaShareClaim {
    /// The caller inserted or took over the `PENDING` row and may call Strava.
    Claimed,
    /// A share that cannot be started again: shared, or pending and not stale.
    Existing(StravaShareRecord),
}

/// What the description and the activity of a workout are built from.
#[derive(Debug, Clone, PartialEq)]
pub struct StravaShareSource {
    pub training_plan_name: String,
    pub gym_name: Option<String>,
    pub completed: bool,
    /// ISO 8601 start in the user's local time; `None` for a workout without a start.
    pub start_date_local: Option<String>,
    pub elapsed_seconds: Option<i64>,
    /// ISO 8601 start as a UTC instant; `None` for a workout without a start.
    pub start_time_utc: Option<String>,
    pub exercises: Vec<StravaShareSourceExercise>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StravaShareSourceExercise {
    pub name: String,
    pub skipped: bool,
    pub timed: bool,
    /// The load of the selected variant is entered per side.
    pub per_side_load: bool,
    /// The manual Strava exercise type of the exercise.
    pub exercise_manual_type: Option<String>,
    pub variant_name: Option<String>,
    /// The manual Strava exercise type of the selected variant.
    pub variant_manual_type: Option<String>,
    pub sets: Vec<StravaShareSourceSet>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StravaShareSourceSet {
    pub set_index: i32,
    pub set_side: String,
    pub repetition_value: Option<i32>,
    pub load_display_value: Option<f64>,
    pub load_display_unit: String,
    pub load_canonical_kg: Option<f64>,
    pub completed_at_micros: i64,
}

pub trait StravaShareRepository {
    fn fetch_strava_share(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<Option<StravaShareRecord>, PersistenceError>> + Send;

    /// Inserts the `PENDING` row, or takes over a `FAILED` row and a `PENDING` row
    /// older than `stale_after_seconds`, in one statement, so concurrent callers
    /// cannot both claim the workout.
    fn claim_strava_share(
        &self,
        workout_id: &str,
        user_id: &str,
        stale_after_seconds: i32,
    ) -> impl std::future::Future<Output = Result<StravaShareClaim, PersistenceError>> + Send;

    /// Keeps the upload of a `PENDING` share, so that a later request resumes it.
    fn mark_strava_share_uploading(
        &self,
        workout_id: &str,
        upload_id: i64,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn mark_strava_share_shared(
        &self,
        workout_id: &str,
        strava_activity_id: i64,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn mark_strava_share_failed(
        &self,
        workout_id: &str,
        error_code: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn fetch_strava_share_source(
        &self,
        workout_id: &str,
        user_id: &str,
        utc_offset_minutes: i32,
    ) -> impl std::future::Future<Output = Result<Option<StravaShareSource>, PersistenceError>> + Send;
}

macro_rules! share_columns {
    () => {
        "status,
        strava_activity_id,
        error_code,
        EXTRACT(EPOCH FROM attempted_at)::bigint AS attempted_at_unix,
        upload_id"
    };
}

fn record_from_row(row: &sqlx::postgres::PgRow) -> Result<StravaShareRecord, PersistenceError> {
    Ok(StravaShareRecord {
        status: StravaShareStatus::parse(&row.get::<String, _>("status"))?,
        strava_activity_id: row.get("strava_activity_id"),
        error_code: row.get("error_code"),
        attempted_at_unix: row.get("attempted_at_unix"),
        upload_id: row.get("upload_id"),
    })
}

impl StravaShareRepository for DomainRepository {
    async fn fetch_strava_share(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<StravaShareRecord>, PersistenceError> {
        sqlx::query(concat!(
            "SELECT ",
            share_columns!(),
            " FROM strava_shares WHERE workout_id = $1::uuid AND user_id = $2::uuid"
        ))
        .bind(workout_id)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?
        .as_ref()
        .map(record_from_row)
        .transpose()
    }

    async fn claim_strava_share(
        &self,
        workout_id: &str,
        user_id: &str,
        stale_after_seconds: i32,
    ) -> Result<StravaShareClaim, PersistenceError> {
        let claimed = sqlx::query(
            "INSERT INTO strava_shares (workout_id, user_id, status, attempted_at)
             VALUES ($1::uuid, $2::uuid, 'PENDING', NOW())
             ON CONFLICT (workout_id) DO UPDATE
             SET status = 'PENDING', error_code = NULL, upload_id = NULL, attempted_at = NOW()
             WHERE strava_shares.status = 'FAILED'
                OR (strava_shares.status = 'PENDING'
                    AND strava_shares.attempted_at < NOW() - make_interval(secs => $3))
             RETURNING id",
        )
        .bind(workout_id)
        .bind(user_id)
        .bind(stale_after_seconds)
        .fetch_optional(&self.pool)
        .await?;
        if claimed.is_some() {
            return Ok(StravaShareClaim::Claimed);
        }
        self.fetch_strava_share(workout_id, user_id)
            .await?
            .map(StravaShareClaim::Existing)
            .ok_or_else(|| PersistenceError::NotFound("Strava share not found".to_owned()))
    }

    async fn mark_strava_share_uploading(
        &self,
        workout_id: &str,
        upload_id: i64,
    ) -> Result<(), PersistenceError> {
        sqlx::query("UPDATE strava_shares SET upload_id = $2 WHERE workout_id = $1::uuid")
            .bind(workout_id)
            .bind(upload_id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn mark_strava_share_shared(
        &self,
        workout_id: &str,
        strava_activity_id: i64,
    ) -> Result<(), PersistenceError> {
        sqlx::query(
            "UPDATE strava_shares
             SET status = 'SHARED', strava_activity_id = $2, error_code = NULL, shared_at = NOW()
             WHERE workout_id = $1::uuid",
        )
        .bind(workout_id)
        .bind(strava_activity_id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn mark_strava_share_failed(
        &self,
        workout_id: &str,
        error_code: &str,
    ) -> Result<(), PersistenceError> {
        sqlx::query(
            "UPDATE strava_shares SET status = 'FAILED', error_code = $2
             WHERE workout_id = $1::uuid",
        )
        .bind(workout_id)
        .bind(error_code)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn fetch_strava_share_source(
        &self,
        workout_id: &str,
        user_id: &str,
        utc_offset_minutes: i32,
    ) -> Result<Option<StravaShareSource>, PersistenceError> {
        let Some(workout) = sqlx::query(
            "SELECT
                tp.name AS training_plan_name,
                g.name AS gym_name,
                (w.completed_at IS NOT NULL) AS completed,
                to_char(
                    (w.started_at AT TIME ZONE 'UTC') + make_interval(mins => $3),
                    'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'
                ) AS start_date_local,
                to_char(
                    w.started_at AT TIME ZONE 'UTC',
                    'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'
                ) AS start_time_utc,
                CASE WHEN w.started_at IS NOT NULL AND w.completed_at IS NOT NULL THEN
                    GREATEST(1, EXTRACT(EPOCH FROM (w.completed_at - w.started_at))::bigint)
                END AS elapsed_seconds
             FROM workouts w
             JOIN training_plan_versions tpv ON tpv.id = w.training_plan_version_id
             JOIN training_plans tp ON tp.id = tpv.training_plan_id
             LEFT JOIN gyms g ON g.id = w.gym_id
             WHERE w.id = $1::uuid AND w.user_id = $2::uuid",
        )
        .bind(workout_id)
        .bind(user_id)
        .bind(utc_offset_minutes)
        .fetch_optional(&self.pool)
        .await?
        else {
            return Ok(None);
        };

        let rows = sqlx::query(
            "SELECT
                we.id::text AS workout_exercise_id,
                e.name AS exercise_name,
                (we.skipped_at IS NOT NULL) AS skipped,
                (ev.repetition_kind = 'SECS') AS timed,
                (ev.load_input_mode = 'PER_SIDE') AS per_side_load,
                em.exercise_type AS exercise_manual_type,
                ev.name AS variant_name,
                vm.exercise_type AS variant_manual_type,
                ws.set_index,
                ws.set_side,
                ws.repetition_value,
                ws.load_display_value::double precision AS load_display_value,
                ws.load_display_unit,
                ws.load_canonical_kg::double precision AS load_canonical_kg,
                (EXTRACT(EPOCH FROM ws.completed_at) * 1000000)::bigint AS completed_at_micros
             FROM workout_exercises we
             JOIN training_plan_exercises tpe ON tpe.id = we.training_plan_exercise_id
             JOIN exercises e ON e.id = tpe.exercise_id
             LEFT JOIN exercise_variants ev ON ev.id = we.selected_variant_id
             LEFT JOIN strava_exercise_mappings em
               ON em.exercise_id = tpe.exercise_id AND em.user_id = $2::uuid
             LEFT JOIN strava_exercise_mappings vm
               ON vm.exercise_variant_id = ev.id AND vm.user_id = $2::uuid
             LEFT JOIN workout_sets ws
               ON ws.workout_exercise_id = we.id AND ws.user_id = $2::uuid
             WHERE we.workout_id = $1::uuid AND we.user_id = $2::uuid
             ORDER BY we.position ASC, ws.set_index ASC NULLS LAST",
        )
        .bind(workout_id)
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        let mut exercises: Vec<StravaShareSourceExercise> = Vec::new();
        let mut current_id: Option<String> = None;
        for row in rows {
            let workout_exercise_id: String = row.get("workout_exercise_id");
            if current_id.as_ref() != Some(&workout_exercise_id) {
                current_id = Some(workout_exercise_id);
                exercises.push(StravaShareSourceExercise {
                    name: row.get("exercise_name"),
                    skipped: row.get("skipped"),
                    timed: row.get::<Option<bool>, _>("timed").unwrap_or(false),
                    per_side_load: row.get::<Option<bool>, _>("per_side_load").unwrap_or(false),
                    exercise_manual_type: row.get("exercise_manual_type"),
                    variant_name: row.get("variant_name"),
                    variant_manual_type: row.get("variant_manual_type"),
                    sets: Vec::new(),
                });
            }
            if let (Some(set_index), Some(exercise)) =
                (row.get::<Option<i32>, _>("set_index"), exercises.last_mut())
            {
                exercise.sets.push(StravaShareSourceSet {
                    set_index,
                    set_side: row.get("set_side"),
                    repetition_value: row.get("repetition_value"),
                    load_display_value: row.get("load_display_value"),
                    load_display_unit: row.get("load_display_unit"),
                    load_canonical_kg: row.get("load_canonical_kg"),
                    completed_at_micros: row.get("completed_at_micros"),
                });
            }
        }

        Ok(Some(StravaShareSource {
            training_plan_name: workout.get("training_plan_name"),
            gym_name: workout.get("gym_name"),
            completed: workout.get("completed"),
            start_date_local: workout.get("start_date_local"),
            elapsed_seconds: workout.get("elapsed_seconds"),
            start_time_utc: workout.get("start_time_utc"),
            exercises,
        }))
    }
}
