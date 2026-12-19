use crate::domain::{
    ActiveWorkoutExercise, CompletedActiveWorkoutSet,
    ConfiguratorExerciseVariantCompatibilitySelection, ConfiguratorStation,
    ConfiguratorStationCompatibilitySelection, ConfiguratorStationUpdate,
    ConfiguredGymTrainingPlanExerciseVariantOption, GymDetail, GymStationDetail, GymSummary,
    GymUpdate, LoadProfileDetail, LoadProfileSummary, LoadProfileUpdate, NewConfiguratorStation,
    NewGym, NewLoadProfile, NewWorkout, TrainingPlanDefinition, TrainingPlanDetail,
    TrainingPlanGuidance, TrainingPlanGuidanceValues, TrainingPlanSaveResult, TrainingPlanSummary,
    Workout, WorkoutHistorySummary,
};
use sqlx::PgPool;
use std::collections::{HashMap, HashSet};
use std::panic::Location;

mod active_workouts;
mod auth;
mod exercises;
mod gyms;
mod load_profiles;
mod logging;
mod migrations;
mod strava;
mod strava_exercise_mappings;
mod strava_shares;
mod suggestions;
#[cfg(test)]
mod tests;
mod training_plans;
mod workouts;

pub(crate) trait ExerciseRepository {
    async fn fetch_exercise_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<crate::domain::ExerciseSummary>, PersistenceError>;
    async fn fetch_exercise_for_user(
        &self,
        exercise_id: &str,
        user_id: &str,
    ) -> Result<Option<crate::domain::ExerciseSummary>, PersistenceError>;
    async fn create_exercise_for_user(
        &self,
        user_id: &str,
        input: &crate::domain::NewExercise,
    ) -> Result<crate::domain::ExerciseSummary, PersistenceError>;
    async fn update_exercise_for_user(
        &self,
        exercise_id: &str,
        user_id: &str,
        input: &crate::domain::ExerciseUpdate,
    ) -> Result<crate::domain::ExerciseSummary, PersistenceError>;
    async fn delete_exercise_for_user(
        &self,
        exercise_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError>;
    async fn fetch_exercise_variants_for_user(
        &self,
        exercise_id: &str,
        user_id: &str,
    ) -> Result<Option<Vec<crate::domain::ExerciseVariant>>, PersistenceError>;
    async fn fetch_exercise_variant_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
    ) -> Result<Option<crate::domain::ExerciseVariant>, PersistenceError>;
    async fn create_exercise_variant_for_user(
        &self,
        exercise_id: &str,
        user_id: &str,
        input: &crate::domain::NewExerciseVariant,
    ) -> Result<crate::domain::ExerciseVariant, PersistenceError>;
    async fn update_exercise_variant_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
        input: &crate::domain::ExerciseVariantUpdate,
    ) -> Result<crate::domain::ExerciseVariant, PersistenceError>;
    async fn delete_exercise_variant_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError>;
}

#[derive(Debug)]
pub enum PersistenceError {
    Conflict(String),
    NotFound(String),
    Sqlx(sqlx::Error),
}

impl From<sqlx::Error> for PersistenceError {
    #[track_caller]
    fn from(value: sqlx::Error) -> Self {
        let caller = Location::caller();
        let operation = logging::operation_from_caller(caller.file(), caller.line());
        let entity = logging::entity_from_caller(caller.file());
        logging::log_sqlx_error(&value, &operation, entity);
        Self::Sqlx(value)
    }
}

#[derive(Clone)]
pub struct DomainRepository {
    pool: PgPool,
}

pub use auth::{
    ActiveUserSecret, AuthenticatedSession, LoginAttemptState, SideMenuMiddleClickCounts,
    SideMenuMiddleScreen,
};
pub use migrations::{AppliedMigration, MIGRATOR, migrate};
pub use strava::{StravaConnectionRecord, StravaRepository, StravaTokenUpdate};
pub use strava_exercise_mappings::{
    StravaExerciseMappingRecord, StravaExerciseMappingRepository, StravaVariantMappingRecord,
};
pub use strava_shares::{
    StravaShareClaim, StravaShareRecord, StravaShareRepository, StravaShareSource,
    StravaShareSourceExercise, StravaShareSourceSet, StravaShareStatus,
};

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ActiveWorkoutReadModel {
    pub(crate) id: String,
    pub(crate) training_plan_id: String,
    pub(crate) training_plan_name: String,
    pub(crate) gym_id: Option<String>,
    pub(crate) gym_name: Option<String>,
    pub(crate) started_at: String,
    pub(crate) started_at_unix_micros: i64,
    pub(crate) updated_at: String,
    pub(crate) current_exercise_position: i32,
    pub(crate) total_exercise_count: i32,
    pub(crate) exercises: Vec<ActiveWorkoutExerciseReadModel>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ActiveWorkoutExerciseReadModel {
    pub(crate) training_plan_exercise_id: String,
    pub(crate) position: i32,
    pub(crate) exercise_name: String,
    pub(crate) exercise_id: String,
    pub(crate) workout_exercise_id: Option<String>,
    pub(crate) selected_training_plan_exercise_variant_id: Option<String>,
    pub(crate) selected_variant_id: Option<String>,
    pub(crate) selected_variant_name: Option<String>,
    pub(crate) repetition_kind: String,
    pub(crate) load_input_mode: Option<String>,
    pub(crate) set_tracking_mode: Option<String>,
    pub(crate) selected_station_id: Option<String>,
    pub(crate) selected_station_name: Option<String>,
    pub(crate) skipped_at: Option<String>,
    pub(crate) completed_at: Option<String>,
    pub(crate) effective_guidance: TrainingPlanGuidanceValues,
    pub(crate) completed_sets: Vec<CompletedActiveWorkoutSet>,
}

#[derive(Clone, Copy, Debug)]
pub struct SessionHistoryQuery<'a> {
    pub user_id: &'a str,
    pub current_workout_id: &'a str,
    pub variant_id: &'a str,
    pub station_id: Option<&'a str>,
}

#[derive(Debug, PartialEq)]
pub struct SessionHistorySet {
    pub set_index: i32,
    pub set_side: String,
    pub repetition_value: Option<i32>,
    pub load_canonical_kg: Option<f64>,
}

#[derive(Debug, PartialEq)]
pub struct ExerciseSession {
    pub completed_at_unix_micros: i64,
    pub sets: Vec<SessionHistorySet>,
}

