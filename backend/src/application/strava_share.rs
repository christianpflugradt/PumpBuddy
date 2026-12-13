use crate::persistence::{
    PersistenceError, StravaRepository, StravaShareClaim, StravaShareRecord, StravaShareRepository,
    StravaShareSource, StravaShareSourceExercise, StravaShareStatus,
};
use crate::strava::{
    ActivityError, BoxFuture, ExerciseDigest, NewActivity, NewUpload, SetDigest, SetSide,
    StravaRuntime, UploadExerciseInput, UploadProgress, UploadSetInput, UploadWorkoutInput,
    WorkoutDigest, activity_name, build_upload_file, describe_workout, resolve_exercise,
    resolve_variant, upload_description,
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
    UnmappedExercises,
}

impl ShareFailure {
    fn code(self) -> &'static str {
        match self {
            Self::ReconnectRequired => "RECONNECT_REQUIRED",
            Self::RateLimited => "RATE_LIMITED",
            Self::Unavailable => "UNAVAILABLE",
            Self::Rejected => "REJECTED",
            Self::Stalled => "STALLED",
            Self::UnmappedExercises => "UNMAPPED_EXERCISES",
        }
    }

    fn from_code(code: Option<&str>) -> Self {
        [
            Self::ReconnectRequired,
            Self::RateLimited,
            Self::Rejected,
            Self::Stalled,
            Self::UnmappedExercises,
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

/// What a claimed share sends to Strava.
#[derive(Debug)]
enum SharePayload {
    Activity(NewActivity),
    Upload(NewUpload),
    /// A processed exercise has no Strava exercise type, so nothing is sent.
    Unmapped,
    /// The share already has an upload at Strava; only its progress is read.
    Resume(i64),
}

/// A claimed `PENDING` share that is ready to be sent.
#[derive(Debug)]
pub struct PreparedShare {
    user_id: String,
    workout_id: String,
    payload: SharePayload,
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
    let payload = if settings.sharing.share_exercises {
        upload_payload_of(
            &source,
            settings.sharing.include_gym_name,
            utc_offset_minutes,
            workout_id,
        )?
    } else {
        SharePayload::Activity(activity_of(&source, settings.sharing.include_gym_name)?)
    };

    match repository
        .claim_strava_share(workout_id, user_id, STALE_PENDING_SECONDS)
        .await?
    {
        StravaShareClaim::Claimed => Ok(PreparedShare {
            user_id: user_id.to_owned(),
            workout_id: workout_id.to_owned(),
            payload,
        }),
        StravaShareClaim::Existing(StravaShareRecord {
            status: StravaShareStatus::Pending,
            upload_id: Some(upload_id),
            ..
        }) => Ok(PreparedShare {
            user_id: user_id.to_owned(),
            workout_id: workout_id.to_owned(),
            payload: SharePayload::Resume(upload_id),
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

/// Sends the prepared share and records the result.
pub async fn run_share(
    repository: &(impl StravaRepository + StravaShareRepository + ?Sized),
    strava: &StravaRuntime,
    prepared: PreparedShare,
    now_unix: i64,
) -> Result<ShareView, PersistenceError> {
    let PreparedShare {
        user_id,
        workout_id,
        payload,
    } = prepared;
    let outcome = send_share(repository, strava, &user_id, &workout_id, payload, now_unix).await;
    match outcome {
        Ok(Sent::Shared(strava_activity_id)) => {
            repository
                .mark_strava_share_shared(&workout_id, strava_activity_id)
                .await?;
            Ok(ShareView::shared(strava_activity_id))
        }
        Ok(Sent::Processing) => Ok(ShareView::PENDING),
        Err(Stop::Persistence(error)) => Err(error),
        Err(Stop::Failed(failure)) => {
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

enum Sent {
    Shared(i64),
    /// Strava still processes the upload; the share stays `PENDING`.
    Processing,
}

enum Stop {
    Failed(ShareFailure),
    Persistence(PersistenceError),
}

impl From<ShareFailure> for Stop {
    fn from(failure: ShareFailure) -> Self {
        Self::Failed(failure)
    }
}

impl From<PersistenceError> for Stop {
    fn from(error: PersistenceError) -> Self {
        Self::Persistence(error)
    }
}

async fn send_share(
    repository: &(impl StravaRepository + StravaShareRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    workout_id: &str,
    payload: SharePayload,
    now_unix: i64,
) -> Result<Sent, Stop> {
    let client = strava.client().ok_or(ShareFailure::Unavailable)?;
    match payload {
        SharePayload::Unmapped => Err(ShareFailure::UnmappedExercises.into()),
        SharePayload::Activity(activity) => {
            let id = authorized(repository, strava, user_id, now_unix, |token| {
                let activity = &activity;
                Box::pin(async move { client.create_activity(&token, activity).await })
            })
            .await?;
            Ok(Sent::Shared(id))
        }
        SharePayload::Upload(upload) => {
            let receipt = authorized(repository, strava, user_id, now_unix, |token| {
                let upload = &upload;
                Box::pin(async move { client.upload_activity(&token, upload).await })
            })
            .await?;
            repository
                .mark_strava_share_uploading(workout_id, receipt.upload_id)
                .await?;
            await_upload(
                repository,
                strava,
                user_id,
                now_unix,
                receipt.upload_id,
                receipt.progress,
            )
            .await
        }
        SharePayload::Resume(upload_id) => {
            let progress = authorized(repository, strava, user_id, now_unix, |token| {
                Box::pin(async move { client.upload_progress(&token, upload_id).await })
            })
            .await?;
            await_upload(repository, strava, user_id, now_unix, upload_id, progress).await
        }
    }
}

/// Polls the upload until Strava is done or the request has waited long enough.
async fn await_upload(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    now_unix: i64,
    upload_id: i64,
    first: UploadProgress,
) -> Result<Sent, Stop> {
    let client = strava.client().ok_or(ShareFailure::Unavailable)?;
    let polling = strava.upload_polling();
    let mut progress = first;
    let mut remaining = polling.attempts;
    loop {
        match progress {
            UploadProgress::Ready(id) | UploadProgress::Duplicate(id) => {
                return Ok(Sent::Shared(id));
            }
            UploadProgress::Rejected => return Err(ShareFailure::Rejected.into()),
            UploadProgress::Processing => {}
        }
        if remaining == 0 {
            return Ok(Sent::Processing);
        }
        remaining -= 1;
        tokio::time::sleep(polling.interval).await;
        progress = authorized(repository, strava, user_id, now_unix, |token| {
            Box::pin(async move { client.upload_progress(&token, upload_id).await })
        })
        .await?;
    }
}

/// Calls Strava with the access token and, when Strava refuses it, once more with a refreshed one.
async fn authorized<'c, T>(
    repository: &(impl StravaRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    now_unix: i64,
    call: impl Fn(String) -> BoxFuture<'c, Result<T, ActivityError>>,
) -> Result<T, ShareFailure> {
    let token = access_token_for(repository, strava, user_id, now_unix)
        .await
        .map_err(failure_of_token)?;
    match call(token).await {
        Err(ActivityError::Unauthorized) => {
            let token = refreshed_access_token_for(repository, strava, user_id, now_unix)
                .await
                .map_err(failure_of_token)?;
            call(token).await.map_err(failure_of_activity)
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

struct StartedWorkout<'a> {
    start_date_local: &'a str,
    start_time_utc: &'a str,
    elapsed_seconds: i64,
}

fn started_workout(source: &StravaShareSource) -> Result<StartedWorkout<'_>, StravaShareError> {
    if !source.completed {
        return Err(StravaShareError::NotCompleted);
    }
    match (
        source.start_date_local.as_deref(),
        source.start_time_utc.as_deref(),
        source.elapsed_seconds,
    ) {
        (Some(start_date_local), Some(start_time_utc), Some(elapsed_seconds)) => {
            Ok(StartedWorkout {
                start_date_local,
                start_time_utc,
                elapsed_seconds,
            })
        }
        _ => Err(StravaShareError::MissingStartTime),
    }
}

fn name_of(source: &StravaShareSource, include_gym_name: bool) -> String {
    activity_name(
        &source.training_plan_name,
        source.gym_name.as_deref(),
        include_gym_name,
    )
}

fn activity_of(
    source: &StravaShareSource,
    include_gym_name: bool,
) -> Result<NewActivity, StravaShareError> {
    let started = started_workout(source)?;
    Ok(NewActivity {
        name: name_of(source, include_gym_name),
        start_date_local: started.start_date_local.to_owned(),
        elapsed_seconds: started.elapsed_seconds,
        description: describe_workout(&digest_of(source)),
    })
}

fn upload_payload_of(
    source: &StravaShareSource,
    include_gym_name: bool,
    utc_offset_minutes: i32,
    workout_id: &str,
) -> Result<SharePayload, StravaShareError> {
    let started = started_workout(source)?;
    let workout = UploadWorkoutInput {
        start_time: started.start_time_utc.to_owned(),
        utc_offset_seconds: utc_offset_minutes * 60,
        elapsed_seconds: started.elapsed_seconds,
        exercises: source.exercises.iter().map(upload_exercise_of).collect(),
    };
    Ok(match build_upload_file(&workout) {
        Ok(file) => SharePayload::Upload(NewUpload {
            name: name_of(source, include_gym_name),
            description: upload_description(),
            external_id: format!("pumpbuddy-{workout_id}"),
            file,
        }),
        Err(_) => SharePayload::Unmapped,
    })
}

/// The type of the selected variant, which falls back to the type of the exercise;
/// without a selected variant (free mode) it is the type of the exercise.
fn upload_exercise_of(exercise: &StravaShareSourceExercise) -> UploadExerciseInput {
    let exercise_type =
        resolve_exercise(&exercise.name, exercise.exercise_manual_type.as_deref()).effective_type;
    let effective_type = match &exercise.variant_name {
        Some(variant_name) => {
            resolve_variant(
                variant_name,
                exercise.variant_manual_type.as_deref(),
                exercise_type.as_deref(),
            )
            .effective_type
        }
        None => exercise_type,
    };
    UploadExerciseInput {
        exercise_type: effective_type,
        skipped: exercise.skipped,
        timed: exercise.timed,
        per_side_load: exercise.per_side_load,
        sets: exercise
            .sets
            .iter()
            .map(|set| UploadSetInput {
                completed_at_micros: set.completed_at_micros,
                set_index: set.set_index,
                side: side_of(&set.set_side),
                value: set.repetition_value,
                load_kg: set.load_canonical_kg,
            })
            .collect(),
    }
}

fn side_of(set_side: &str) -> SetSide {
    match set_side {
        "LEFT" => SetSide::Left,
        "RIGHT" => SetSide::Right,
        _ => SetSide::Bilateral,
    }
}

fn digest_of(source: &StravaShareSource) -> WorkoutDigest {
    WorkoutDigest {
        exercises: source
            .exercises
            .iter()
            .map(|exercise| ExerciseDigest {
                name: exercise.name.clone(),
                skipped: exercise.skipped,
                timed: exercise.timed,
                per_side_load: exercise.per_side_load,
                sets: exercise
                    .sets
                    .iter()
                    .map(|set| SetDigest {
                        set_index: set.set_index,
                        side: side_of(&set.set_side),
                        repetitions: set.repetition_value,
                        load: set.load_display_value,
                        load_unit: set.load_display_unit.clone(),
                    })
                    .collect(),
            })
            .collect(),
    }
}
