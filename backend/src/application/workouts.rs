use super::logging;
use crate::{
    domain::{
        ActiveWorkout, ActiveWorkoutExercise, ActiveWorkoutNextSetHint, ActiveWorkoutSet,
        CompletedActiveWorkoutSet, ConfiguredGymTrainingPlanExerciseVariantOption, NewWorkout,
        NewWorkoutExercise, NewWorkoutSet, WorkoutDetail, WorkoutDetailCompletionStats,
        WorkoutExercisesPerformanceGroup, WorkoutHistorySummary, WorkoutProgressEntry,
        WorkoutSummary,
    },
    persistence::{
        ActiveWorkoutExerciseReadModel, ActiveWorkoutReadModel, DomainRepository,
        HistoricalSuggestionCandidate, HistoricalSuggestionQuery, HistoricalSuggestionQueryScope,
        NoLoadPriorRepetitionQuery, PersistenceError, RepsProgressionHistoryQuery,
        StationLoadRepository, TrainingPlanRepository, WorkoutDetailReadModel, WorkoutRepository,
        WorkoutSummaryReadModel,
    },
    workout_metrics, workout_progression,
    workout_suggestion_logic::{
        self, HistoricalProgressionSample, SuggestedSetInput, snap_to_profile_load,
    },
};
use std::collections::{HashMap, HashSet};