#[derive(Debug, PartialEq)]
pub struct OtherStationSession {
    pub station_name: String,
    pub session: ExerciseSession,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct HistoricalSuggestionQuery {
    pub(crate) user_id: String,
    pub(crate) current_workout_id: String,
    pub(crate) exercise_id: String,
    pub(crate) set_index: i32,
    pub(crate) allow_null_load: bool,
    pub(crate) repetition_kind: String,
    pub(crate) scope: HistoricalSuggestionQueryScope,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct HistoricalSuggestionQueryScope {
    pub(crate) variant_eq: Option<String>,
    pub(crate) variant_ne: Option<String>,
    pub(crate) gym_eq: Option<String>,
    pub(crate) gym_ne: Option<String>,
    pub(crate) station_eq: Option<String>,
    pub(crate) station_ne: Option<String>,
    pub(crate) station_is_null_only: bool,
    pub(crate) set_side_eq: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct HistoricalSuggestionCandidate {
    pub(crate) set_index: i32,
    pub(crate) set_side: String,
    pub(crate) load_value: Option<f64>,
    pub(crate) repetition_value: Option<i32>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct RepsProgressionHistoryQuery {
    pub(crate) user_id: String,
    pub(crate) current_workout_id: String,
    pub(crate) exercise_id: String,
    pub(crate) selected_variant_id: Option<String>,
    pub(crate) selected_station_id: Option<String>,
    pub(crate) requested_set_side: String,
    pub(crate) set_index: i32,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct RepsProgressionHistorySample {
    pub(crate) reps: i32,
    pub(crate) load_value: Option<f64>,
    pub(crate) completed_at_unix_micros: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct NoLoadPriorRepetitionQuery {
    pub(crate) user_id: String,
    pub(crate) current_workout_id: String,
    pub(crate) exercise_id: String,
    pub(crate) selected_variant_id: Option<String>,
    pub(crate) set_index: i32,
    pub(crate) repetition_kind: String,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct WorkoutProgressReadModel {
    pub(crate) id: String,
    pub(crate) training_plan_name: String,
    pub(crate) completed_at: String,
    pub(crate) exercise_scores_by_id: HashMap<String, Option<i32>>,
    pub(crate) baseline_by_exercise_id: HashMap<String, i32>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct WorkoutSummaryReadModel {
    pub(crate) id: String,
    pub(crate) training_plan_id: String,
    pub(crate) training_plan_name: String,
    pub(crate) gym_id: Option<String>,
    pub(crate) gym_name: Option<String>,
    pub(crate) started_at: Option<String>,
    pub(crate) completed_at: Option<String>,
    pub(crate) exercise_count: i64,
    pub(crate) completed_set_count: i64,
    pub(crate) average_duration_minutes: Option<i64>,
    pub(crate) exercise_scores_by_id: HashMap<String, Option<i32>>,
    pub(crate) baseline_by_exercise_id: HashMap<String, i32>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct WorkoutDetailReadModel {
    pub(crate) id: String,
    pub(crate) hero: crate::domain::WorkoutDetailHero,
    pub(crate) summary: WorkoutSummaryReadModel,
    pub(crate) exercises: Vec<crate::domain::WorkoutDetailExercise>,
}

pub trait AuthRepository {
    fn fetch_active_user_secret(
        &self,
        login: &str,
    ) -> impl std::future::Future<Output = Result<Option<ActiveUserSecret>, PersistenceError>> + Send;

    fn create_login_session(
        &self,
        secret_id: &str,
        user_id: &str,
        session_token_hash: &str,
        user_agent: Option<&str>,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn fetch_login_attempt_state(
        &self,
        attempt_key: &str,
        window_seconds: i32,
    ) -> impl std::future::Future<Output = Result<Option<LoginAttemptState>, PersistenceError>> + Send;

    fn record_failed_login_attempt(
        &self,
        attempt_key: &str,
        window_seconds: i32,
        lockout_threshold: i32,
        lockout_seconds: i32,
    ) -> impl std::future::Future<Output = Result<LoginAttemptState, PersistenceError>> + Send;

    fn clear_login_attempt_state(
        &self,
        attempt_key: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn fetch_active_user_secret_for_user(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<Output = Result<Option<ActiveUserSecret>, PersistenceError>> + Send;

    fn rotate_user_secret(
        &self,
        user_id: &str,
        active_secret_id: &str,
        replacement_secret_hash: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn touch_session(
        &self,
        session_token_hash: &str,
    ) -> impl std::future::Future<Output = Result<Option<AuthenticatedSession>, PersistenceError>> + Send;

    fn revoke_session(
        &self,
        session_token_hash: &str,
        revoke_reason: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn update_session_display_name(
        &self,
        user_id: &str,
        display_name: &str,
    ) -> impl std::future::Future<Output = Result<Option<AuthenticatedSession>, PersistenceError>> + Send;

    fn favorite_gym_exists_for_user(
        &self,
        user_id: &str,
        gym_id: &str,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> + Send;

    fn update_favorite_gym_preference_for_user(
        &self,
        user_id: &str,
        favorite_gym_id: Option<&str>,
    ) -> impl std::future::Future<Output = Result<Option<String>, PersistenceError>> + Send;

    fn update_max_load_kg_preference_for_user(
        &self,
        user_id: &str,
        max_load_kg: f64,
    ) -> impl std::future::Future<Output = Result<f64, PersistenceError>> + Send;

    fn increment_side_menu_middle_click_count_for_user(
        &self,
        user_id: &str,
        screen: SideMenuMiddleScreen,
    ) -> impl std::future::Future<Output = Result<SideMenuMiddleClickCounts, PersistenceError>> + Send;
}

pub(crate) trait TrainingPlanRepository {
    async fn training_plan_definition_is_valid_for_user(
        &self,
        _definition: &TrainingPlanDefinition,
        _user_id: &str,
    ) -> Result<bool, PersistenceError> {
        Err(PersistenceError::NotFound(
            "Training plan writes are not available".into(),
        ))
    }

    async fn fetch_current_training_plan_definition_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> Result<Option<TrainingPlanDefinition>, PersistenceError> {
        Err(PersistenceError::NotFound(
            "Training plan writes are not available".into(),
        ))
    }

    async fn create_training_plan_for_user(
        &self,
        _user_id: &str,
        _definition: &TrainingPlanDefinition,
    ) -> Result<TrainingPlanSaveResult, PersistenceError> {
        Err(PersistenceError::NotFound(
            "Training plan writes are not available".into(),
        ))
    }

    async fn save_training_plan_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
        _definition: &TrainingPlanDefinition,
        _create_new_version: bool,
    ) -> Result<TrainingPlanSaveResult, PersistenceError> {
        Err(PersistenceError::NotFound(
            "Training plan writes are not available".into(),
        ))
    }

    async fn fetch_training_plan_guidance_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> Result<Option<TrainingPlanGuidance>, PersistenceError> {
        Err(PersistenceError::NotFound(
            "Training plan guidance is not available".into(),
        ))
    }

    async fn replace_training_plan_guidance_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
        _guidance: &TrainingPlanGuidance,
    ) -> Result<(), PersistenceError> {
        Err(PersistenceError::NotFound(
            "Training plan guidance is not available".into(),
        ))
    }

    async fn count_training_plan_guidance_overrides_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> Result<i64, PersistenceError> {
        Err(PersistenceError::NotFound(
            "Training plan guidance is not available".into(),
        ))
    }

    async fn fetch_training_plan_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<TrainingPlanSummary>, PersistenceError>;

    async fn fetch_training_plan_detail_for_user(
        &self,
        training_plan_id: &str,
        selected_version_number: Option<i32>,
        selected_gym_id: Option<&str>,
        user_id: &str,
    ) -> Result<Option<TrainingPlanDetail>, PersistenceError>;

    async fn training_plan_detail_gym_exists_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<bool, PersistenceError>;

    async fn fetch_training_plan_exercise_variant_summaries_for_user(
        &self,
        training_plan_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError>;

    async fn fetch_training_plan_exercise_variant_summaries_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError> {
        let _ = active_workout_id;
        self.fetch_training_plan_exercise_variant_summaries_for_user(
            training_plan_id,
            gym_id,
            user_id,
        )
        .await
    }

    async fn fetch_training_plan_exercise_ids_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<HashSet<String>, PersistenceError>;

    async fn fetch_training_plan_exercise_ids_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        user_id: &str,
    ) -> Result<HashSet<String>, PersistenceError> {
        let _ = active_workout_id;
        self.fetch_training_plan_exercise_ids_for_user(training_plan_id, user_id)
            .await
    }

    async fn fetch_training_plan_exercise_count_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError>;

    async fn fetch_training_plan_exercise_count_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError> {
        let _ = active_workout_id;
        self.fetch_training_plan_exercise_count_for_user(training_plan_id, user_id)
            .await
    }
}

pub(crate) trait GymRepository {
    async fn fetch_gym_summaries_for_user_with_favorite(
        &self,
        user_id: &str,
        favorite_gym_id: Option<&str>,
    ) -> Result<Vec<GymSummary>, PersistenceError>;

    async fn fetch_gym_detail_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Option<GymDetail>, PersistenceError>;

    async fn gym_name_exists_for_user(
        &self,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError>;

    async fn create_gym_for_user(
        &self,
        user_id: &str,
        new_gym: &NewGym,
    ) -> Result<GymSummary, PersistenceError>;

    async fn update_gym_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        update: &GymUpdate,
    ) -> Result<GymSummary, PersistenceError>;

    async fn delete_gym_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError>;

    async fn fetch_gym_station_detail_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<GymStationDetail>, PersistenceError>;

    async fn fetch_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorStation>, PersistenceError>;
    async fn fetch_configurator_stations_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Option<Vec<ConfiguratorStation>>, PersistenceError>;
    async fn station_name_exists_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError>;
    async fn create_configurator_station_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        station: &NewConfiguratorStation,
    ) -> Result<ConfiguratorStation, PersistenceError>;
    async fn update_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
        update: &ConfiguratorStationUpdate,
    ) -> Result<ConfiguratorStation, PersistenceError>;
    async fn delete_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError>;
    async fn fetch_configurator_station_compatibilities_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorStationCompatibilitySelection>, PersistenceError>;
    async fn reconcile_configurator_station_compatibilities_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
        variant_ids: &[uuid::Uuid],
    ) -> Result<(), PersistenceError>;
    async fn fetch_configurator_exercise_variant_compatibilities_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorExerciseVariantCompatibilitySelection>, PersistenceError>;
    async fn reconcile_configurator_exercise_variant_compatibilities_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
        station_ids: &[uuid::Uuid],
    ) -> Result<(), PersistenceError>;
}

pub(crate) trait LoadProfileRepository {
    async fn fetch_load_profile_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<LoadProfileSummary>, PersistenceError>;

    async fn fetch_load_profile_detail_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
    ) -> Result<Option<LoadProfileDetail>, PersistenceError>;

    async fn load_profile_name_exists_for_user(
        &self,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError>;

    async fn create_load_profile_for_user(
        &self,
        user_id: &str,
        new_load_profile: &NewLoadProfile,
    ) -> Result<LoadProfileSummary, PersistenceError>;

    async fn update_load_profile_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
        update: &LoadProfileUpdate,
    ) -> Result<LoadProfileSummary, PersistenceError>;

    async fn delete_load_profile_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError>;
}

pub(crate) trait WorkoutRepository {
    async fn fetch_workout_history_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<WorkoutHistorySummary>, PersistenceError>;

    async fn fetch_workout_progress_read_models_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<WorkoutProgressReadModel>, PersistenceError>;

    async fn fetch_workout_summary_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<WorkoutSummaryReadModel>, PersistenceError>;

    async fn fetch_workout_detail_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<WorkoutDetailReadModel>, PersistenceError>;

    async fn fetch_in_window_exercise_performance_samples_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<crate::workout_metrics::ExercisePerformanceSample>, PersistenceError>;

    async fn fetch_strength_sample_rows_12m_for_user(
        &self,
        user_id: &str,
        variant_ids: &[String],
    ) -> Result<Vec<crate::workout_metrics::StrengthSampleSetRow>, PersistenceError>;

    async fn fetch_first_set_summaries_for_user(
        &self,
        user_id: &str,
        workout_exercise_ids: &[String],
    ) -> Result<HashMap<String, crate::workout_metrics::FirstSetSummary>, PersistenceError>;

    async fn create_workout_for_user(
        &self,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<Workout, PersistenceError>;

    async fn fetch_first_active_workout_read_model_for_user(
        &self,
        user_id: &str,
    ) -> Result<Option<ActiveWorkoutReadModel>, PersistenceError>;

    async fn fetch_active_workout_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<ActiveWorkoutReadModel>, PersistenceError>;

    async fn create_active_workout_for_user(
        &self,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError>;

    async fn update_active_workout_for_user(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError>;

    async fn swap_active_workout_exercise_positions_for_user(
        &self,
        workout_id: &str,
        first: &ActiveWorkoutExercise,
        second: &ActiveWorkoutExercise,
        user_id: &str,
    ) -> Result<(), PersistenceError>;

    async fn complete_active_workout_for_user(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError>;

    async fn cancel_active_workout_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError>;

    async fn fetch_max_load_kg_preference_for_user(
        &self,
        user_id: &str,
    ) -> Result<f64, PersistenceError>;

    async fn fetch_station_profile_loads_for_user(
        &self,
        selected_station_id: &str,
        user_id: &str,
    ) -> Result<Vec<f64>, PersistenceError>;

    async fn fetch_latest_historical_suggestion_for_user(
        &self,
        query: HistoricalSuggestionQuery,
    ) -> Result<Option<HistoricalSuggestionCandidate>, PersistenceError>;

    async fn fetch_reps_progression_history_for_user(
        &self,
        query: RepsProgressionHistoryQuery,
    ) -> Result<Option<RepsProgressionHistorySample>, PersistenceError>;

    async fn fetch_latest_no_load_prior_repetition_value_for_user(
        &self,
        query: NoLoadPriorRepetitionQuery,
    ) -> Result<Option<i32>, PersistenceError>;
}

pub(crate) trait StationLoadRepository {
    async fn fetch_station_profile_loads_for_user_and_gym(
        &self,
        selected_station_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<f64>, PersistenceError>;
}

#[cfg(test)]
pub(crate) fn new_repository(pool: PgPool) -> DomainRepository {
    DomainRepository::new(pool)
}

impl AuthRepository for DomainRepository {
    async fn fetch_active_user_secret(
        &self,
        login: &str,
    ) -> Result<Option<ActiveUserSecret>, PersistenceError> {
        DomainRepository::fetch_active_user_secret(self, login).await
    }

    async fn create_login_session(
        &self,
        secret_id: &str,
        user_id: &str,
        session_token_hash: &str,
        user_agent: Option<&str>,
    ) -> Result<(), PersistenceError> {
        DomainRepository::create_login_session(
            self,
            secret_id,
            user_id,
            session_token_hash,
            user_agent,
        )
        .await
    }

    async fn fetch_login_attempt_state(
        &self,
        attempt_key: &str,
        window_seconds: i32,
    ) -> Result<Option<LoginAttemptState>, PersistenceError> {
        DomainRepository::fetch_login_attempt_state(self, attempt_key, window_seconds).await
    }

    async fn record_failed_login_attempt(
        &self,
        attempt_key: &str,
        window_seconds: i32,
        lockout_threshold: i32,
        lockout_seconds: i32,
    ) -> Result<LoginAttemptState, PersistenceError> {
        DomainRepository::record_failed_login_attempt(
            self,
            attempt_key,
            window_seconds,
            lockout_threshold,
            lockout_seconds,
        )
        .await
    }

    async fn clear_login_attempt_state(&self, attempt_key: &str) -> Result<(), PersistenceError> {
        DomainRepository::clear_login_attempt_state(self, attempt_key).await
    }

    async fn fetch_active_user_secret_for_user(
        &self,
        user_id: &str,
    ) -> Result<Option<ActiveUserSecret>, PersistenceError> {
        DomainRepository::fetch_active_user_secret_for_user(self, user_id).await
    }

    async fn rotate_user_secret(
        &self,
        user_id: &str,
        active_secret_id: &str,
        replacement_secret_hash: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::rotate_user_secret(
            self,
            user_id,
            active_secret_id,
            replacement_secret_hash,
        )
        .await
    }

    async fn touch_session(
        &self,
        session_token_hash: &str,
    ) -> Result<Option<AuthenticatedSession>, PersistenceError> {
        DomainRepository::touch_session(self, session_token_hash).await
    }

    async fn revoke_session(
        &self,
        session_token_hash: &str,
        revoke_reason: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::revoke_session(self, session_token_hash, revoke_reason).await
    }

    async fn update_session_display_name(
        &self,
        user_id: &str,
        display_name: &str,
    ) -> Result<Option<AuthenticatedSession>, PersistenceError> {
        DomainRepository::update_session_display_name(self, user_id, display_name).await
    }

    async fn favorite_gym_exists_for_user(
        &self,
        user_id: &str,
        gym_id: &str,
    ) -> Result<bool, PersistenceError> {
        DomainRepository::favorite_gym_exists_for_user(self, user_id, gym_id).await
    }

    async fn update_favorite_gym_preference_for_user(
        &self,
        user_id: &str,
        favorite_gym_id: Option<&str>,
    ) -> Result<Option<String>, PersistenceError> {
        DomainRepository::update_favorite_gym_preference_for_user(self, user_id, favorite_gym_id)
            .await
    }

    async fn update_max_load_kg_preference_for_user(
        &self,
        user_id: &str,
        max_load_kg: f64,
    ) -> Result<f64, PersistenceError> {
        DomainRepository::update_max_load_kg_preference_for_user(self, user_id, max_load_kg).await
    }

    async fn increment_side_menu_middle_click_count_for_user(
        &self,
        user_id: &str,
        screen: SideMenuMiddleScreen,
    ) -> Result<SideMenuMiddleClickCounts, PersistenceError> {
        DomainRepository::increment_side_menu_middle_click_count_for_user(self, user_id, screen)
            .await
    }
}

impl TrainingPlanRepository for DomainRepository {
    async fn training_plan_definition_is_valid_for_user(
        &self,
        definition: &TrainingPlanDefinition,
        user_id: &str,
    ) -> Result<bool, PersistenceError> {
        training_plans::training_plan_definition_is_valid_for_user(self, definition, user_id).await
    }

    async fn fetch_current_training_plan_definition_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<Option<TrainingPlanDefinition>, PersistenceError> {
        training_plans::fetch_current_training_plan_definition_for_user(
            self,
            training_plan_id,
            user_id,
        )
        .await
    }

    async fn create_training_plan_for_user(
        &self,
        user_id: &str,
        definition: &TrainingPlanDefinition,
    ) -> Result<TrainingPlanSaveResult, PersistenceError> {
        training_plans::create_training_plan_for_user(self, user_id, definition).await
    }

    async fn save_training_plan_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
        definition: &TrainingPlanDefinition,
        create_new_version: bool,
    ) -> Result<TrainingPlanSaveResult, PersistenceError> {
        training_plans::save_training_plan_for_user(
            self,
            training_plan_id,
            user_id,
            definition,
            create_new_version,
        )
        .await
    }

    async fn fetch_training_plan_guidance_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<Option<TrainingPlanGuidance>, PersistenceError> {
        DomainRepository::fetch_training_plan_guidance_for_user(self, training_plan_id, user_id)
            .await
    }

    async fn replace_training_plan_guidance_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
        guidance: &TrainingPlanGuidance,
    ) -> Result<(), PersistenceError> {
        DomainRepository::replace_training_plan_guidance_for_user(
            self,
            training_plan_id,
            user_id,
            guidance,
        )
        .await
    }

    async fn count_training_plan_guidance_overrides_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError> {
        DomainRepository::count_training_plan_guidance_overrides_for_user(
            self,
            training_plan_id,
            user_id,
        )
        .await
    }

    async fn fetch_training_plan_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<TrainingPlanSummary>, PersistenceError> {
        DomainRepository::fetch_training_plan_summaries_for_user(self, user_id).await
    }

    async fn fetch_training_plan_detail_for_user(
        &self,
        training_plan_id: &str,
        selected_version_number: Option<i32>,
        selected_gym_id: Option<&str>,
        user_id: &str,
    ) -> Result<Option<TrainingPlanDetail>, PersistenceError> {
        DomainRepository::fetch_training_plan_detail_for_user(
            self,
            training_plan_id,
            selected_version_number,
            selected_gym_id,
            user_id,
        )
        .await
    }

    async fn training_plan_detail_gym_exists_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<bool, PersistenceError> {
        DomainRepository::training_plan_detail_gym_exists_for_user(self, gym_id, user_id).await
    }

    async fn fetch_training_plan_exercise_variant_summaries_for_user(
        &self,
        training_plan_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError> {
        DomainRepository::fetch_training_plan_exercise_variant_summaries_for_user(
            self,
            training_plan_id,
            gym_id,
            user_id,
        )
        .await
    }

    async fn fetch_training_plan_exercise_variant_summaries_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError> {
        DomainRepository::fetch_training_plan_exercise_variant_summaries_for_active_workout_for_user(
            self,
            training_plan_id,
            active_workout_id,
            gym_id,
            user_id,
        )
        .await
    }

    async fn fetch_training_plan_exercise_ids_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<HashSet<String>, PersistenceError> {
        DomainRepository::fetch_training_plan_exercise_ids_for_user(self, training_plan_id, user_id)
            .await
    }

    async fn fetch_training_plan_exercise_ids_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        user_id: &str,
    ) -> Result<HashSet<String>, PersistenceError> {
        DomainRepository::fetch_training_plan_exercise_ids_for_active_workout_for_user(
            self,
            training_plan_id,
            active_workout_id,
            user_id,
        )
        .await
    }

    async fn fetch_training_plan_exercise_count_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError> {
        DomainRepository::fetch_training_plan_exercise_count_for_user(
            self,
            training_plan_id,
            user_id,
        )
        .await
    }

    async fn fetch_training_plan_exercise_count_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError> {
        DomainRepository::fetch_training_plan_exercise_count_for_active_workout_for_user(
            self,
            training_plan_id,
            active_workout_id,
            user_id,
        )
        .await
    }
}

impl GymRepository for DomainRepository {
    async fn fetch_gym_summaries_for_user_with_favorite(
        &self,
        user_id: &str,
        favorite_gym_id: Option<&str>,
    ) -> Result<Vec<GymSummary>, PersistenceError> {
        DomainRepository::fetch_gym_summaries_for_user_with_favorite(self, user_id, favorite_gym_id)
            .await
    }

    async fn fetch_gym_detail_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Option<GymDetail>, PersistenceError> {
        DomainRepository::fetch_gym_detail_for_user(self, gym_id, user_id).await
    }

    async fn gym_name_exists_for_user(
        &self,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError> {
        DomainRepository::gym_name_exists_for_user(self, user_id, name, excluding_id).await
    }

    async fn create_gym_for_user(
        &self,
        user_id: &str,
        new_gym: &NewGym,
    ) -> Result<GymSummary, PersistenceError> {
        DomainRepository::create_gym_for_user(self, user_id, new_gym).await
    }

    async fn update_gym_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        update: &GymUpdate,
    ) -> Result<GymSummary, PersistenceError> {
        DomainRepository::update_gym_for_user(self, gym_id, user_id, update).await
    }

    async fn delete_gym_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::delete_gym_for_user(self, gym_id, user_id).await
    }

    async fn fetch_gym_station_detail_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<GymStationDetail>, PersistenceError> {
        DomainRepository::fetch_gym_station_detail_for_user(self, gym_id, station_id, user_id).await
    }

    async fn fetch_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorStation>, PersistenceError> {
        DomainRepository::fetch_configurator_station_for_user(self, gym_id, station_id, user_id)
            .await
    }
    async fn fetch_configurator_stations_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Option<Vec<ConfiguratorStation>>, PersistenceError> {
        DomainRepository::fetch_configurator_stations_for_user(self, gym_id, user_id).await
    }
    async fn station_name_exists_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError> {
        DomainRepository::station_name_exists_for_user(self, gym_id, user_id, name, excluding_id)
            .await
    }
    async fn create_configurator_station_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        station: &NewConfiguratorStation,
    ) -> Result<ConfiguratorStation, PersistenceError> {
        DomainRepository::create_configurator_station_for_user(self, gym_id, user_id, station).await
    }
    async fn update_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
        update: &ConfiguratorStationUpdate,
    ) -> Result<ConfiguratorStation, PersistenceError> {
        DomainRepository::update_configurator_station_for_user(
            self, gym_id, station_id, user_id, update,
        )
        .await
    }
    async fn delete_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::delete_configurator_station_for_user(self, gym_id, station_id, user_id)
            .await
    }
    async fn fetch_configurator_station_compatibilities_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorStationCompatibilitySelection>, PersistenceError> {
        DomainRepository::fetch_configurator_station_compatibilities_for_user(
            self, gym_id, station_id, user_id,
        )
        .await
    }
    async fn reconcile_configurator_station_compatibilities_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
        variant_ids: &[uuid::Uuid],
    ) -> Result<(), PersistenceError> {
        DomainRepository::reconcile_configurator_station_compatibilities_for_user(
            self,
            gym_id,
            station_id,
            user_id,
            variant_ids,
        )
        .await
    }
    async fn fetch_configurator_exercise_variant_compatibilities_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorExerciseVariantCompatibilitySelection>, PersistenceError> {
        DomainRepository::fetch_configurator_exercise_variant_compatibilities_for_user(
            self,
            exercise_id,
            variant_id,
            user_id,
        )
        .await
    }
    async fn reconcile_configurator_exercise_variant_compatibilities_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
        station_ids: &[uuid::Uuid],
    ) -> Result<(), PersistenceError> {
        DomainRepository::reconcile_configurator_exercise_variant_compatibilities_for_user(
            self,
            exercise_id,
            variant_id,
            user_id,
            station_ids,
        )
        .await
    }
}

impl LoadProfileRepository for DomainRepository {
    async fn fetch_load_profile_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<LoadProfileSummary>, PersistenceError> {
        DomainRepository::fetch_load_profile_summaries_for_user(self, user_id).await
    }

    async fn fetch_load_profile_detail_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
    ) -> Result<Option<LoadProfileDetail>, PersistenceError> {
        DomainRepository::fetch_load_profile_detail_for_user(self, load_profile_id, user_id).await
    }

    async fn load_profile_name_exists_for_user(
        &self,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError> {
        DomainRepository::load_profile_name_exists_for_user(self, user_id, name, excluding_id).await
    }

    async fn create_load_profile_for_user(
        &self,
        user_id: &str,
        new_load_profile: &NewLoadProfile,
    ) -> Result<LoadProfileSummary, PersistenceError> {
        DomainRepository::create_load_profile_for_user(self, user_id, new_load_profile).await
    }

    async fn update_load_profile_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
        update: &LoadProfileUpdate,
    ) -> Result<LoadProfileSummary, PersistenceError> {
        DomainRepository::update_load_profile_for_user(self, load_profile_id, user_id, update).await
    }

    async fn delete_load_profile_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::delete_load_profile_for_user(self, load_profile_id, user_id).await
    }
}

impl WorkoutRepository for DomainRepository {
    async fn fetch_workout_history_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<WorkoutHistorySummary>, PersistenceError> {
        DomainRepository::fetch_workout_history_for_user(self, user_id).await
    }

    async fn fetch_workout_progress_read_models_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<WorkoutProgressReadModel>, PersistenceError> {
        DomainRepository::fetch_workout_progress_read_models_for_user(self, user_id).await
    }

    async fn fetch_workout_summary_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<WorkoutSummaryReadModel>, PersistenceError> {
        DomainRepository::fetch_workout_summary_read_model_for_user(self, workout_id, user_id).await
    }

    async fn fetch_workout_detail_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<WorkoutDetailReadModel>, PersistenceError> {
        DomainRepository::fetch_workout_detail_read_model_for_user(self, workout_id, user_id).await
    }

    async fn fetch_in_window_exercise_performance_samples_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<crate::workout_metrics::ExercisePerformanceSample>, PersistenceError> {
        DomainRepository::fetch_in_window_exercise_performance_samples_for_user(self, user_id).await
    }

    async fn fetch_strength_sample_rows_12m_for_user(
        &self,
        user_id: &str,
        variant_ids: &[String],
    ) -> Result<Vec<crate::workout_metrics::StrengthSampleSetRow>, PersistenceError> {
        DomainRepository::fetch_strength_sample_rows_12m_for_user(self, user_id, variant_ids).await
    }

    async fn fetch_first_set_summaries_for_user(
        &self,
        user_id: &str,
        workout_exercise_ids: &[String],
    ) -> Result<HashMap<String, crate::workout_metrics::FirstSetSummary>, PersistenceError> {
        DomainRepository::fetch_first_set_summaries_for_user(self, user_id, workout_exercise_ids)
            .await
    }

    async fn create_workout_for_user(
        &self,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<Workout, PersistenceError> {
        DomainRepository::create_workout_for_user(self, new_workout, user_id).await
    }

    async fn fetch_first_active_workout_read_model_for_user(
        &self,
        user_id: &str,
    ) -> Result<Option<ActiveWorkoutReadModel>, PersistenceError> {
        DomainRepository::fetch_first_active_workout_read_model_for_user(self, user_id).await
    }

    async fn fetch_active_workout_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<ActiveWorkoutReadModel>, PersistenceError> {
        DomainRepository::fetch_active_workout_read_model_for_user(self, workout_id, user_id).await
    }

    async fn create_active_workout_for_user(
        &self,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::create_active_workout_for_user(self, new_workout, user_id).await
    }

    async fn update_active_workout_for_user(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::update_active_workout_for_user(self, workout_id, new_workout, user_id)
            .await
    }

    async fn swap_active_workout_exercise_positions_for_user(
        &self,
        workout_id: &str,
        first: &ActiveWorkoutExercise,
        second: &ActiveWorkoutExercise,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::swap_active_workout_exercise_positions_for_user(
            self, workout_id, first, second, user_id,
        )
        .await
    }

    async fn complete_active_workout_for_user(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::complete_active_workout_for_user(self, workout_id, new_workout, user_id)
            .await
    }

    async fn cancel_active_workout_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        DomainRepository::cancel_active_workout_for_user(self, workout_id, user_id).await
    }

    async fn fetch_max_load_kg_preference_for_user(
        &self,
        user_id: &str,
    ) -> Result<f64, PersistenceError> {
        DomainRepository::fetch_max_load_kg_preference_for_user(self, user_id).await
    }

    async fn fetch_station_profile_loads_for_user(
        &self,
        selected_station_id: &str,
        user_id: &str,
    ) -> Result<Vec<f64>, PersistenceError> {
        DomainRepository::fetch_station_profile_loads_for_user(self, selected_station_id, user_id)
            .await
    }

    async fn fetch_latest_historical_suggestion_for_user(
        &self,
        query: HistoricalSuggestionQuery,
    ) -> Result<Option<HistoricalSuggestionCandidate>, PersistenceError> {
        DomainRepository::fetch_latest_historical_suggestion_for_user(self, query).await
    }

    async fn fetch_reps_progression_history_for_user(
        &self,
        query: RepsProgressionHistoryQuery,
    ) -> Result<Option<RepsProgressionHistorySample>, PersistenceError> {
        DomainRepository::fetch_reps_progression_history_for_user(self, query).await
    }

    async fn fetch_latest_no_load_prior_repetition_value_for_user(
        &self,
        query: NoLoadPriorRepetitionQuery,
    ) -> Result<Option<i32>, PersistenceError> {
        DomainRepository::fetch_latest_no_load_prior_repetition_value_for_user(self, query).await
    }
}

impl StationLoadRepository for DomainRepository {
    async fn fetch_station_profile_loads_for_user_and_gym(
        &self,
        selected_station_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<f64>, PersistenceError> {
        DomainRepository::fetch_station_profile_loads_for_user_and_gym(
            self,
            selected_station_id,
            gym_id,
            user_id,
        )
        .await
    }
}

impl DomainRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_training_plan_for_user(
        &self,
        user_id: &str,
        definition: &TrainingPlanDefinition,
    ) -> Result<TrainingPlanSaveResult, PersistenceError> {
        training_plans::create_training_plan_for_user(self, user_id, definition).await
    }

    pub async fn save_training_plan_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
        definition: &TrainingPlanDefinition,
        create_new_version: bool,
    ) -> Result<TrainingPlanSaveResult, PersistenceError> {
        training_plans::save_training_plan_for_user(
            self,
            training_plan_id,
            user_id,
            definition,
            create_new_version,
        )
        .await
    }

    pub async fn fetch_training_plan_guidance_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<Option<TrainingPlanGuidance>, PersistenceError> {
        training_plans::fetch_training_plan_guidance_for_user(self, training_plan_id, user_id).await
    }

    pub async fn replace_training_plan_guidance_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
        guidance: &TrainingPlanGuidance,
    ) -> Result<(), PersistenceError> {
        training_plans::replace_training_plan_guidance_for_user(
            self,
            training_plan_id,
            user_id,
            guidance,
        )
        .await
    }

    pub async fn count_training_plan_guidance_overrides_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError> {
        training_plans::count_training_plan_guidance_overrides_for_user(
            self,
            training_plan_id,
            user_id,
        )
        .await
    }

    pub async fn fetch_training_plan_detail_for_user(
        &self,
        training_plan_id: &str,
        selected_version_number: Option<i32>,
        selected_gym_id: Option<&str>,
        user_id: &str,
    ) -> Result<Option<TrainingPlanDetail>, PersistenceError> {
        training_plans::fetch_training_plan_detail_for_user(
            self,
            training_plan_id,
            selected_version_number,
            selected_gym_id,
            user_id,
        )
        .await
    }

    pub async fn training_plan_detail_gym_exists_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<bool, PersistenceError> {
        training_plans::training_plan_detail_gym_exists_for_user(self, gym_id, user_id).await
    }

    pub async fn fetch_gym_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<GymSummary>, PersistenceError> {
        gyms::fetch_gym_summaries_for_user(self, user_id, None).await
    }

    pub async fn fetch_gym_summaries_for_user_with_favorite(
        &self,
        user_id: &str,
        favorite_gym_id: Option<&str>,
    ) -> Result<Vec<GymSummary>, PersistenceError> {
        gyms::fetch_gym_summaries_for_user(self, user_id, favorite_gym_id).await
    }

    pub async fn favorite_gym_exists_for_user(
        &self,
        user_id: &str,
        gym_id: &str,
    ) -> Result<bool, PersistenceError> {
        gyms::favorite_gym_exists_for_user(self, user_id, gym_id).await
    }

    pub async fn fetch_gym_detail_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Option<GymDetail>, PersistenceError> {
        gyms::fetch_gym_detail_for_user(self, gym_id, user_id).await
    }

    pub async fn gym_name_exists_for_user(
        &self,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError> {
        gyms::gym_name_exists_for_user(self, user_id, name, excluding_id).await
    }

    pub async fn create_gym_for_user(
        &self,
        user_id: &str,
        new_gym: &NewGym,
    ) -> Result<GymSummary, PersistenceError> {
        gyms::create_gym_for_user(self, user_id, new_gym).await
    }

    pub async fn update_gym_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        update: &GymUpdate,
    ) -> Result<GymSummary, PersistenceError> {
        gyms::update_gym_for_user(self, gym_id, user_id, update).await
    }

    pub async fn delete_gym_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        gyms::delete_gym_for_user(self, gym_id, user_id).await
    }

