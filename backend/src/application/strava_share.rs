use crate::persistence::{
    PersistenceError, StravaRepository, StravaShareClaim, StravaShareRecord, StravaShareRepository,
    StravaShareSource, StravaShareStatus,
};
use crate::strava::{
    ActivityError, ExerciseDigest, NewActivity, SetDigest, SetSide, StravaRuntime, WorkoutDigest,
    activity_name, describe_workout,
};

use super::strava::{
    StravaError, StravaTokenError, access_token_for, load_settings, refreshed_access_token_for,
};

const STALE_PENDING_SECONDS: i32 = 5 * 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShareState {
    NotShared,
    Pending,
    Shared,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShareFailure {
    ReconnectRequired,
    RateLimited,
    Unavailable,
    Rejected,
    Stalled,
}

impl ShareFailure {
    fn code(self) -> &'static str {
        match self {
            Self::ReconnectRequired => "RECONNECT_REQUIRED",
            Self::RateLimited => "RATE_LIMITED",
            Self::Unavailable => "UNAVAILABLE",
            Self::Rejected => "REJECTED",
            Self::Stalled => "STALLED",
        }
    }

    fn from_code(code: Option<&str>) -> Self {
        [
            Self::ReconnectRequired,
            Self::RateLimited,
            Self::Rejected,
            Self::Stalled,
        ]
        .into_iter()
        .find(|failure| Some(failure.code()) == code)
        .unwrap_or(Self::Unavailable)
    }
}

/// The share of one workout as the user sees it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ShareView {
    pub state: ShareState,
    pub strava_activity_id: Option<i64>,
    pub failure: Option<ShareFailure>,
}

impl ShareView {
    const NOT_SHARED: Self = Self {
        state: ShareState::NotShared,
        strava_activity_id: None,
        failure: None,
    };
    const PENDING: Self = Self {
        state: ShareState::Pending,
        strava_activity_id: None,
        failure: None,
    };

    fn shared(strava_activity_id: i64) -> Self {
        Self {
            state: ShareState::Shared,
            strava_activity_id: Some(strava_activity_id),
            failure: None,
        }
    }

    fn failed(failure: ShareFailure) -> Self {
        Self {
            state: ShareState::Failed,
            strava_activity_id: None,
            failure: Some(failure),
        }
    }

    /// A `PENDING` row older than the retry window counts as failed: its attempt never finished.
    fn of_record(record: &StravaShareRecord, now_unix: i64) -> Self {
        match record.status {
            StravaShareStatus::Shared => record
                .strava_activity_id
                .map_or(Self::failed(ShareFailure::Unavailable), Self::shared),
            StravaShareStatus::Failed => {
                Self::failed(ShareFailure::from_code(record.error_code.as_deref()))
            }
            StravaShareStatus::Pending
                if now_unix - record.attempted_at_unix > i64::from(STALE_PENDING_SECONDS) =>
            {
                Self::failed(ShareFailure::Stalled)
            }
            StravaShareStatus::Pending => Self::PENDING,
        }
    }
}

#[derive(Debug)]
pub enum StravaShareError {
    Disabled,
    NotConnected,
    NotFound,
    NotCompleted,
    MissingStartTime,
    /// The workout is shared or being shared; carries the existing share.
    AlreadyShared(ShareView),
    Internal,
    Persistence(PersistenceError),
}

impl From<PersistenceError> for StravaShareError {
    fn from(error: PersistenceError) -> Self {
        Self::Persistence(error)
    }
}

/// A claimed `PENDING` share whose activity is ready to be posted.
#[derive(Debug)]
pub struct PreparedShare {
    user_id: String,
    workout_id: String,
    activity: NewActivity,
}