const PROFILE_LOAD_MATCH_TOLERANCE_KG: f64 = 0.01;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MissingExerciseRealizability {
    pub training_plan_exercise_id: String,
    pub exercise_name: String,
    pub exercise_position: i32,
    pub reason: String,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ActiveWorkoutSetDraft {
    pub load_value: Option<f64>,
    pub repetition_value: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActiveWorkoutStartCommand {
    pub training_plan_id: String,
    pub gym_id: Option<String>,
    pub started_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ActiveWorkoutAdvanceCommand {
    pub current_exercise_position: i32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActiveWorkoutOptionSelectionCommand {
    pub training_plan_exercise_variant_id: String,
    pub selected_station_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActiveWorkoutSkipCommand {
    pub skipped_at: String,
    pub current_exercise_position: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ActiveWorkoutReopenCommand {
    pub current_exercise_position: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ActiveWorkoutPostponeCommand {
    pub current_exercise_position: i32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActiveWorkoutCompletionCommand {
    pub completed_at: String,
}

#[derive(Debug, Clone)]
struct ConfiguredGymVariantMetadata {
    variant_id: String,
    station_id: Option<String>,
    load_input_mode: String,
    set_tracking_mode: String,
    repetition_kind: String,
}

#[derive(Debug)]
struct ConfiguredGymVariantContext {
    gym_id: String,
    options_by_exercise_and_option: HashMap<(String, String), Vec<ConfiguredGymVariantMetadata>>,
}

#[derive(Debug)]
pub enum WorkoutValidationError {
    Validation(String),
    NotFound(String),
    ConfiguredGymStartBlocked {
        message: String,
        selected_gym_id: String,
        missing_exercises: Vec<MissingExerciseRealizability>,
    },
    Internal,
    Persistence(PersistenceError),
}

pub(crate) async fn fetch_workout_history(
    repository: &(impl WorkoutRepository + ?Sized),
    user_id: &str,
) -> Result<Vec<WorkoutHistorySummary>, WorkoutValidationError> {
    repository
        .fetch_workout_history_for_user(user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)
}

pub(crate) async fn fetch_workout_progress(
    repository: &(impl WorkoutRepository + ?Sized),
    user_id: &str,
) -> Result<Vec<WorkoutProgressEntry>, WorkoutValidationError> {
    let entries = repository
        .fetch_workout_progress_read_models_for_user(user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    Ok(entries
        .into_iter()
        .map(|entry| WorkoutProgressEntry {
            id: entry.id,
            training_plan_name: entry.training_plan_name,
            completed_at: entry.completed_at,
            workout_progress: workout_progression::compute_workout_progress(
                &entry.exercise_scores_by_id,
                &entry.baseline_by_exercise_id,
            ),
        })
        .collect())
}

pub(crate) async fn fetch_workout_exercises_performance(
    repository: &(impl WorkoutRepository + ?Sized),
    user_id: &str,
) -> Result<Vec<WorkoutExercisesPerformanceGroup>, WorkoutValidationError> {
    let samples = repository
        .fetch_in_window_exercise_performance_samples_for_user(user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    if samples.is_empty() {
        return Ok(Vec::new());
    }

    let variant_ids = workout_metrics::variant_ids_for_performance_samples(&samples);
    let strength_sample_rows = repository
        .fetch_strength_sample_rows_12m_for_user(user_id, &variant_ids)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    let exercise_ids_for_first_sets =
        workout_metrics::last_performed_workout_exercise_ids(&samples);
    let first_sets_by_exercise_id = repository
        .fetch_first_set_summaries_for_user(user_id, &exercise_ids_for_first_sets)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    Ok(workout_metrics::build_workout_exercises_performance_groups(
        &samples,
        &first_sets_by_exercise_id,
        &strength_sample_rows,
    ))
}

pub(crate) async fn fetch_workout_summary(
    repository: &(impl WorkoutRepository + ?Sized),
    workout_id: &str,
    user_id: &str,
) -> Result<WorkoutSummary, WorkoutValidationError> {
    let maybe_summary = repository
        .fetch_workout_summary_read_model_for_user(workout_id, user_id)
        .await
        .map_err(|_| WorkoutValidationError::Internal)?;

    maybe_summary
        .map(assemble_workout_summary)
        .ok_or_else(|| WorkoutValidationError::NotFound("Workout not found".to_owned()))
}

pub(crate) async fn fetch_workout_detail(
    repository: &(impl WorkoutRepository + ?Sized),
    workout_id: &str,
    user_id: &str,
) -> Result<WorkoutDetail, WorkoutValidationError> {
    let maybe_detail = repository
        .fetch_workout_detail_read_model_for_user(workout_id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    maybe_detail
        .map(assemble_workout_detail)
        .ok_or_else(|| WorkoutValidationError::NotFound("Workout not found".to_owned()))
}

pub(crate) async fn create_workout(
    repository: &(impl TrainingPlanRepository + WorkoutRepository + ?Sized),
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<WorkoutSummary, WorkoutValidationError> {
    validate_exercises_match_training_plan(repository, new_workout, user_id).await?;

    let created = repository
        .create_workout_for_user(new_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    repository
        .fetch_workout_summary_read_model_for_user(&created.id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?
        .map(assemble_workout_summary)
        .ok_or(WorkoutValidationError::Internal)
}

pub(crate) async fn fetch_active_workout(
    repository: &(impl WorkoutRepository + ?Sized),
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    let read_model = repository
        .fetch_first_active_workout_read_model_for_user(user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?
        .ok_or_else(|| WorkoutValidationError::NotFound("No active workout found".to_owned()))?;
    assemble_active_workout(repository, read_model, user_id).await
}

pub(crate) async fn fetch_active_workout_by_id(
    repository: &(impl WorkoutRepository + ?Sized),
    workout_id: &str,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub async fn fetch_workout_summary_from_repository(
    repository: &DomainRepository,
    workout_id: &str,
    user_id: &str,
) -> Result<WorkoutSummary, WorkoutValidationError> {
    fetch_workout_summary(repository, workout_id, user_id).await
}

pub async fn fetch_active_workout_from_repository(
    repository: &DomainRepository,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    fetch_active_workout(repository, user_id).await
}

pub async fn fetch_active_workout_by_id_from_repository(
    repository: &DomainRepository,
    workout_id: &str,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    fetch_active_workout_by_id(repository, workout_id, user_id).await
}

pub(crate) async fn create_active_workout(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    command: ActiveWorkoutStartCommand,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    let mut new_workout = NewWorkout {
        training_plan_id: command.training_plan_id,
        gym_id: command.gym_id,
        started_at: Some(command.started_at),
        completed_at: None,
        current_exercise_position: Some(1),
        exercises: Vec::new(),
    };
    let total_exercise_count =
        fetch_training_plan_exercise_count(repository, &new_workout.training_plan_id, user_id)
            .await?;
    new_workout.exercises =
        configured_gym_default_exercises_for_start(repository, &new_workout, user_id).await?;
    validate_active_workout_start(repository, &new_workout, total_exercise_count, user_id).await?;

    repository
        .create_active_workout_for_user(&new_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout(repository, user_id).await
}

pub(crate) async fn update_active_workout(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    command: ActiveWorkoutAdvanceCommand,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    validate_exercise_position(command.current_exercise_position)?;
    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    validate_forward_navigation(&active_workout, command.current_exercise_position)?;
    let current_exercise = active_workout_exercise_at_position(
        &active_workout,
        active_workout.current_exercise_position,
    )?;
    let command_workout = active_workout_exercise_transition_snapshot(
        &active_workout,
        command.current_exercise_position,
        vec![new_workout_exercise_from_active(
            current_exercise,
            current_exercise.completed_sets.clone(),
            false,
        )],
        None,
    )?;
    validate_active_workout_command_snapshot(
        repository,
        &active_workout,
        &command_workout,
        user_id,
    )
    .await?;

    repository
        .update_active_workout_for_user(workout_id, &command_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub(crate) async fn confirm_active_workout_set(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    exercise_position: i32,
    draft: ActiveWorkoutSetDraft,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    validate_exercise_position(exercise_position)?;
    validate_set_draft(draft)?;

    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    let exercise = active_workout_exercise_at_position(&active_workout, exercise_position)?;
    validate_current_exercise_position(&active_workout, exercise_position, "confirm a set")?;
    validate_confirmable_exercise(&active_workout, exercise)?;

    let canonical_load = canonical_confirmed_load(
        repository,
        &active_workout,
        exercise,
        draft.load_value,
        user_id,
    )
    .await?;
    let completed_sets = completed_sets_after_confirm(exercise, canonical_load, draft);
    let command_workout =
        active_workout_command_snapshot(&active_workout, exercise_position, completed_sets)?;
    validate_active_workout_command_snapshot(
        repository,
        &active_workout,
        &command_workout,
        user_id,
    )
    .await?;

    repository
        .update_active_workout_for_user(workout_id, &command_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub(crate) async fn delete_latest_active_workout_set(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    exercise_position: i32,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    validate_exercise_position(exercise_position)?;

    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    let exercise = active_workout_exercise_at_position(&active_workout, exercise_position)?;
    validate_current_exercise_position(
        &active_workout,
        exercise_position,
        "delete completed sets",
    )?;
    if exercise.completed_sets.is_empty() {
        return Err(WorkoutValidationError::NotFound(
            "Completed active workout set not found".to_owned(),
        ));
    }

    let completed_sets = completed_sets_after_latest_delete(exercise);
    let command_workout =
        active_workout_command_snapshot(&active_workout, exercise_position, completed_sets)?;
    validate_active_workout_command_snapshot(
        repository,
        &active_workout,
        &command_workout,
        user_id,
    )
    .await?;

    repository
        .update_active_workout_for_user(workout_id, &command_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub(crate) async fn select_active_workout_exercise_option(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    exercise_position: i32,
    command: ActiveWorkoutOptionSelectionCommand,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    validate_exercise_position(exercise_position)?;

    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    let exercise = active_workout_exercise_at_position(&active_workout, exercise_position)?;
    validate_option_selectable_exercise(&active_workout, exercise)?;
    let selected_metadata = selected_option_metadata_for_command(
        repository,
        &active_workout,
        exercise,
        &command,
        user_id,
    )
    .await?;

    let command_exercise = NewWorkoutExercise {
        training_plan_exercise_id: exercise.training_plan_exercise_id.clone(),
        position: exercise.position,
        selected_variant_id: Some(selected_metadata.variant_id),
        selected_station_id: selected_metadata.station_id,
        selected_training_plan_exercise_variant_id: Some(command.training_plan_exercise_variant_id),
        load_input_mode: Some(selected_metadata.load_input_mode),
        set_tracking_mode: Some(selected_metadata.set_tracking_mode),
        skipped_at: None,
        completed_at: None,
        sets: Vec::new(),
    };
    let command_workout = active_workout_exercise_transition_snapshot(
        &active_workout,
        active_workout.current_exercise_position,
        vec![command_exercise],
        None,
    )?;
    validate_active_workout_command_snapshot(
        repository,
        &active_workout,
        &command_workout,
        user_id,
    )
    .await?;

    repository
        .update_active_workout_for_user(workout_id, &command_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub(crate) async fn skip_active_workout_exercise(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    exercise_position: i32,
    command: ActiveWorkoutSkipCommand,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    validate_exercise_position(exercise_position)?;
    validate_exercise_position(command.current_exercise_position)?;

    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    validate_current_exercise_position(&active_workout, exercise_position, "be skipped")?;
    validate_skip_cursor(
        &active_workout,
        exercise_position,
        command.current_exercise_position,
    )?;

    let exercise = active_workout_exercise_at_position(&active_workout, exercise_position)?;
    if !exercise.completed_sets.is_empty() {
        return Err(WorkoutValidationError::Validation(
            "Completed exercises cannot be skipped".to_owned(),
        ));
    }

    let mut command_exercise = new_workout_exercise_from_active(exercise, Vec::new(), false);
    command_exercise.skipped_at = Some(command.skipped_at);
    command_exercise.completed_at = command_exercise.skipped_at.clone();
    let command_workout = active_workout_exercise_transition_snapshot(
        &active_workout,
        command.current_exercise_position,
        vec![command_exercise],
        None,
    )?;
    validate_active_workout_command_snapshot(
        repository,
        &active_workout,
        &command_workout,
        user_id,
    )
    .await?;

    repository
        .update_active_workout_for_user(workout_id, &command_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub(crate) async fn reopen_active_workout_exercise(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    command: ActiveWorkoutReopenCommand,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    validate_exercise_position(command.current_exercise_position)?;

    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    validate_backward_reopen(&active_workout, command.current_exercise_position)?;
    let target_exercise =
        active_workout_exercise_at_position(&active_workout, command.current_exercise_position)?;
    let command_workout = active_workout_exercise_transition_snapshot(
        &active_workout,
        command.current_exercise_position,
        vec![new_workout_exercise_from_active(
            target_exercise,
            target_exercise.completed_sets.clone(),
            true,
        )],
        None,
    )?;
    validate_active_workout_command_snapshot(
        repository,
        &active_workout,
        &command_workout,
        user_id,
    )
    .await?;

    repository
        .update_active_workout_for_user(workout_id, &command_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub(crate) async fn postpone_active_workout_exercise(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    command: ActiveWorkoutPostponeCommand,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    validate_exercise_position(command.current_exercise_position)?;

    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    let (current, next) = validate_postpone(&active_workout, command.current_exercise_position)?;

    repository
        .swap_active_workout_exercise_positions_for_user(workout_id, current, next, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_active_workout_for_command(repository, workout_id, user_id).await
}

pub(crate) async fn complete_active_workout(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + WorkoutRepository + ?Sized),
    workout_id: &str,
    command: ActiveWorkoutCompletionCommand,
    user_id: &str,
) -> Result<WorkoutSummary, WorkoutValidationError> {
    let active_workout = fetch_active_workout_for_command(repository, workout_id, user_id).await?;
    validate_completion_ready(&active_workout)?;
    let exercises = active_workout
        .exercises
        .iter()
        .filter(|exercise| !exercise.completed_sets.is_empty() || exercise.skipped_at.is_some())
        .map(|exercise| {
            let mut next =
                new_workout_exercise_from_active(exercise, exercise.completed_sets.clone(), false);
            if exercise.skipped_at.is_some() {
                next.completed_at.clone_from(&exercise.skipped_at);
            }
            next
        })
        .collect();
    let command_workout = active_workout_exercise_transition_snapshot(
        &active_workout,
        active_workout.current_exercise_position,
        exercises,
        Some(command.completed_at),
    )?;
    validate_active_workout_command_snapshot(
        repository,
        &active_workout,
        &command_workout,
        user_id,
    )
    .await?;

    repository
        .complete_active_workout_for_user(workout_id, &command_workout, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    fetch_workout_summary(repository, workout_id, user_id).await
}

pub(crate) async fn cancel_active_workout(
    repository: &(impl WorkoutRepository + ?Sized),
    workout_id: &str,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    repository
        .cancel_active_workout_for_user(workout_id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)
}

fn validate_exercise_position(exercise_position: i32) -> Result<(), WorkoutValidationError> {
    if exercise_position < 1 {
        return Err(WorkoutValidationError::Validation(
            "exercise_position must be at least 1".to_owned(),
        ));
    }

    Ok(())
}

fn validate_set_draft(draft: ActiveWorkoutSetDraft) -> Result<(), WorkoutValidationError> {
    if let Some(load_value) = draft.load_value
        && (!load_value.is_finite() || load_value < 0.0)
    {
        return Err(WorkoutValidationError::Validation(
            "set.load_value must be a non-negative finite number when provided".to_owned(),
        ));
    }

    if let Some(repetition_value) = draft.repetition_value
        && repetition_value < 1
    {
        return Err(WorkoutValidationError::Validation(
            "set.repetition_value must be greater than 0 when provided".to_owned(),
        ));
    }

    Ok(())
}

async fn fetch_active_workout_for_command(
    repository: &(impl WorkoutRepository + ?Sized),
    workout_id: &str,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    let read_model = repository
        .fetch_active_workout_read_model_for_user(workout_id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?
        .ok_or_else(|| WorkoutValidationError::NotFound("Active workout not found".to_owned()))?;
    assemble_active_workout(repository, read_model, user_id).await
}

fn assemble_workout_summary(read_model: WorkoutSummaryReadModel) -> WorkoutSummary {
    let workout_progress = workout_progression::compute_workout_progress(
        &read_model.exercise_scores_by_id,
        &read_model.baseline_by_exercise_id,
    );

    WorkoutSummary {
        id: read_model.id,
        training_plan_id: read_model.training_plan_id,
        training_plan_name: read_model.training_plan_name,
        gym_id: read_model.gym_id,
        gym_name: read_model.gym_name,
        started_at: read_model.started_at,
        completed_at: read_model.completed_at,
        exercise_count: read_model.exercise_count,
        completed_set_count: read_model.completed_set_count,
        average_duration_minutes: read_model.average_duration_minutes,
        workout_progress,
    }
}

fn assemble_workout_detail(read_model: WorkoutDetailReadModel) -> WorkoutDetail {
    let workout_progress = workout_progression::compute_workout_progress(
        &read_model.summary.exercise_scores_by_id,
        &read_model.summary.baseline_by_exercise_id,
    );

    WorkoutDetail {
        id: read_model.id,
        hero: read_model.hero,
        completion_stats: WorkoutDetailCompletionStats {
            exercise_count: read_model.summary.exercise_count,
            completed_set_count: read_model.summary.completed_set_count,
            average_duration_minutes: read_model.summary.average_duration_minutes,
            workout_progress,
        },
        exercises: read_model.exercises,
    }
}

async fn assemble_active_workout(
    repository: &(impl WorkoutRepository + ?Sized),
    read_model: ActiveWorkoutReadModel,
    user_id: &str,
) -> Result<ActiveWorkout, WorkoutValidationError> {
    let max_load_kg = repository
        .fetch_max_load_kg_preference_for_user(user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    let mut exercises = Vec::with_capacity(read_model.exercises.len());
    for exercise in &read_model.exercises {
        exercises.push(
            assemble_active_workout_exercise(
                repository,
                &read_model,
                exercise,
                user_id,
                max_load_kg,
            )
            .await?,
        );
    }

    Ok(ActiveWorkout {
        id: read_model.id,
        training_plan_id: read_model.training_plan_id,
        training_plan_name: read_model.training_plan_name,
        gym_id: read_model.gym_id,
        gym_name: read_model.gym_name,
        started_at: read_model.started_at,
        updated_at: read_model.updated_at,
        current_exercise_position: read_model.current_exercise_position,
        total_exercise_count: read_model.total_exercise_count,
        exercises,
    })
}

async fn assemble_active_workout_exercise(
    repository: &(impl WorkoutRepository + ?Sized),
    workout: &ActiveWorkoutReadModel,
    exercise: &ActiveWorkoutExerciseReadModel,
    user_id: &str,
    max_load_kg: f64,
) -> Result<ActiveWorkoutExercise, WorkoutValidationError> {
    let next_set_plan = workout_suggestion_logic::derive_next_set_plan(
        exercise.set_tracking_mode.as_deref(),
        &exercise.completed_sets,
    );
    let idx = next_set_plan.set_index;
    let suggested_side = next_set_plan.set_side;
    let last_current = workout_suggestion_logic::derive_last_current(
        &exercise.completed_sets,
        exercise.selected_station_id.as_deref(),
        &exercise.repetition_kind,
    );

    let enough_data_for_load_progression = workout_progression::enough_data_for_load_progression();

    let from_rules = if workout_suggestion_logic::should_use_historical_suggestion_rules(
        &exercise.repetition_kind,
    ) {
        evaluate_historical_suggestion_rules(
            repository,
            HistoricalSuggestionRuleContext {
                user_id,
                current_workout_id: &workout.id,
                exercise_id: &exercise.exercise_id,
                selected_variant_id: exercise.selected_variant_id.as_deref(),
                selected_station_id: exercise.selected_station_id.as_deref(),
                requested_set_side: &suggested_side,
                idx,
                last_current: last_current.clone(),
                repetition_kind: &exercise.repetition_kind,
            },
        )
        .await?
    } else {
        last_current.clone()
    };

    let profile_loads = match exercise.selected_station_id.as_deref() {
        Some(station_id) => repository
            .fetch_station_profile_loads_for_user(station_id, user_id)
            .await
            .map_err(WorkoutValidationError::Persistence)?,
        None => Vec::new(),
    };
    let clamped_profile_loads = workout_suggestion_logic::clamp_profile_loads_to_max(
        &profile_loads,
        max_load_kg,
        exercise.load_input_mode.as_deref(),
    );
    let has_no_load_option_selection = exercise.selected_station_id.is_none()
        && exercise
            .selected_training_plan_exercise_variant_id
            .as_ref()
            .is_some();
    let no_load_prior_repetition_value = if has_no_load_option_selection {
        repository
            .fetch_latest_no_load_prior_repetition_value_for_user(NoLoadPriorRepetitionQuery {
                user_id: user_id.to_owned(),
                current_workout_id: workout.id.clone(),
                exercise_id: exercise.exercise_id.clone(),
                selected_variant_id: exercise.selected_variant_id.clone(),
                set_index: idx,
                repetition_kind: exercise.repetition_kind.clone(),
            })
            .await
            .map_err(WorkoutValidationError::Persistence)?
    } else {
        None
    };
    let previous_session = if workout_suggestion_logic::progression_rep_bounds(
        &exercise.repetition_kind,
        exercise.effective_guidance.rep_min,
        exercise.effective_guidance.rep_max,
    )
    .is_some()
    {
        repository
            .fetch_reps_progression_history_for_user(RepsProgressionHistoryQuery {
                user_id: user_id.to_owned(),
                current_workout_id: workout.id.clone(),
                exercise_id: exercise.exercise_id.clone(),
                selected_variant_id: exercise.selected_variant_id.clone(),
                selected_station_id: exercise.selected_station_id.clone(),
                requested_set_side: suggested_side.clone(),
                set_index: idx,
            })
            .await
            .map_err(WorkoutValidationError::Persistence)?
            .map(|sample| HistoricalProgressionSample {
                reps: sample.reps,
                load_value: sample.load_value,
                completed_at_unix_micros: sample.completed_at_unix_micros,
            })
    } else {
        None
    };
    let suggested_set = workout_suggestion_logic::build_suggested_set(SuggestedSetInput {
        repetition_kind: &exercise.repetition_kind,
        selected_station_id: exercise.selected_station_id.as_deref(),
        load_input_mode: exercise.load_input_mode.as_deref(),
        profile_loads: &clamped_profile_loads,
        from_rules,
        no_load_option_selection: has_no_load_option_selection,
        no_load_prior_repetition_value,
        enough_data_for_load_progression,
        rep_min: exercise.effective_guidance.rep_min,
        rep_max: exercise.effective_guidance.rep_max,
        previous_session,
        started_at_unix_micros: workout.started_at_unix_micros,
        set_index: idx,
        set_side: &suggested_side,
    });

    Ok(ActiveWorkoutExercise {
        training_plan_exercise_id: exercise.training_plan_exercise_id.clone(),
        position: exercise.position,
        exercise_name: exercise.exercise_name.clone(),
        selected_training_plan_exercise_variant_id: exercise
            .selected_training_plan_exercise_variant_id
            .clone(),
        selected_variant_id: exercise.selected_variant_id.clone(),
        selected_variant_name: exercise.selected_variant_name.clone(),
        repetition_kind: Some(exercise.repetition_kind.clone()),
        load_input_mode: exercise.load_input_mode.clone(),
        set_tracking_mode: exercise.set_tracking_mode.clone(),
        selected_station_id: exercise.selected_station_id.clone(),
        selected_station_name: exercise.selected_station_name.clone(),
        effective_guidance: exercise.effective_guidance.clone(),
        skipped_at: exercise.skipped_at.clone(),
        completed_at: exercise.completed_at.clone(),
        completed_sets: exercise.completed_sets.clone(),
        suggested_set,
        next_set: ActiveWorkoutNextSetHint {
            set_index: idx,
            set_side: suggested_side,
        },
    })
}

struct HistoricalSuggestionRuleContext<'a> {
    user_id: &'a str,
    current_workout_id: &'a str,
    exercise_id: &'a str,
    selected_variant_id: Option<&'a str>,
    selected_station_id: Option<&'a str>,
    requested_set_side: &'a str,
    idx: i32,
    last_current: Option<ActiveWorkoutSet>,
    repetition_kind: &'a str,
}

async fn evaluate_historical_suggestion_rules(
    repository: &(impl WorkoutRepository + ?Sized),
    context: HistoricalSuggestionRuleContext<'_>,
) -> Result<Option<ActiveWorkoutSet>, WorkoutValidationError> {
    let HistoricalSuggestionRuleContext {
        selected_variant_id,
        selected_station_id,
        requested_set_side,
        idx,
        ref last_current,
        ..
    } = context;

    if idx <= 0 {
        return Ok(context.last_current);
    }

    if selected_variant_id.is_none() {
        if requested_set_side == "RIGHT"
            && last_current
                .as_ref()
                .is_some_and(|set| set.set_side == "LEFT" && set.set_index == idx)
        {
            return Ok(context.last_current);
        }
        return Ok(context.last_current);
    }

    if let (Some(variant_id), Some(station_id)) = (selected_variant_id, selected_station_id) {
        let exact = fetch_latest_historical_suggestion(
            repository,
            &context,
            idx,
            HistoricalSuggestionQueryScope {
                variant_eq: Some(variant_id.to_owned()),
                station_eq: Some(station_id.to_owned()),
                set_side_eq: Some(requested_set_side.to_owned()),
                ..HistoricalSuggestionQueryScope::default()
            },
        )
        .await?;
        if exact.is_some() {
            return Ok(exact);
        }
    } else if let Some(variant_id) = selected_variant_id {
        let stationless_exact = fetch_latest_historical_suggestion(
            repository,
            &context,
            idx,
            HistoricalSuggestionQueryScope {
                variant_eq: Some(variant_id.to_owned()),
                station_is_null_only: true,
                set_side_eq: Some(requested_set_side.to_owned()),
                ..HistoricalSuggestionQueryScope::default()
            },
        )
        .await?;
        if stationless_exact.is_some() {
            return Ok(stationless_exact);
        }
    }

    if requested_set_side == "RIGHT"
        && last_current
            .as_ref()
            .is_some_and(|set| set.set_side == "LEFT" && set.set_index == idx)
    {
        return Ok(context.last_current);
    }
    if last_current.is_some() {
        return Ok(context.last_current);
    }

    if idx != 1 || requested_set_side == "RIGHT" {
        return Ok(None);
    }

    if let (Some(variant_id), Some(station_id)) = (selected_variant_id, selected_station_id) {
        let rule_2 = fetch_latest_historical_suggestion(
            repository,
            &context,
            1,
            HistoricalSuggestionQueryScope {
                variant_eq: Some(variant_id.to_owned()),
                station_ne: Some(station_id.to_owned()),
                set_side_eq: Some(requested_set_side.to_owned()),
                ..HistoricalSuggestionQueryScope::default()
            },
        )
        .await?;
        if rule_2.is_some() {
            return Ok(rule_2);
        }
    }

    if let Some(variant_id) = selected_variant_id {
        let rule_3 = fetch_latest_historical_suggestion(
            repository,
            &context,
            1,
            HistoricalSuggestionQueryScope {
                variant_eq: Some(variant_id.to_owned()),
                set_side_eq: Some(requested_set_side.to_owned()),
                ..HistoricalSuggestionQueryScope::default()
            },
        )
        .await?;
        if rule_3.is_some() {
            return Ok(rule_3);
        }
    }

    if let (Some(variant_id), Some(station_id)) = (selected_variant_id, selected_station_id) {
        let rule_4 = fetch_latest_historical_suggestion(
            repository,
            &context,
            1,
            HistoricalSuggestionQueryScope {
                variant_ne: Some(variant_id.to_owned()),
                station_eq: Some(station_id.to_owned()),
                set_side_eq: Some(requested_set_side.to_owned()),
                ..HistoricalSuggestionQueryScope::default()
            },
        )
        .await?;
        if rule_4.is_some() {
            return Ok(rule_4);
        }
    }

    if let (Some(variant_id), Some(station_id)) = (selected_variant_id, selected_station_id) {
        let rule_5 = fetch_latest_historical_suggestion(
            repository,
            &context,
            1,
            HistoricalSuggestionQueryScope {
                variant_ne: Some(variant_id.to_owned()),
                station_ne: Some(station_id.to_owned()),
                set_side_eq: Some(requested_set_side.to_owned()),
                ..HistoricalSuggestionQueryScope::default()
            },
        )
        .await?;
        if rule_5.is_some() {
            return Ok(rule_5);
        }
    }

    fetch_latest_historical_suggestion(
        repository,
        &context,
        1,
        HistoricalSuggestionQueryScope {
            set_side_eq: Some(requested_set_side.to_owned()),
            ..HistoricalSuggestionQueryScope::default()
        },
    )
    .await
}

async fn fetch_latest_historical_suggestion(
    repository: &(impl WorkoutRepository + ?Sized),
    context: &HistoricalSuggestionRuleContext<'_>,
    set_index: i32,
    scope: HistoricalSuggestionQueryScope,
) -> Result<Option<ActiveWorkoutSet>, WorkoutValidationError> {
    let candidate = repository
        .fetch_latest_historical_suggestion_for_user(HistoricalSuggestionQuery {
            user_id: context.user_id.to_owned(),
            current_workout_id: context.current_workout_id.to_owned(),
            exercise_id: context.exercise_id.to_owned(),
            set_index,
            allow_null_load: context.selected_station_id.is_none(),
            repetition_kind: context.repetition_kind.to_owned(),
            scope,
        })
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    Ok(candidate.map(historical_candidate_to_set))
}

fn historical_candidate_to_set(candidate: HistoricalSuggestionCandidate) -> ActiveWorkoutSet {
    ActiveWorkoutSet {
        set_index: candidate.set_index,
        set_side: candidate.set_side,
        load_value: candidate
            .load_value
            .unwrap_or(workout_suggestion_logic::FREE_MODE_DEFAULT_LOAD_KG),
        repetition_value: candidate.repetition_value,
    }
}

fn active_workout_exercise_at_position(
    active_workout: &ActiveWorkout,
    exercise_position: i32,
) -> Result<&ActiveWorkoutExercise, WorkoutValidationError> {
    active_workout
        .exercises
        .iter()
        .find(|exercise| exercise.position == exercise_position)
        .ok_or_else(|| {
            WorkoutValidationError::NotFound("Active workout exercise not found".to_owned())
        })
}

async fn fetch_training_plan_exercise_count(
    repository: &(impl TrainingPlanRepository + ?Sized),
    training_plan_id: &str,
    user_id: &str,
) -> Result<i32, WorkoutValidationError> {
    let expected_count = repository
        .fetch_training_plan_exercise_count_for_user(training_plan_id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    if expected_count == 0 {
        return Err(WorkoutValidationError::Validation(
            "Selected training plan has no exercises".to_owned(),
        ));
    }

    i32::try_from(expected_count).map_err(|_| {
        WorkoutValidationError::Validation(
            "Selected training plan exercise count is too large".to_owned(),
        )
    })
}

async fn configured_gym_default_exercises_for_start(
    repository: &(impl TrainingPlanRepository + ?Sized),
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<Vec<NewWorkoutExercise>, WorkoutValidationError> {
    let Some(gym_id) = derived_configured_gym_id(new_workout.gym_id.as_deref()) else {
        return Ok(Vec::new());
    };

    let mut options = repository
        .fetch_training_plan_exercise_variant_summaries_for_user(
            &new_workout.training_plan_id,
            gym_id,
            user_id,
        )
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    options.sort_by(|left, right| {
        left.exercise_position
            .cmp(&right.exercise_position)
            .then_with(|| {
                left.fallback_selection_rank
                    .cmp(&right.fallback_selection_rank)
            })
            .then_with(|| left.id.cmp(&right.id))
            .then_with(|| left.station_id.cmp(&right.station_id))
    });

    let mut seen_exercises = HashSet::new();
    Ok(options
        .into_iter()
        .filter(|option| seen_exercises.insert(option.training_plan_exercise_id.clone()))
        .map(|option| NewWorkoutExercise {
            training_plan_exercise_id: option.training_plan_exercise_id,
            position: option.exercise_position,
            selected_variant_id: Some(option.variant_id),
            selected_station_id: option.station_id,
            selected_training_plan_exercise_variant_id: Some(option.id),
            load_input_mode: Some(option.load_input_mode),
            set_tracking_mode: Some(option.set_tracking_mode),
            skipped_at: None,
            completed_at: None,
            sets: Vec::new(),
        })
        .collect())
}

fn validate_command_cursor(
    active_workout: &ActiveWorkout,
    current_exercise_position: i32,
) -> Result<(), WorkoutValidationError> {
    if current_exercise_position < 1 {
        return Err(WorkoutValidationError::Validation(
            "current_exercise_position must be at least 1".to_owned(),
        ));
    }

    if current_exercise_position > active_workout.total_exercise_count {
        return Err(WorkoutValidationError::Validation(
            "current_exercise_position must not exceed total_exercise_count".to_owned(),
        ));
    }

    Ok(())
}

fn validate_current_exercise_position(
    active_workout: &ActiveWorkout,
    exercise_position: i32,
    action: &str,
) -> Result<(), WorkoutValidationError> {
    if exercise_position != active_workout.current_exercise_position {
        return Err(WorkoutValidationError::Validation(format!(
            "Only the current exercise can {action}"
        )));
    }

    Ok(())
}

fn validate_skip_cursor(
    active_workout: &ActiveWorkout,
    exercise_position: i32,
    requested_position: i32,
) -> Result<(), WorkoutValidationError> {
    validate_command_cursor(active_workout, requested_position)?;

    let expected_position = if exercise_position < active_workout.total_exercise_count {
        exercise_position + 1
    } else {
        exercise_position
    };
    if requested_position != expected_position {
        return Err(WorkoutValidationError::Validation(
            "current_exercise_position must move to the next exercise after skip".to_owned(),
        ));
    }

    Ok(())
}

fn validate_forward_navigation(
    active_workout: &ActiveWorkout,
    requested_position: i32,
) -> Result<(), WorkoutValidationError> {
    validate_command_cursor(active_workout, requested_position)?;

    if requested_position != active_workout.current_exercise_position + 1 {
        return Err(WorkoutValidationError::Validation(
            "current_exercise_position must advance to the next exercise".to_owned(),
        ));
    }

    let current_exercise = active_workout_exercise_at_position(
        active_workout,
        active_workout.current_exercise_position,
    )?;
    if current_exercise.completed_sets.is_empty() && current_exercise.skipped_at.is_none() {
        return Err(WorkoutValidationError::Validation(
            "Current exercise must have completed sets or skipped_at before advancing".to_owned(),
        ));
    }

    Ok(())
}

fn validate_backward_reopen(
    active_workout: &ActiveWorkout,
    requested_position: i32,
) -> Result<(), WorkoutValidationError> {
    validate_command_cursor(active_workout, requested_position)?;

    if requested_position + 1 != active_workout.current_exercise_position {
        return Err(WorkoutValidationError::Validation(
            "current_exercise_position must reopen the previous exercise".to_owned(),
        ));
    }

    let current_exercise = active_workout_exercise_at_position(
        active_workout,
        active_workout.current_exercise_position,
    )?;
    if !current_exercise.completed_sets.is_empty() || current_exercise.skipped_at.is_some() {
        return Err(WorkoutValidationError::Validation(
            "Current exercise must not have progress before reopening previous exercise".to_owned(),
        ));
    }

    let target_exercise = active_workout_exercise_at_position(active_workout, requested_position)?;
    if target_exercise.completed_sets.is_empty() && target_exercise.skipped_at.is_none() {
        return Err(WorkoutValidationError::Validation(
            "Previous exercise must have completed sets or skipped_at before reopening".to_owned(),
        ));
    }

    Ok(())
}

fn validate_postpone(
    active_workout: &ActiveWorkout,
    requested_position: i32,
) -> Result<(&ActiveWorkoutExercise, &ActiveWorkoutExercise), WorkoutValidationError> {
    validate_command_cursor(active_workout, requested_position)?;
    validate_current_exercise_position(active_workout, requested_position, "be postponed")?;

    let current = active_workout_exercise_at_position(active_workout, requested_position)?;
    if !current.completed_sets.is_empty() || current.skipped_at.is_some() {
        return Err(WorkoutValidationError::Persistence(
            PersistenceError::Conflict(
                "Current exercise must not have progress before it is postponed".to_owned(),
            ),
        ));
    }
    if requested_position >= active_workout.total_exercise_count {
        return Err(WorkoutValidationError::Persistence(
            PersistenceError::Conflict("The last exercise cannot be postponed".to_owned()),
        ));
    }

    let next = active_workout_exercise_at_position(active_workout, requested_position + 1)?;
    Ok((current, next))
}

fn validate_completion_ready(active_workout: &ActiveWorkout) -> Result<(), WorkoutValidationError> {
    if active_workout
        .exercises
        .iter()
        .any(|exercise| exercise.completed_sets.is_empty() && exercise.skipped_at.is_none())
    {
        return Err(WorkoutValidationError::Validation(
            "All exercises must be completed or skipped before completing workout".to_owned(),
        ));
    }

    Ok(())
}

fn validate_option_selectable_exercise(
    active_workout: &ActiveWorkout,
    exercise: &ActiveWorkoutExercise,
) -> Result<(), WorkoutValidationError> {
    if derived_configured_gym_id(active_workout.gym_id.as_deref()).is_none() {
        return Err(WorkoutValidationError::Validation(
            "Exercise options can be selected only in configured-gym mode".to_owned(),
        ));
    }

    if exercise.position != active_workout.current_exercise_position {
        return Err(WorkoutValidationError::Validation(
            "Only the current exercise option can be selected".to_owned(),
        ));
    }

    if !exercise.completed_sets.is_empty() || exercise.skipped_at.is_some() {
        return Err(WorkoutValidationError::Validation(
            "Exercise option cannot change after progress is recorded".to_owned(),
        ));
    }

    Ok(())
}

async fn selected_option_metadata_for_command(
    repository: &(impl TrainingPlanRepository + ?Sized),
    active_workout: &ActiveWorkout,
    exercise: &ActiveWorkoutExercise,
    command: &ActiveWorkoutOptionSelectionCommand,
    user_id: &str,
) -> Result<ConfiguredGymVariantMetadata, WorkoutValidationError> {
    let command_workout = NewWorkout {
        training_plan_id: active_workout.training_plan_id.clone(),
        gym_id: active_workout.gym_id.clone(),
        started_at: Some(active_workout.started_at.clone()),
        completed_at: None,
        current_exercise_position: Some(active_workout.current_exercise_position),
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: exercise.training_plan_exercise_id.clone(),
            position: exercise.position,
            selected_variant_id: None,
            selected_station_id: command.selected_station_id.clone(),
            selected_training_plan_exercise_variant_id: Some(
                command.training_plan_exercise_variant_id.clone(),
            ),
            load_input_mode: None,
            set_tracking_mode: None,
            skipped_at: None,
            completed_at: None,
            sets: Vec::new(),
        }],
    };
    let variant_context = fetch_configured_gym_variant_context_for_active_workout(
        repository,
        active_workout,
        &command_workout,
        user_id,
    )
    .await?
    .ok_or_else(|| {
        WorkoutValidationError::Validation(
            "Exercise options can be selected only in configured-gym mode".to_owned(),
        )
    })?;
    let key = (
        exercise.training_plan_exercise_id.clone(),
        command.training_plan_exercise_variant_id.clone(),
    );
    let expected_options = variant_context
        .options_by_exercise_and_option
        .get(&key)
        .ok_or_else(|| {
            WorkoutValidationError::Validation(
                "training_plan_exercise_variant_id must belong to the selected exercise".to_owned(),
            )
        })?;
    let selected_station_id = command.selected_station_id.as_deref();
    expected_options
        .iter()
        .find(|metadata| metadata.station_id.as_deref() == selected_station_id)
        .cloned()
        .ok_or_else(|| {
            WorkoutValidationError::Validation(
                "selected_station_id must match training_plan_exercise_variant_id".to_owned(),
            )
        })
}

fn validate_confirmable_exercise(
    active_workout: &ActiveWorkout,
    exercise: &ActiveWorkoutExercise,
) -> Result<(), WorkoutValidationError> {
    if derived_configured_gym_id(active_workout.gym_id.as_deref()).is_some()
        && trimmed(
            exercise
                .selected_training_plan_exercise_variant_id
                .as_deref(),
        )
        .is_none()
    {
        return Err(WorkoutValidationError::Validation(
            "Configured-gym exercise option must be selected before confirming a set".to_owned(),
        ));
    }

    Ok(())
}

async fn canonical_confirmed_load(
    repository: &(impl StationLoadRepository + ?Sized),
    active_workout: &ActiveWorkout,
    exercise: &ActiveWorkoutExercise,
    draft_load_value: Option<f64>,
    user_id: &str,
) -> Result<Option<f64>, WorkoutValidationError> {
    let no_load_configured_selection = exercise
        .selected_training_plan_exercise_variant_id
        .is_some()
        && exercise.selected_station_id.is_none();
    if no_load_configured_selection {
        return Ok(None);
    }

    let Some(input_load_value) = draft_load_value else {
        return Ok(None);
    };

    let input_mode = exercise.load_input_mode.as_deref().unwrap_or("TOTAL");
    let Some(station_id) = trimmed(exercise.selected_station_id.as_deref()) else {
        return Ok(Some(match input_mode {
            "PER_SIDE" => input_load_value * 2.0,
            _ => input_load_value,
        }));
    };
    let Some(gym_id) = derived_configured_gym_id(active_workout.gym_id.as_deref()) else {
        return Ok(Some(match input_mode {
            "PER_SIDE" => input_load_value * 2.0,
            _ => input_load_value,
        }));
    };

    let profile_loads = repository
        .fetch_station_profile_loads_for_user_and_gym(station_id, gym_id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;
    if profile_loads.is_empty() {
        return Err(WorkoutValidationError::Validation(
            "selected_station_id must reference a station with load profile values".to_owned(),
        ));
    }

    let snapped = snap_to_profile_load(&profile_loads, input_load_value).ok_or_else(|| {
        WorkoutValidationError::Validation("set.load_value must be a finite number".to_owned())
    })?;
    if (snapped - input_load_value).abs() > PROFILE_LOAD_MATCH_TOLERANCE_KG {
        return Err(WorkoutValidationError::Validation(
            "set.load_value must match selected station load profile values in configured-gym mode"
                .to_owned(),
        ));
    }

    Ok(Some(match input_mode {
        "PER_SIDE" => snapped * 2.0,
        _ => snapped,
    }))
}

fn completed_sets_after_confirm(
    exercise: &ActiveWorkoutExercise,
    canonical_load: Option<f64>,
    draft: ActiveWorkoutSetDraft,
) -> Vec<CompletedActiveWorkoutSet> {
    let mut completed_sets = exercise.completed_sets.clone();
    completed_sets.push(CompletedActiveWorkoutSet {
        set_index: exercise.next_set.set_index,
        set_side: exercise.next_set.set_side.clone(),
        load_value: canonical_load,
        repetition_value: draft.repetition_value,
    });
    sort_completed_sets(&mut completed_sets);
    completed_sets
}

fn completed_sets_after_latest_delete(
    exercise: &ActiveWorkoutExercise,
) -> Vec<CompletedActiveWorkoutSet> {
    let set_tracking_mode = exercise.set_tracking_mode.as_deref().unwrap_or("BILATERAL");
    if set_tracking_mode == "UNILATERAL" {
        let latest_set_index = exercise
            .completed_sets
            .iter()
            .map(|set| set.set_index)
            .max()
            .unwrap_or_default();
        return exercise
            .completed_sets
            .iter()
            .filter(|set| set.set_index != latest_set_index)
            .cloned()
            .collect();
    }

    let Some(latest) = exercise
        .completed_sets
        .iter()
        .max_by_key(|set| (set.set_index, set_side_sort_rank(&set.set_side)))
    else {
        return Vec::new();
    };
    let latest_key = (latest.set_index, latest.set_side.as_str());
    exercise
        .completed_sets
        .iter()
        .filter(|set| (set.set_index, set.set_side.as_str()) != latest_key)
        .cloned()
        .collect()
}

fn sort_completed_sets(completed_sets: &mut [CompletedActiveWorkoutSet]) {
    completed_sets.sort_by(|left, right| {
        left.set_index.cmp(&right.set_index).then_with(|| {
            set_side_sort_rank(&left.set_side).cmp(&set_side_sort_rank(&right.set_side))
        })
    });
}

fn set_side_sort_rank(side: &str) -> i32 {
    match side {
        "LEFT" => 0,
        "RIGHT" => 1,
        _ => 2,
    }
}

fn active_workout_command_snapshot(
    active_workout: &ActiveWorkout,
    target_exercise_position: i32,
    target_completed_sets: Vec<CompletedActiveWorkoutSet>,
) -> Result<NewWorkout, WorkoutValidationError> {
    let exercise = active_workout_exercise_at_position(active_workout, target_exercise_position)?;

    active_workout_exercise_transition_snapshot(
        active_workout,
        target_exercise_position,
        vec![new_workout_exercise_from_active(
            exercise,
            target_completed_sets,
            true,
        )],
        None,
    )
}

fn active_workout_exercise_transition_snapshot(
    active_workout: &ActiveWorkout,
    current_exercise_position: i32,
    exercises: Vec<NewWorkoutExercise>,
    completed_at: Option<String>,
) -> Result<NewWorkout, WorkoutValidationError> {
    let command_workout = NewWorkout {
        training_plan_id: active_workout.training_plan_id.clone(),
        gym_id: active_workout.gym_id.clone(),
        started_at: Some(active_workout.started_at.clone()),
        completed_at,
        current_exercise_position: Some(current_exercise_position),
        exercises,
    };
    command_workout
        .validate_mode_invariants()
        .map_err(WorkoutValidationError::Validation)?;
    Ok(command_workout)
}

fn new_workout_exercise_from_active(
    exercise: &ActiveWorkoutExercise,
    completed_sets: Vec<CompletedActiveWorkoutSet>,
    is_target: bool,
) -> NewWorkoutExercise {
    NewWorkoutExercise {
        training_plan_exercise_id: exercise.training_plan_exercise_id.clone(),
        position: exercise.position,
        selected_variant_id: exercise.selected_variant_id.clone(),
        selected_station_id: exercise.selected_station_id.clone(),
        selected_training_plan_exercise_variant_id: exercise
            .selected_training_plan_exercise_variant_id
            .clone(),
        load_input_mode: exercise.load_input_mode.clone(),
        set_tracking_mode: exercise.set_tracking_mode.clone(),
        skipped_at: if is_target {
            None
        } else {
            exercise.skipped_at.clone()
        },
        completed_at: if is_target {
            None
        } else {
            exercise.completed_at.clone()
        },
        sets: completed_sets
            .into_iter()
            .map(new_workout_set_from_completed)
            .collect(),
    }
}

fn new_workout_set_from_completed(set: CompletedActiveWorkoutSet) -> NewWorkoutSet {
    NewWorkoutSet {
        set_index: set.set_index,
        set_side: set.set_side,
        repetition_kind: None,
        repetition_value: set.repetition_value,
        load_display_value: set.load_value,
        load_display_unit: "kg".to_owned(),
        load_canonical_kg: set.load_value,
        completed_at: None,
    }
}

async fn validate_active_workout_command_snapshot(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + ?Sized),
    active_workout: &ActiveWorkout,
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    validate_active_workout_base_for_active_workout(
        repository,
        active_workout,
        new_workout,
        user_id,
    )
    .await?;
    let variant_context = fetch_configured_gym_variant_context_for_active_workout(
        repository,
        active_workout,
        new_workout,
        user_id,
    )
    .await?;
    validate_selected_variant_context(new_workout, variant_context.as_ref(), false)?;
    validate_active_workout_set_semantics(new_workout, variant_context.as_ref())?;
    validate_configured_gym_profile_loads(
        repository,
        new_workout,
        variant_context.as_ref(),
        user_id,
    )
    .await?;
    Ok(())
}

async fn validate_active_workout_base_for_active_workout(
    repository: &(impl TrainingPlanRepository + ?Sized),
    active_workout: &ActiveWorkout,
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    validate_exercises_match_active_workout_training_plan(
        repository,
        active_workout,
        new_workout,
        user_id,
    )
    .await?;

    let expected_count = repository
        .fetch_training_plan_exercise_count_for_active_workout_for_user(
            &new_workout.training_plan_id,
            &active_workout.id,
            user_id,
        )
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    if expected_count == 0 {
        return Err(WorkoutValidationError::Validation(
            "Selected training plan has no exercises".to_owned(),
        ));
    }

    if expected_count != i64::from(active_workout.total_exercise_count) {
        return Err(WorkoutValidationError::Validation(
            "total_exercise_count must match the selected training plan".to_owned(),
        ));
    }

    Ok(())
}

async fn validate_exercises_match_active_workout_training_plan(
    repository: &(impl TrainingPlanRepository + ?Sized),
    active_workout: &ActiveWorkout,
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    let valid_exercise_ids = repository
        .fetch_training_plan_exercise_ids_for_active_workout_for_user(
            &new_workout.training_plan_id,
            &active_workout.id,
            user_id,
        )
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    for exercise in &new_workout.exercises {
        if !valid_exercise_ids.contains(&exercise.training_plan_exercise_id) {
            return Err(WorkoutValidationError::Validation(
                "training_plan_exercise_id must belong to the selected training plan".to_owned(),
            ));
        }
    }

    Ok(())
}

pub(crate) async fn validate_exercises_match_training_plan(
    repository: &(impl TrainingPlanRepository + ?Sized),
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    let valid_exercise_ids = repository
        .fetch_training_plan_exercise_ids_for_user(&new_workout.training_plan_id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    if new_workout
        .exercises
        .iter()
        .any(|exercise| !valid_exercise_ids.contains(&exercise.training_plan_exercise_id))
    {
        return Err(WorkoutValidationError::Validation(
            "Each exercise must belong to the selected training plan".to_owned(),
        ));
    }

    Ok(())
}

#[cfg(test)]
pub(crate) async fn validate_active_workout(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + ?Sized),
    new_workout: &NewWorkout,
    total_exercise_count: i32,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    validate_active_workout_base(repository, new_workout, total_exercise_count, user_id).await?;
    let variant_context =
        fetch_configured_gym_variant_context(repository, new_workout, user_id).await?;
    validate_selected_variant_context(new_workout, variant_context.as_ref(), false)?;
    validate_active_workout_set_semantics(new_workout, variant_context.as_ref())?;
    validate_configured_gym_profile_loads(
        repository,
        new_workout,
        variant_context.as_ref(),
        user_id,
    )
    .await?;

    Ok(())
}

async fn validate_active_workout_base(
    repository: &(impl TrainingPlanRepository + ?Sized),
    new_workout: &NewWorkout,
    total_exercise_count: i32,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    validate_exercises_match_training_plan(repository, new_workout, user_id).await?;

    let expected_count = repository
        .fetch_training_plan_exercise_count_for_user(&new_workout.training_plan_id, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    if expected_count == 0 {
        return Err(WorkoutValidationError::Validation(
            "Selected training plan has no exercises".to_owned(),
        ));
    }

    if expected_count != i64::from(total_exercise_count) {
        return Err(WorkoutValidationError::Validation(
            "total_exercise_count must match the selected training plan".to_owned(),
        ));
    }

    Ok(())
}

#[cfg(test)]
fn validate_active_workout_set_sides(
    new_workout: &NewWorkout,
) -> Result<(), WorkoutValidationError> {
    validate_active_workout_set_semantics(new_workout, None)
}

fn validate_active_workout_set_semantics(
    new_workout: &NewWorkout,
    variant_context: Option<&ConfiguredGymVariantContext>,
) -> Result<(), WorkoutValidationError> {
    for exercise in &new_workout.exercises {
        let selected_metadata =
            variant_context.and_then(|context| selected_variant_metadata(context, exercise));
        let set_tracking_mode = selected_metadata
            .map(|metadata| metadata.set_tracking_mode.as_str())
            .or(exercise.set_tracking_mode.as_deref())
            .unwrap_or("BILATERAL");
        let mut seen_sets = HashSet::new();

        if let Some(metadata) = selected_metadata {
            if exercise
                .load_input_mode
                .as_deref()
                .is_some_and(|mode| mode != metadata.load_input_mode)
            {
                return Err(WorkoutValidationError::Validation(
                    "exercise.load_input_mode must match selected variant metadata".to_owned(),
                ));
            }

            if exercise
                .set_tracking_mode
                .as_deref()
                .is_some_and(|mode| mode != metadata.set_tracking_mode)
            {
                return Err(WorkoutValidationError::Validation(
                    "exercise.set_tracking_mode must match selected variant metadata".to_owned(),
                ));
            }
        }

        match set_tracking_mode {
            "BILATERAL" | "UNILATERAL" => {}
            _ => {
                return Err(WorkoutValidationError::Validation(
                    "exercise.set_tracking_mode must be BILATERAL or UNILATERAL".to_owned(),
                ));
            }
        }

        for set in &exercise.sets {
            if !seen_sets.insert((set.set_index, set.set_side.as_str())) {
                return Err(WorkoutValidationError::Validation(
                    "completed_sets must not contain duplicate set_index and set_side rows"
                        .to_owned(),
                ));
            }

            match set_tracking_mode {
                "BILATERAL" if set.set_side != "BILATERAL" => {
                    return Err(WorkoutValidationError::Validation(
                        "BILATERAL exercises must use set_side BILATERAL".to_owned(),
                    ));
                }
                "UNILATERAL" if !matches!(set.set_side.as_str(), "LEFT" | "RIGHT") => {
                    return Err(WorkoutValidationError::Validation(
                        "UNILATERAL exercises must use set_side LEFT or RIGHT".to_owned(),
                    ));
                }
                _ => {}
            }

            if let Some(metadata) = selected_metadata
                && set
                    .repetition_kind
                    .as_deref()
                    .is_some_and(|kind| kind != metadata.repetition_kind)
            {
                return Err(WorkoutValidationError::Validation(
                    "set.repetition_kind must match selected variant metadata".to_owned(),
                ));
            }
        }

        if set_tracking_mode == "UNILATERAL" {
            validate_unilateral_set_sequence(exercise)?;
        }
    }

    Ok(())
}

fn validate_unilateral_set_sequence(
    exercise: &NewWorkoutExercise,
) -> Result<(), WorkoutValidationError> {
    let mut expected_set_index = 1;
    let mut expected_set_side = "LEFT";

    for set in &exercise.sets {
        if set.set_index != expected_set_index || set.set_side != expected_set_side {
            return Err(WorkoutValidationError::Validation(
                "UNILATERAL exercises must record LEFT before RIGHT for each set_index without gaps"
                    .to_owned(),
            ));
        }

        if expected_set_side == "LEFT" {
            expected_set_side = "RIGHT";
        } else {
            expected_set_index += 1;
            expected_set_side = "LEFT";
        }
    }

    Ok(())
}

pub(crate) async fn validate_active_workout_start(
    repository: &(impl TrainingPlanRepository + StationLoadRepository + ?Sized),
    new_workout: &NewWorkout,
    total_exercise_count: i32,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    validate_active_workout_base(repository, new_workout, total_exercise_count, user_id).await?;
    validate_configured_gym_start_realizability(repository, new_workout, user_id).await?;
    let variant_context =
        fetch_configured_gym_variant_context(repository, new_workout, user_id).await?;
    validate_selected_variant_context(new_workout, variant_context.as_ref(), true)?;
    validate_active_workout_set_semantics(new_workout, variant_context.as_ref())?;
    validate_configured_gym_profile_loads(
        repository,
        new_workout,
        variant_context.as_ref(),
        user_id,
    )
    .await?;
    Ok(())
}

#[cfg(test)]
pub(crate) async fn validate_fallback_selection_lock(
    repository: &(impl WorkoutRepository + ?Sized),
    workout_id: &str,
    user_id: &str,
    new_workout: &NewWorkout,
) -> Result<(), WorkoutValidationError> {
    let existing_workout =
        fetch_active_workout_for_command(repository, workout_id, user_id).await?;

    let exercise_lookup: HashMap<&str, &NewWorkoutExercise> = new_workout
        .exercises
        .iter()
        .map(|exercise| (exercise.training_plan_exercise_id.as_str(), exercise))
        .collect();

    for existing_exercise in existing_workout
        .exercises
        .iter()
        .filter(|exercise| !exercise.completed_sets.is_empty())
    {
        let Some(next_exercise) =
            exercise_lookup.get(existing_exercise.training_plan_exercise_id.as_str())
        else {
            logging::log_business_warning(
                "fallback_selection_change_rejected",
                &[
                    ("workout_id", workout_id.to_owned()),
                    (
                        "training_plan_exercise_id",
                        existing_exercise.training_plan_exercise_id.clone(),
                    ),
                    (
                        "reason",
                        "exercise_missing_in_update_after_completed_set".to_owned(),
                    ),
                ],
            );
            return Err(WorkoutValidationError::Validation(
                "Fallback selection cannot change after first completed set".to_owned(),
            ));
        };

        if has_selection_changed(existing_exercise, next_exercise) {
            logging::log_business_warning(
                "fallback_selection_change_rejected",
                &[
                    ("workout_id", workout_id.to_owned()),
                    (
                        "training_plan_exercise_id",
                        existing_exercise.training_plan_exercise_id.clone(),
                    ),
                    ("reason", "selection_changed_after_completed_set".to_owned()),
                ],
            );
            return Err(WorkoutValidationError::Validation(
                "Fallback selection cannot change after first completed set".to_owned(),
            ));
        }
    }

    Ok(())
}

async fn fetch_configured_gym_variant_context(
    repository: &(impl TrainingPlanRepository + ?Sized),
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<Option<ConfiguredGymVariantContext>, WorkoutValidationError> {
    fetch_gym_variant_context(repository, new_workout, user_id, None).await
}

async fn fetch_configured_gym_variant_context_for_active_workout(
    repository: &(impl TrainingPlanRepository + ?Sized),
    active_workout: &ActiveWorkout,
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<Option<ConfiguredGymVariantContext>, WorkoutValidationError> {
    fetch_gym_variant_context(repository, new_workout, user_id, Some(&active_workout.id)).await
}

async fn fetch_gym_variant_context(
    repository: &(impl TrainingPlanRepository + ?Sized),
    new_workout: &NewWorkout,
    user_id: &str,
    active_workout_id: Option<&str>,
) -> Result<Option<ConfiguredGymVariantContext>, WorkoutValidationError> {
    let Some(gym_id) = derived_configured_gym_id(new_workout.gym_id.as_deref()) else {
        return Ok(None);
    };

    if new_workout.exercises.is_empty() {
        return Ok(Some(empty_gym_variant_context(gym_id)));
    }

    let variant_summaries = match active_workout_id {
        Some(active_workout_id) => {
            repository
                .fetch_training_plan_exercise_variant_summaries_for_active_workout_for_user(
                    &new_workout.training_plan_id,
                    active_workout_id,
                    gym_id,
                    user_id,
                )
                .await
        }
        None => {
            repository
                .fetch_training_plan_exercise_variant_summaries_for_user(
                    &new_workout.training_plan_id,
                    gym_id,
                    user_id,
                )
                .await
        }
    }
    .map_err(WorkoutValidationError::Persistence)?;

    non_empty_gym_variant_context(gym_id, variant_summaries).map(Some)
}

fn empty_gym_variant_context(gym_id: &str) -> ConfiguredGymVariantContext {
    ConfiguredGymVariantContext {
        gym_id: gym_id.to_owned(),
        options_by_exercise_and_option: HashMap::new(),
    }
}

fn non_empty_gym_variant_context(
    gym_id: &str,
    variant_summaries: Vec<ConfiguredGymTrainingPlanExerciseVariantOption>,
) -> Result<ConfiguredGymVariantContext, WorkoutValidationError> {
    if variant_summaries.is_empty() {
        return Err(WorkoutValidationError::Validation(
            "No selectable exercise options exist for the selected training plan and gym"
                .to_owned(),
        ));
    }

    Ok(configured_gym_variant_context(gym_id, variant_summaries))
}

fn configured_gym_variant_context(
    gym_id: &str,
    variant_summaries: Vec<ConfiguredGymTrainingPlanExerciseVariantOption>,
) -> ConfiguredGymVariantContext {
    let mut variant_lookup = HashMap::with_capacity(variant_summaries.len());
    for variant_summary in variant_summaries {
        variant_lookup
            .entry((
                variant_summary.training_plan_exercise_id,
                variant_summary.id,
            ))
            .or_insert_with(Vec::new)
            .push(ConfiguredGymVariantMetadata {
                variant_id: variant_summary.variant_id,
                station_id: variant_summary.station_id,
                load_input_mode: variant_summary.load_input_mode,
                set_tracking_mode: variant_summary.set_tracking_mode,
                repetition_kind: variant_summary.repetition_kind,
            });
    }

    ConfiguredGymVariantContext {
        gym_id: gym_id.to_owned(),
        options_by_exercise_and_option: variant_lookup,
    }
}

fn validate_selected_variant_context(
    new_workout: &NewWorkout,
    variant_context: Option<&ConfiguredGymVariantContext>,
    require_station_for_station_required_variants: bool,
) -> Result<(), WorkoutValidationError> {
    let Some(variant_context) = variant_context else {
        return Ok(());
    };

    for exercise in &new_workout.exercises {
        let Some(training_plan_exercise_variant_id) = trimmed(
            exercise
                .selected_training_plan_exercise_variant_id
                .as_deref(),
        ) else {
            continue;
        };
        let Some(variant_id) = trimmed(exercise.selected_variant_id.as_deref()) else {
            continue;
        };

        let key = (
            exercise.training_plan_exercise_id.clone(),
            training_plan_exercise_variant_id.to_owned(),
        );
        let Some(expected_options) = variant_context.options_by_exercise_and_option.get(&key)
        else {
            return Err(WorkoutValidationError::Validation(
                "selected_training_plan_exercise_variant_id must belong to the matching training plan exercise"
                    .to_owned(),
            ));
        };

        if !expected_options
            .iter()
            .any(|metadata| metadata.variant_id == variant_id)
        {
            return Err(WorkoutValidationError::Validation(
                "selected_variant_id must match selected_training_plan_exercise_variant_id"
                    .to_owned(),
            ));
        }

        let requires_station = expected_options
            .iter()
            .any(|metadata| metadata.variant_id == variant_id && metadata.station_id.is_some());

        let Some(station_id) = trimmed(exercise.selected_station_id.as_deref()) else {
            if require_station_for_station_required_variants && requires_station {
                return Err(WorkoutValidationError::Validation(
                    "selected_station_id is required for station-required selected_training_plan_exercise_variant_id"
                        .to_owned(),
                ));
            }
            continue;
        };

        if !expected_options.iter().any(|metadata| {
            metadata.variant_id == variant_id && metadata.station_id.as_deref() == Some(station_id)
        }) {
            return Err(WorkoutValidationError::Validation(
                "selected_station_id must match selected_training_plan_exercise_variant_id"
                    .to_owned(),
            ));
        }
    }

    Ok(())
}

fn selected_variant_metadata<'a>(
    variant_context: &'a ConfiguredGymVariantContext,
    exercise: &NewWorkoutExercise,
) -> Option<&'a ConfiguredGymVariantMetadata> {
    let training_plan_exercise_variant_id = trimmed(
        exercise
            .selected_training_plan_exercise_variant_id
            .as_deref(),
    )?;
    let variant_id = trimmed(exercise.selected_variant_id.as_deref())?;
    let key = (
        exercise.training_plan_exercise_id.clone(),
        training_plan_exercise_variant_id.to_owned(),
    );
    variant_context
        .options_by_exercise_and_option
        .get(&key)?
        .iter()
        .find(|metadata| metadata.variant_id == variant_id)
}

async fn validate_configured_gym_start_realizability(
    repository: &(impl TrainingPlanRepository + ?Sized),
    new_workout: &NewWorkout,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    let Some(gym_id) = derived_configured_gym_id(new_workout.gym_id.as_deref()) else {
        return Ok(());
    };

    let training_plan = repository
        .fetch_training_plan_detail_for_user(&new_workout.training_plan_id, None, None, user_id)
        .await
        .map_err(WorkoutValidationError::Persistence)?
        .ok_or_else(|| {
            WorkoutValidationError::Validation("Selected training plan was not found".to_owned())
        })?;

    let variant_summaries = repository
        .fetch_training_plan_exercise_variant_summaries_for_user(
            &new_workout.training_plan_id,
            gym_id,
            user_id,
        )
        .await
        .map_err(WorkoutValidationError::Persistence)?;

    let realizable_exercise_ids: HashSet<String> = variant_summaries
        .into_iter()
        .map(|variant_summary| variant_summary.training_plan_exercise_id)
        .collect();

    let mut missing_exercises: Vec<MissingExerciseRealizability> = training_plan
        .exercises
        .into_iter()
        .filter(|exercise| !realizable_exercise_ids.contains(&exercise.id))
        .map(|exercise| MissingExerciseRealizability {
            training_plan_exercise_id: exercise.id,
            exercise_name: exercise.exercise_name,
            exercise_position: exercise.position,
            reason: "no_realizable_option_in_selected_gym".to_owned(),
        })
        .collect();
    missing_exercises.sort_by(|left, right| {
        left.exercise_position
            .cmp(&right.exercise_position)
            .then_with(|| {
                left.training_plan_exercise_id
                    .cmp(&right.training_plan_exercise_id)
            })
    });

    if missing_exercises.is_empty() {
        return Ok(());
    }

    logging::log_business_warning(
        "configured_gym_start_blocked",
        &[
            ("training_plan_id", new_workout.training_plan_id.clone()),
            ("selected_gym_id", gym_id.to_owned()),
            (
                "missing_exercise_count",
                missing_exercises.len().to_string(),
            ),
        ],
    );

    Err(WorkoutValidationError::ConfiguredGymStartBlocked {
        message: "Configured-gym workout start requires realizable options for every plan exercise"
            .to_owned(),
        selected_gym_id: gym_id.to_owned(),
        missing_exercises,
    })
}

async fn validate_configured_gym_profile_loads(
    repository: &(impl StationLoadRepository + ?Sized),
    new_workout: &NewWorkout,
    variant_context: Option<&ConfiguredGymVariantContext>,
    user_id: &str,
) -> Result<(), WorkoutValidationError> {
    let Some(variant_context) = variant_context else {
        return Ok(());
    };
    let gym_id = variant_context.gym_id.as_str();

    let mut profile_loads_by_station = HashMap::new();

    for exercise in &new_workout.exercises {
        if exercise.sets.is_empty() {
            continue;
        }

        let Some(station_id) = trimmed(exercise.selected_station_id.as_deref()) else {
            continue;
        };

        if !profile_loads_by_station.contains_key(station_id) {
            let fetched = repository
                .fetch_station_profile_loads_for_user_and_gym(station_id, gym_id, user_id)
                .await
                .map_err(WorkoutValidationError::Persistence)?;
            profile_loads_by_station.insert(station_id.to_owned(), fetched);
        }
        let profile_loads = &profile_loads_by_station[station_id];

        if profile_loads.is_empty() {
            logging::log_business_warning(
                "configured_gym_load_profile_mismatch",
                &[
                    ("training_plan_id", new_workout.training_plan_id.clone()),
                    ("selected_gym_id", gym_id.to_owned()),
                    ("selected_station_id", station_id.to_owned()),
                    ("exercise_position", exercise.position.to_string()),
                    ("reason", "station_profile_empty".to_owned()),
                ],
            );
            return Err(WorkoutValidationError::Validation(
                "selected_station_id must reference a station with load profile values".to_owned(),
            ));
        }

        for set in &exercise.sets {
            let Some(load_canonical_kg) = set.load_canonical_kg else {
                logging::log_business_warning(
                    "configured_gym_load_profile_mismatch",
                    &[
                        ("training_plan_id", new_workout.training_plan_id.clone()),
                        ("selected_gym_id", gym_id.to_owned()),
                        ("selected_station_id", station_id.to_owned()),
                        ("exercise_position", exercise.position.to_string()),
                        ("set_index", set.set_index.to_string()),
                        ("reason", "load_value_missing".to_owned()),
                    ],
                );
                return Err(WorkoutValidationError::Validation(
                    "set.load_value must be provided when selected_station_id is set in configured-gym mode"
                        .to_owned(),
                ));
            };

            let is_per_side = selected_variant_metadata(variant_context, exercise)
                .is_some_and(|metadata| metadata.load_input_mode == "PER_SIDE");
            let profile_candidate = if is_per_side {
                load_canonical_kg / 2.0
            } else {
                load_canonical_kg
            };

            let snapped =
                snap_to_profile_load(profile_loads, profile_candidate).ok_or_else(|| {
                    logging::log_business_warning(
                        "configured_gym_load_profile_mismatch",
                        &[
                            ("training_plan_id", new_workout.training_plan_id.clone()),
                            ("selected_gym_id", gym_id.to_owned()),
                            ("selected_station_id", station_id.to_owned()),
                            ("exercise_position", exercise.position.to_string()),
                            ("set_index", set.set_index.to_string()),
                            ("reason", "load_value_not_finite".to_owned()),
                        ],
                    );
                    WorkoutValidationError::Validation(
                        "set.load_value must be a finite number".to_owned(),
                    )
                })?;

            if (snapped - profile_candidate).abs() > PROFILE_LOAD_MATCH_TOLERANCE_KG {
                logging::log_business_warning(
                    "configured_gym_load_profile_mismatch",
                    &[
                        ("training_plan_id", new_workout.training_plan_id.clone()),
                        ("selected_gym_id", gym_id.to_owned()),
                        ("selected_station_id", station_id.to_owned()),
                        ("exercise_position", exercise.position.to_string()),
                        ("set_index", set.set_index.to_string()),
                        ("reason", "load_not_in_station_profile".to_owned()),
                    ],
                );
                return Err(WorkoutValidationError::Validation(
                    "set.load_value must match selected station load profile values in configured-gym mode"
                        .to_owned(),
                ));
            }
        }
    }

    Ok(())
}

fn derived_configured_gym_id(gym_id: Option<&str>) -> Option<&str> {
    // Workout mode is derived from gym_id: no value means free mode.
    trimmed(gym_id)
}

fn trimmed(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|value| !value.is_empty())
}

#[cfg(test)]
fn has_selection_changed(existing: &ActiveWorkoutExercise, next: &NewWorkoutExercise) -> bool {
    trimmed(
        existing
            .selected_training_plan_exercise_variant_id
            .as_deref(),
    ) != trimmed(next.selected_training_plan_exercise_variant_id.as_deref())
        || trimmed(existing.selected_variant_id.as_deref())
            != trimmed(next.selected_variant_id.as_deref())
        || trimmed(existing.selected_station_id.as_deref())
            != trimmed(next.selected_station_id.as_deref())
}

#[cfg(test)]
mod tests;