    pub async fn fetch_gym_station_detail_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<GymStationDetail>, PersistenceError> {
        gyms::fetch_gym_station_detail_for_user(self, gym_id, station_id, user_id).await
    }

    pub async fn fetch_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorStation>, PersistenceError> {
        gyms::fetch_configurator_station_for_user(self, gym_id, station_id, user_id).await
    }
    pub async fn fetch_configurator_stations_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Option<Vec<ConfiguratorStation>>, PersistenceError> {
        gyms::fetch_configurator_stations_for_user(self, gym_id, user_id).await
    }
    pub async fn station_name_exists_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError> {
        gyms::station_name_exists_for_user(self, gym_id, user_id, name, excluding_id).await
    }
    pub async fn create_configurator_station_for_user(
        &self,
        gym_id: &str,
        user_id: &str,
        station: &NewConfiguratorStation,
    ) -> Result<ConfiguratorStation, PersistenceError> {
        gyms::create_configurator_station_for_user(self, gym_id, user_id, station).await
    }
    pub async fn update_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
        update: &ConfiguratorStationUpdate,
    ) -> Result<ConfiguratorStation, PersistenceError> {
        gyms::update_configurator_station_for_user(self, gym_id, station_id, user_id, update).await
    }
    pub async fn delete_configurator_station_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        gyms::delete_configurator_station_for_user(self, gym_id, station_id, user_id).await
    }
    pub async fn fetch_configurator_station_compatibilities_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorStationCompatibilitySelection>, PersistenceError> {
        gyms::fetch_configurator_station_compatibilities_for_user(self, gym_id, station_id, user_id)
            .await
    }
    pub async fn reconcile_configurator_station_compatibilities_for_user(
        &self,
        gym_id: &str,
        station_id: &str,
        user_id: &str,
        variant_ids: &[uuid::Uuid],
    ) -> Result<(), PersistenceError> {
        gyms::reconcile_configurator_station_compatibilities_for_user(
            self,
            gym_id,
            station_id,
            user_id,
            variant_ids,
        )
        .await
    }
    pub async fn fetch_configurator_exercise_variant_compatibilities_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
    ) -> Result<Option<ConfiguratorExerciseVariantCompatibilitySelection>, PersistenceError> {
        gyms::fetch_configurator_exercise_variant_compatibilities_for_user(
            self,
            exercise_id,
            variant_id,
            user_id,
        )
        .await
    }
    pub async fn reconcile_configurator_exercise_variant_compatibilities_for_user(
        &self,
        exercise_id: &str,
        variant_id: &str,
        user_id: &str,
        station_ids: &[uuid::Uuid],
    ) -> Result<(), PersistenceError> {
        gyms::reconcile_configurator_exercise_variant_compatibilities_for_user(
            self,
            exercise_id,
            variant_id,
            user_id,
            station_ids,
        )
        .await
    }

    pub async fn fetch_load_profile_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<LoadProfileSummary>, PersistenceError> {
        load_profiles::fetch_load_profile_summaries_for_user(self, user_id).await
    }

    pub async fn fetch_load_profile_detail_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
    ) -> Result<Option<LoadProfileDetail>, PersistenceError> {
        load_profiles::fetch_load_profile_detail_for_user(self, load_profile_id, user_id).await
    }

    pub async fn load_profile_name_exists_for_user(
        &self,
        user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> Result<bool, PersistenceError> {
        load_profiles::load_profile_name_exists_for_user(self, user_id, name, excluding_id).await
    }

    pub async fn create_load_profile_for_user(
        &self,
        user_id: &str,
        new_load_profile: &NewLoadProfile,
    ) -> Result<LoadProfileSummary, PersistenceError> {
        load_profiles::create_load_profile_for_user(self, user_id, new_load_profile).await
    }

    pub async fn update_load_profile_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
        update: &LoadProfileUpdate,
    ) -> Result<LoadProfileSummary, PersistenceError> {
        load_profiles::update_load_profile_for_user(self, load_profile_id, user_id, update).await
    }

    pub async fn delete_load_profile_for_user(
        &self,
        load_profile_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        load_profiles::delete_load_profile_for_user(self, load_profile_id, user_id).await
    }

    pub async fn fetch_training_plan_exercise_variant_summaries_for_user(
        &self,
        training_plan_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError> {
        training_plans::fetch_training_plan_exercise_variant_summaries_for_user(
            self,
            training_plan_id,
            gym_id,
            user_id,
        )
        .await
    }

    pub async fn fetch_training_plan_exercise_variant_summaries_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError> {
        training_plans::fetch_training_plan_exercise_variant_summaries_for_active_workout_for_user(
            self,
            training_plan_id,
            active_workout_id,
            gym_id,
            user_id,
        )
        .await
    }

    pub async fn fetch_training_plan_summaries_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<TrainingPlanSummary>, PersistenceError> {
        training_plans::fetch_training_plan_summaries_for_user(self, user_id).await
    }

    pub async fn fetch_training_plan_exercise_ids_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<HashSet<String>, PersistenceError> {
        training_plans::fetch_training_plan_exercise_ids_for_user(self, training_plan_id, user_id)
            .await
    }

    pub async fn fetch_training_plan_exercise_ids_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        user_id: &str,
    ) -> Result<HashSet<String>, PersistenceError> {
        training_plans::fetch_training_plan_exercise_ids_for_active_workout_for_user(
            self,
            training_plan_id,
            active_workout_id,
            user_id,
        )
        .await
    }

    pub async fn fetch_training_plan_exercise_count_for_user(
        &self,
        training_plan_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError> {
        training_plans::fetch_training_plan_exercise_count_for_user(self, training_plan_id, user_id)
            .await
    }

    pub async fn fetch_training_plan_exercise_count_for_active_workout_for_user(
        &self,
        training_plan_id: &str,
        active_workout_id: &str,
        user_id: &str,
    ) -> Result<i64, PersistenceError> {
        training_plans::fetch_training_plan_exercise_count_for_active_workout_for_user(
            self,
            training_plan_id,
            active_workout_id,
            user_id,
        )
        .await
    }

    pub(crate) async fn fetch_workout_summary_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<WorkoutSummaryReadModel>, PersistenceError> {
        workouts::fetch_workout_summary(self, workout_id, user_id).await
    }

    pub(crate) async fn fetch_workout_detail_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<WorkoutDetailReadModel>, PersistenceError> {
        workouts::fetch_workout_detail(self, workout_id, user_id).await
    }

    pub async fn fetch_workout_history_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<WorkoutHistorySummary>, PersistenceError> {
        workouts::fetch_workout_history(self, user_id).await
    }

    pub(crate) async fn fetch_workout_progress_read_models_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<WorkoutProgressReadModel>, PersistenceError> {
        workouts::fetch_workout_progress_read_models(self, user_id).await
    }

    pub(crate) async fn fetch_in_window_exercise_performance_samples_for_user(
        &self,
        user_id: &str,
    ) -> Result<Vec<crate::workout_metrics::ExercisePerformanceSample>, PersistenceError> {
        workouts::fetch_in_window_exercise_performance_samples(self, user_id).await
    }

    pub(crate) async fn fetch_strength_sample_rows_12m_for_user(
        &self,
        user_id: &str,
        variant_ids: &[String],
    ) -> Result<Vec<crate::workout_metrics::StrengthSampleSetRow>, PersistenceError> {
        workouts::fetch_strength_sample_rows_12m(self, user_id, variant_ids).await
    }

    pub(crate) async fn fetch_first_set_summaries_for_user(
        &self,
        user_id: &str,
        workout_exercise_ids: &[String],
    ) -> Result<HashMap<String, crate::workout_metrics::FirstSetSummary>, PersistenceError> {
        workouts::fetch_first_set_summaries(self, user_id, workout_exercise_ids).await
    }

    pub async fn fetch_historical_baseline_max_by_workout_exercise_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<HashMap<String, i32>, PersistenceError> {
        workouts::fetch_historical_baseline_max_by_workout_exercise(self, workout_id, user_id).await
    }

    pub async fn create_workout_for_user(
        &self,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<Workout, PersistenceError> {
        workouts::create_workout(self, new_workout, user_id).await
    }

    pub async fn fetch_workout_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<Workout>, PersistenceError> {
        workouts::fetch_workout(self, workout_id, user_id).await
    }

    pub async fn create_active_workout_for_user(
        &self,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        active_workouts::create_active_workout(self, new_workout, user_id).await
    }

    pub async fn update_active_workout_for_user(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        active_workouts::update_active_workout(self, workout_id, new_workout, user_id).await
    }

    pub async fn swap_active_workout_exercise_positions_for_user(
        &self,
        workout_id: &str,
        first: &ActiveWorkoutExercise,
        second: &ActiveWorkoutExercise,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        active_workouts::swap_active_workout_exercise_positions(
            self, workout_id, first, second, user_id,
        )
        .await
    }

    pub async fn complete_active_workout_for_user(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        active_workouts::complete_active_workout(self, workout_id, new_workout, user_id).await
    }

    pub async fn cancel_active_workout_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<(), PersistenceError> {
        active_workouts::cancel_active_workout(self, workout_id, user_id).await
    }

    pub(crate) async fn fetch_first_active_workout_read_model_for_user(
        &self,
        user_id: &str,
    ) -> Result<Option<ActiveWorkoutReadModel>, PersistenceError> {
        active_workouts::fetch_first_active_workout(self, user_id).await
    }

    pub(crate) async fn fetch_active_workout_read_model_for_user(
        &self,
        workout_id: &str,
        user_id: &str,
    ) -> Result<Option<ActiveWorkoutReadModel>, PersistenceError> {
        active_workouts::fetch_active_workout(self, workout_id, user_id).await
    }

    pub async fn fetch_session_history(
        &self,
        query: SessionHistoryQuery<'_>,
    ) -> Result<Vec<ExerciseSession>, PersistenceError> {
        Ok(suggestions::fetch_sessions(self, query, false, 2)
            .await?
            .into_iter()
            .map(|(_, session)| session)
            .collect())
    }

    pub async fn fetch_latest_session_at_other_station(
        &self,
        query: SessionHistoryQuery<'_>,
    ) -> Result<Option<OtherStationSession>, PersistenceError> {
        Ok(suggestions::fetch_sessions(self, query, true, 1)
            .await?
            .into_iter()
            .next()
            .and_then(|(station_name, session)| {
                station_name.map(|station_name| OtherStationSession {
                    station_name,
                    session,
                })
            }))
    }

    pub(crate) async fn fetch_latest_historical_suggestion_for_user(
        &self,
        query: HistoricalSuggestionQuery,
    ) -> Result<Option<HistoricalSuggestionCandidate>, PersistenceError> {
        suggestions::fetch_latest_historical_suggestion(self, query).await
    }

    pub(crate) async fn fetch_reps_progression_history_for_user(
        &self,
        query: RepsProgressionHistoryQuery,
    ) -> Result<Option<RepsProgressionHistorySample>, PersistenceError> {
        active_workouts::fetch_reps_progression_history(self, query).await
    }

    pub(crate) async fn fetch_latest_no_load_prior_repetition_value_for_user(
        &self,
        query: NoLoadPriorRepetitionQuery,
    ) -> Result<Option<i32>, PersistenceError> {
        active_workouts::fetch_latest_no_load_prior_set_repetition_value(self, query).await
    }

    pub async fn fetch_station_profile_loads_for_user(
        &self,
        selected_station_id: &str,
        user_id: &str,
    ) -> Result<Vec<f64>, PersistenceError> {
        suggestions::fetch_station_profile_loads_for_user(self, selected_station_id, user_id).await
    }

    pub async fn fetch_station_profile_loads_for_user_and_gym(
        &self,
        selected_station_id: &str,
        gym_id: &str,
        user_id: &str,
    ) -> Result<Vec<f64>, PersistenceError> {
        suggestions::fetch_station_profile_loads_for_user_and_gym(
            self,
            selected_station_id,
            user_id,
            Some(gym_id),
        )
        .await
    }

    pub fn load_profile_definition_to_kg(
        definition: &sqlx::types::JsonValue,
        weight_unit: &str,
    ) -> Result<Vec<f64>, PersistenceError> {
        load_profiles::load_profile_definition_to_kg(definition, weight_unit)
    }

    pub fn load_profile_definition_to_kg_capped(
        definition: &sqlx::types::JsonValue,
        weight_unit: &str,
        max_load_kg: f64,
    ) -> Result<Vec<f64>, PersistenceError> {
        load_profiles::load_profile_definition_to_kg_capped(definition, weight_unit, max_load_kg)
    }

    #[must_use]
    pub fn snap_to_profile_load(profile_loads_kg: &[f64], current_load_kg: f64) -> Option<f64> {
        crate::workout_suggestion_logic::snap_to_profile_load(profile_loads_kg, current_load_kg)
    }

    pub async fn fetch_active_user_secret(
        &self,
        login: &str,
    ) -> Result<Option<ActiveUserSecret>, PersistenceError> {
        auth::fetch_active_user_secret(self, login).await
    }

    pub async fn create_login_session(
        &self,
        secret_id: &str,
        user_id: &str,
        session_token_hash: &str,
        user_agent: Option<&str>,
    ) -> Result<(), PersistenceError> {
        auth::create_login_session(self, secret_id, user_id, session_token_hash, user_agent).await
    }

    pub async fn fetch_login_attempt_state(
        &self,
        attempt_key: &str,
        window_seconds: i32,
    ) -> Result<Option<LoginAttemptState>, PersistenceError> {
        auth::fetch_login_attempt_state(self, attempt_key, window_seconds).await
    }

    pub async fn record_failed_login_attempt(
        &self,
        attempt_key: &str,
        window_seconds: i32,
        lockout_threshold: i32,
        lockout_seconds: i32,
    ) -> Result<LoginAttemptState, PersistenceError> {
        auth::record_failed_login_attempt(
            self,
            attempt_key,
            window_seconds,
            lockout_threshold,
            lockout_seconds,
        )
        .await
    }

    pub async fn clear_login_attempt_state(
        &self,
        attempt_key: &str,
    ) -> Result<(), PersistenceError> {
        auth::clear_login_attempt_state(self, attempt_key).await
    }

    pub async fn fetch_active_user_secret_for_user(
        &self,
        user_id: &str,
    ) -> Result<Option<ActiveUserSecret>, PersistenceError> {
        auth::fetch_active_user_secret_for_user(self, user_id).await
    }

    pub async fn rotate_user_secret(
        &self,
        user_id: &str,
        active_secret_id: &str,
        replacement_secret_hash: &str,
    ) -> Result<(), PersistenceError> {
        auth::rotate_user_secret(self, user_id, active_secret_id, replacement_secret_hash).await
    }

    pub async fn touch_session(
        &self,
        session_token_hash: &str,
    ) -> Result<Option<AuthenticatedSession>, PersistenceError> {
        auth::touch_session(self, session_token_hash).await
    }

    pub async fn revoke_session(
        &self,
        session_token_hash: &str,
        revoke_reason: &str,
    ) -> Result<(), PersistenceError> {
        auth::revoke_session(self, session_token_hash, revoke_reason).await
    }

    pub async fn update_session_display_name(
        &self,
        user_id: &str,
        display_name: &str,
    ) -> Result<Option<AuthenticatedSession>, PersistenceError> {
        auth::update_session_display_name(self, user_id, display_name).await
    }

    pub async fn fetch_favorite_gym_preference_for_user(
        &self,
        user_id: &str,
    ) -> Result<Option<String>, PersistenceError> {
        auth::fetch_favorite_gym_preference(self, user_id).await
    }

    pub async fn update_favorite_gym_preference_for_user(
        &self,
        user_id: &str,
        favorite_gym_id: Option<&str>,
    ) -> Result<Option<String>, PersistenceError> {
        auth::update_favorite_gym_preference(self, user_id, favorite_gym_id).await
    }

    pub async fn update_max_load_kg_preference_for_user(
        &self,
        user_id: &str,
        max_load_kg: f64,
    ) -> Result<f64, PersistenceError> {
        auth::update_max_load_kg_preference(self, user_id, max_load_kg).await
    }

    pub async fn fetch_max_load_kg_preference_for_user(
        &self,
        user_id: &str,
    ) -> Result<f64, PersistenceError> {
        auth::fetch_max_load_kg_preference(self, user_id).await
    }

    pub async fn increment_side_menu_middle_click_count_for_user(
        &self,
        user_id: &str,
        screen: SideMenuMiddleScreen,
    ) -> Result<SideMenuMiddleClickCounts, PersistenceError> {
        auth::increment_side_menu_middle_click_count(self, user_id, screen).await
    }
}