/// Validates the workout, builds the activity and claims the `PENDING` row, so that
/// a double click or a race creates one activity.
pub async fn prepare_share(
    repository: &(impl StravaRepository + StravaShareRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    workout_id: &str,
    utc_offset_minutes: i32,
    now_unix: i64,
) -> Result<PreparedShare, StravaShareError> {
    let settings =
        load_settings(repository, strava, user_id)
            .await
            .map_err(|error| match error {
                StravaError::Disabled => StravaShareError::Disabled,
                StravaError::Persistence(error) => StravaShareError::Persistence(error),
                StravaError::Validation(_) | StravaError::Internal => StravaShareError::Internal,
            })?;
    if !settings.connected {
        return Err(StravaShareError::NotConnected);
    }
    let source = repository
        .fetch_strava_share_source(workout_id, user_id, utc_offset_minutes)
        .await?
        .ok_or(StravaShareError::NotFound)?;
    let activity = activity_of(source, settings.sharing.include_gym_name)?;

    match repository
        .claim_strava_share(workout_id, user_id, STALE_PENDING_SECONDS)
        .await?
    {
        StravaShareClaim::Claimed => Ok(PreparedShare {
            user_id: user_id.to_owned(),
            workout_id: workout_id.to_owned(),
            activity,
        }),
        StravaShareClaim::Existing(record) => Err(StravaShareError::AlreadyShared(
            ShareView::of_record(&record, now_unix),
        )),
    }
}

/// Prepares the share of a just completed workout when the connection has `auto_share` on.
/// Nothing here may fail the completion, so every problem means "do not share".
pub async fn prepare_auto_share(
    repository: &(impl StravaRepository + StravaShareRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    workout_id: &str,
    utc_offset_minutes: i32,
    now_unix: i64,
) -> Option<PreparedShare> {
    let settings = load_settings(repository, strava, user_id).await.ok()?;
    if !(settings.connected && settings.sharing.auto_share) {
        return None;
    }
    prepare_share(
        repository,
        strava,
        user_id,
        workout_id,
        utc_offset_minutes,
        now_unix,
    )
    .await
    .ok()
}

/// Posts the prepared activity and records the result.
pub async fn run_share(
    repository: &(impl StravaRepository + StravaShareRepository + ?Sized),
    strava: &StravaRuntime,
    prepared: PreparedShare,
    now_unix: i64,
) -> Result<ShareView, PersistenceError> {
    let PreparedShare {
        user_id,
        workout_id,
        activity,
    } = prepared;
    let outcome = post_activity(repository, strava, &user_id, &activity, now_unix).await;
    match outcome {
        Ok(strava_activity_id) => {
            repository
                .mark_strava_share_shared(&workout_id, strava_activity_id)
                .await?;
            Ok(ShareView::shared(strava_activity_id))
        }
        Err(failure) => {
            if failure == ShareFailure::ReconnectRequired {
                repository.clear_strava_tokens(&user_id).await?;
            }
            repository
                .mark_strava_share_failed(&workout_id, failure.code())
                .await?;
            Ok(ShareView::failed(failure))
        }
    }
}

pub async fn share_workout(
    repository: &(impl StravaRepository + StravaShareRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    workout_id: &str,
    utc_offset_minutes: i32,
    now_unix: i64,
) -> Result<ShareView, StravaShareError> {
    let prepared = prepare_share(
        repository,
        strava,
        user_id,
        workout_id,
        utc_offset_minutes,
        now_unix,
    )
    .await?;
    Ok(run_share(repository, strava, prepared, now_unix).await?)
}

/// The share state to show on a workout, or `None` for a user without a Strava connection.
pub async fn share_view(
    repository: &(impl StravaRepository + StravaShareRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    workout_id: &str,
    now_unix: i64,
) -> Result<Option<ShareView>, StravaShareError> {
    let settings = match load_settings(repository, strava, user_id).await {
        Ok(settings) => settings,
        Err(StravaError::Disabled) => return Ok(None),
        Err(StravaError::Persistence(error)) => return Err(error.into()),
        Err(StravaError::Validation(_) | StravaError::Internal) => {
            return Err(StravaShareError::Internal);
        }
    };
    if !settings.connected {
        return Ok(None);
    }
    let record = repository.fetch_strava_share(workout_id, user_id).await?;
    Ok(Some(record.map_or(ShareView::NOT_SHARED, |record| {
        ShareView::of_record(&record, now_unix)
    })))
}

/// The view of a share that was just claimed.
#[must_use]
pub fn pending_view() -> ShareView {
    ShareView::PENDING
}

async fn post_activity(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    activity: &NewActivity,
    now_unix: i64,
) -> Result<i64, ShareFailure> {
    let client = strava.client().ok_or(ShareFailure::Unavailable)?;
    let token = access_token_for(repository, strava, user_id, now_unix)
        .await
        .map_err(failure_of_token)?;
    match client.create_activity(&token, activity).await {
        Err(ActivityError::Unauthorized) => {
            let token = refreshed_access_token_for(repository, strava, user_id, now_unix)
                .await
                .map_err(failure_of_token)?;
            client
                .create_activity(&token, activity)
                .await
                .map_err(failure_of_activity)
        }
        other => other.map_err(failure_of_activity),
    }
}

fn failure_of_token(error: StravaTokenError) -> ShareFailure {
    match error {
        StravaTokenError::NotConnected | StravaTokenError::ReconnectRequired => {
            ShareFailure::ReconnectRequired
        }
        StravaTokenError::Disabled | StravaTokenError::Unavailable | StravaTokenError::Internal => {
            ShareFailure::Unavailable
        }
    }
}

fn failure_of_activity(error: ActivityError) -> ShareFailure {
    match error {
        ActivityError::Unauthorized => ShareFailure::ReconnectRequired,
        ActivityError::RateLimited => ShareFailure::RateLimited,
        ActivityError::Rejected => ShareFailure::Rejected,
        ActivityError::Unavailable => ShareFailure::Unavailable,
    }
}

fn activity_of(
    source: StravaShareSource,
    include_gym_name: bool,
) -> Result<NewActivity, StravaShareError> {
    if !source.completed {
        return Err(StravaShareError::NotCompleted);
    }
    let (Some(start_date_local), Some(elapsed_seconds)) =
        (source.start_date_local.clone(), source.elapsed_seconds)
    else {
        return Err(StravaShareError::MissingStartTime);
    };
    Ok(NewActivity {
        name: activity_name(
            &source.training_plan_name,
            source.gym_name.as_deref(),
            include_gym_name,
        ),
        start_date_local,
        elapsed_seconds,
        description: describe_workout(&digest_of(source)),
    })
}

fn digest_of(source: StravaShareSource) -> WorkoutDigest {
    WorkoutDigest {
        exercises: source
            .exercises
            .into_iter()
            .map(|exercise| ExerciseDigest {
                name: exercise.name,
                skipped: exercise.skipped,
                timed: exercise.timed,
                per_side_load: exercise.per_side_load,
                sets: exercise
                    .sets
                    .into_iter()
                    .map(|set| SetDigest {
                        set_index: set.set_index,
                        side: match set.set_side.as_str() {
                            "LEFT" => SetSide::Left,
                            "RIGHT" => SetSide::Right,
                            _ => SetSide::Bilateral,
                        },
                        repetitions: set.repetition_value,
                        load: set.load_display_value,
                        load_unit: set.load_display_unit,
                    })
                    .collect(),
            })
            .collect(),
    }
}
