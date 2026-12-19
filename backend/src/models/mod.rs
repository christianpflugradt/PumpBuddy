// Generated OpenAPI model wiring.
// Refresh with `tools/generate-api-clients.sh`.

pub mod active_workout {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout.rs"
    ));
}

pub mod exercise_create_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/exercise_create_request.rs"
    ));
}
pub use exercise_create_request::ExerciseCreateRequest;
pub mod exercise_update_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/exercise_update_request.rs"
    ));
}
pub use exercise_update_request::ExerciseUpdateRequest;
pub mod exercise_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/exercise_summary.rs"
    ));
}
pub use exercise_summary::ExerciseSummary;
pub mod exercise_variant {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/exercise_variant.rs"
    ));
}
pub use exercise_variant::ExerciseVariant;
pub mod exercise_variant_create_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/exercise_variant_create_request.rs"
    ));
}
pub use exercise_variant_create_request::ExerciseVariantCreateRequest;
pub mod exercise_variant_update_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/exercise_variant_update_request.rs"
    ));
}
pub use active_workout::ActiveWorkout;
pub use exercise_variant_update_request::ExerciseVariantUpdateRequest;

pub mod training_plan_definition_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_definition_request.rs"
    ));
}
pub use training_plan_definition_request::TrainingPlanDefinitionRequest;

pub mod training_plan_exercise_definition_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_exercise_definition_request.rs"
    ));
}
pub use training_plan_exercise_definition_request::TrainingPlanExerciseDefinitionRequest;

pub mod training_plan_guidance_values {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_guidance_values.rs"
    ));
}
pub use training_plan_guidance_values::TrainingPlanGuidanceValues;

pub mod training_plan_exercise_variant_guidance_override {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_exercise_variant_guidance_override.rs"
    ));
}
pub use training_plan_exercise_variant_guidance_override::TrainingPlanExerciseVariantGuidanceOverride;

pub mod training_plan_exercise_guidance {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_exercise_guidance.rs"
    ));
}
pub use training_plan_exercise_guidance::TrainingPlanExerciseGuidance;

pub mod training_plan_guidance {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_guidance.rs"
    ));
}
pub use training_plan_guidance::TrainingPlanGuidance;

pub mod training_plan_save_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_save_response.rs"
    ));
}
pub use training_plan_save_response::TrainingPlanSaveResponse;

pub mod training_plan_save_impact_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_save_impact_response.rs"
    ));
}
pub use training_plan_save_impact_response::TrainingPlanSaveImpactResponse;

pub mod active_workout_exercise {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_exercise.rs"
    ));
}
pub use active_workout_exercise::ActiveWorkoutExercise;

pub mod active_workout_exercise_input {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_exercise_input.rs"
    ));
}
pub use active_workout_exercise_input::ActiveWorkoutExerciseInput;

pub mod active_workout_next_set_hint {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_next_set_hint.rs"
    ));
}
pub use active_workout_next_set_hint::ActiveWorkoutNextSetHint;

pub mod active_workout_progress_payload {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_progress_payload.rs"
    ));
}
pub use active_workout_progress_payload::ActiveWorkoutProgressPayload;

pub mod active_workout_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_response.rs"
    ));
}
pub use active_workout_response::ActiveWorkoutResponse;

pub mod active_workout_set {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_set.rs"
    ));
}
pub use active_workout_set::ActiveWorkoutSet;

pub mod active_workout_set_alternative {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_set_alternative.rs"
    ));
}
pub use active_workout_set_alternative::ActiveWorkoutSetAlternative;

pub mod active_workout_other_station_hint {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_other_station_hint.rs"
    ));
}
pub use active_workout_other_station_hint::ActiveWorkoutOtherStationHint;

pub mod active_workout_set_draft_input {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_set_draft_input.rs"
    ));
}
pub use active_workout_set_draft_input::ActiveWorkoutSetDraftInput;

pub mod active_workout_set_input {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/active_workout_set_input.rs"
    ));
}
pub use active_workout_set_input::ActiveWorkoutSetInput;

pub mod auth_increment_side_menu_middle_click_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/auth_increment_side_menu_middle_click_request.rs"
    ));
}
pub use auth_increment_side_menu_middle_click_request::AuthIncrementSideMenuMiddleClickRequest;

pub mod auth_login_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/auth_login_request.rs"
    ));
}
pub use auth_login_request::AuthLoginRequest;

pub mod auth_login_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/auth_login_response.rs"
    ));
}
pub use auth_login_response::AuthLoginResponse;

pub mod auth_session_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/auth_session_response.rs"
    ));
}
pub use auth_session_response::AuthSessionResponse;

pub mod auth_session_user {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/auth_session_user.rs"
    ));
}
pub use auth_session_user::AuthSessionUser;

pub mod auth_update_display_name_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/auth_update_display_name_request.rs"
    ));
}
pub use auth_update_display_name_request::AuthUpdateDisplayNameRequest;

pub mod auth_update_password_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/auth_update_password_request.rs"
    ));
}
pub use auth_update_password_request::AuthUpdatePasswordRequest;

pub mod complete_active_workout_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/complete_active_workout_request.rs"
    ));
}
pub use complete_active_workout_request::CompleteActiveWorkoutRequest;

pub mod completed_active_workout_set {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/completed_active_workout_set.rs"
    ));
}
pub use completed_active_workout_set::CompletedActiveWorkoutSet;

pub mod configurator_station_create_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_station_create_request.rs"
    ));
}
pub use configurator_station_create_request::ConfiguratorStationCreateRequest;
pub mod configurator_station_load_profile {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_station_load_profile.rs"
    ));
}
pub use configurator_station_load_profile::ConfiguratorStationLoadProfile;
pub mod configurator_station_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_station_response.rs"
    ));
}
pub use configurator_station_response::ConfiguratorStationResponse;
pub mod configurator_station_update_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_station_update_request.rs"
    ));
}
pub use configurator_station_update_request::ConfiguratorStationUpdateRequest;

pub mod configurator_station_compatibility_variant {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_station_compatibility_variant.rs"
    ));
}
pub use configurator_station_compatibility_variant::ConfiguratorStationCompatibilityVariant;
pub mod configurator_station_compatibility_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_station_compatibility_response.rs"
    ));
}
pub use configurator_station_compatibility_response::ConfiguratorStationCompatibilityResponse;
pub mod configurator_station_compatibility_selection_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_station_compatibility_selection_request.rs"
    ));
}
pub use configurator_station_compatibility_selection_request::ConfiguratorStationCompatibilitySelectionRequest;

pub mod configurator_exercise_variant_compatibility_station {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_exercise_variant_compatibility_station.rs"
    ));
}
pub use configurator_exercise_variant_compatibility_station::ConfiguratorExerciseVariantCompatibilityStation;
pub mod configurator_exercise_variant_compatibility_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_exercise_variant_compatibility_response.rs"
    ));
}
pub use configurator_exercise_variant_compatibility_response::ConfiguratorExerciseVariantCompatibilityResponse;
pub mod configurator_exercise_variant_compatibility_selection_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/configurator_exercise_variant_compatibility_selection_request.rs"
    ));
}
pub use configurator_exercise_variant_compatibility_selection_request::ConfiguratorExerciseVariantCompatibilitySelectionRequest;

pub mod confirm_active_workout_set_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/confirm_active_workout_set_request.rs"
    ));
}
pub use confirm_active_workout_set_request::ConfirmActiveWorkoutSetRequest;

pub mod create_active_workout_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/create_active_workout_request.rs"
    ));
}
pub use create_active_workout_request::CreateActiveWorkoutRequest;

pub mod create_workout_exercise_input {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/create_workout_exercise_input.rs"
    ));
}
pub use create_workout_exercise_input::CreateWorkoutExerciseInput;

pub mod create_workout_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/create_workout_request.rs"
    ));
}
pub use create_workout_request::CreateWorkoutRequest;

pub mod create_workout_set_input {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/create_workout_set_input.rs"
    ));
}
pub use create_workout_set_input::CreateWorkoutSetInput;

pub mod postpone_active_workout_exercise_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/postpone_active_workout_exercise_request.rs"
    ));
}
pub use postpone_active_workout_exercise_request::PostponeActiveWorkoutExerciseRequest;

pub mod reopen_active_workout_exercise_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/reopen_active_workout_exercise_request.rs"
    ));
}
pub use reopen_active_workout_exercise_request::ReopenActiveWorkoutExerciseRequest;

pub mod select_active_workout_exercise_option_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/select_active_workout_exercise_option_request.rs"
    ));
}
pub use select_active_workout_exercise_option_request::SelectActiveWorkoutExerciseOptionRequest;

pub mod skip_active_workout_exercise_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/skip_active_workout_exercise_request.rs"
    ));
}
pub use skip_active_workout_exercise_request::SkipActiveWorkoutExerciseRequest;

pub mod error_details {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/error_details.rs"
    ));
}
pub use error_details::ErrorDetails;

pub mod error_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/error_response.rs"
    ));
}
pub use error_response::ErrorResponse;

pub mod gym_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_summary.rs"
    ));
}
pub use gym_summary::GymSummary;

pub mod gym_create_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_create_request.rs"
    ));
}
pub use gym_create_request::GymCreateRequest;

pub mod gym_update_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_update_request.rs"
    ));
}
pub use gym_update_request::GymUpdateRequest;

pub mod gym_detail_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_detail_response.rs"
    ));
}
pub use gym_detail_response::GymDetailResponse;

pub mod gym_exercise_group {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_exercise_group.rs"
    ));
}
pub use gym_exercise_group::GymExerciseGroup;

pub mod gym_exercise_variant_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_exercise_variant_summary.rs"
    ));
}
pub use gym_exercise_variant_summary::GymExerciseVariantSummary;

pub mod gym_load_profile_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_load_profile_summary.rs"
    ));
}
pub use gym_load_profile_summary::GymLoadProfileSummary;

pub mod gym_station_detail_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_station_detail_response.rs"
    ));
}
pub use gym_station_detail_response::GymStationDetailResponse;

pub mod gym_station_exercise_group {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_station_exercise_group.rs"
    ));
}
pub use gym_station_exercise_group::GymStationExerciseGroup;

pub mod gym_station_exercise_variant_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_station_exercise_variant_summary.rs"
    ));
}
pub use gym_station_exercise_variant_summary::GymStationExerciseVariantSummary;

pub mod gym_station_option {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_station_option.rs"
    ));
}
pub use gym_station_option::GymStationOption;

pub mod gym_station_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/gym_station_summary.rs"
    ));
}
pub use gym_station_summary::GymStationSummary;

pub mod load_profile_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/load_profile_summary.rs"
    ));
}
pub use load_profile_summary::LoadProfileSummary;

pub mod load_profile_create_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/load_profile_create_request.rs"
    ));
}
pub use load_profile_create_request::LoadProfileCreateRequest;

pub mod load_profile_definition {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/load_profile_definition.rs"
    ));
}
pub use load_profile_definition::LoadProfileDefinition;

pub mod load_profile_detail_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/load_profile_detail_response.rs"
    ));
}
pub use load_profile_detail_response::LoadProfileDetailResponse;

pub mod load_profile_update_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/load_profile_update_request.rs"
    ));
}
pub use load_profile_update_request::LoadProfileUpdateRequest;

pub mod missing_exercise_detail {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/missing_exercise_detail.rs"
    ));
}
pub use missing_exercise_detail::MissingExerciseDetail;

pub mod side_menu_middle_click_counts {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/side_menu_middle_click_counts.rs"
    ));
}
pub use side_menu_middle_click_counts::SideMenuMiddleClickCounts;

pub mod training_plan_detail_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_detail_response.rs"
    ));
}
pub use training_plan_detail_response::TrainingPlanDetailResponse;

pub mod training_plan_version_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_version_summary.rs"
    ));
}
pub use training_plan_version_summary::TrainingPlanVersionSummary;

pub mod training_plan_exercise_detail {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_exercise_detail.rs"
    ));
}
pub use training_plan_exercise_detail::TrainingPlanExerciseDetail;

pub mod training_plan_exercise_variant_detail {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_exercise_variant_detail.rs"
    ));
}
pub use training_plan_exercise_variant_detail::TrainingPlanExerciseVariantDetail;

pub mod training_plan_exercise_variant_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_exercise_variant_summary.rs"
    ));
}
pub use training_plan_exercise_variant_summary::TrainingPlanExerciseVariantSummary;

pub mod training_plan_exercise_variants_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_exercise_variants_response.rs"
    ));
}
pub use training_plan_exercise_variants_response::TrainingPlanExerciseVariantsResponse;

pub mod training_plan_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/training_plan_summary.rs"
    ));
}
pub use training_plan_summary::TrainingPlanSummary;

pub mod update_active_workout_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/update_active_workout_request.rs"
    ));
}
pub use update_active_workout_request::UpdateActiveWorkoutRequest;

pub mod workout_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_summary.rs"
    ));
}
pub use workout_summary::WorkoutSummary;

pub mod workout_detail_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_detail_response.rs"
    ));
}
pub use workout_detail_response::WorkoutDetailResponse;

pub mod workout_detail_hero {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_detail_hero.rs"
    ));
}
pub use workout_detail_hero::WorkoutDetailHero;

pub mod workout_detail_completion_stats {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_detail_completion_stats.rs"
    ));
}
pub use workout_detail_completion_stats::WorkoutDetailCompletionStats;

pub mod workout_detail_exercise {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_detail_exercise.rs"
    ));
}
pub use workout_detail_exercise::WorkoutDetailExercise;

pub mod workout_detail_set_line {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_detail_set_line.rs"
    ));
}
pub use workout_detail_set_line::WorkoutDetailSetLine;

pub mod workout_exercises_performance_group {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_performance_group.rs"
    ));
}
pub use workout_exercises_performance_group::WorkoutExercisesPerformanceGroup;

pub mod workout_exercises_performance_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_performance_response.rs"
    ));
}
pub use workout_exercises_performance_response::WorkoutExercisesPerformanceResponse;

pub mod workout_exercises_performance_row {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_performance_row.rs"
    ));
}
pub use workout_exercises_performance_row::WorkoutExercisesPerformanceRow;

pub mod workout_exercises_personal_record_entry {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_personal_record_entry.rs"
    ));
}
pub use workout_exercises_personal_record_entry::WorkoutExercisesPersonalRecordEntry;

pub mod workout_exercises_personal_records12m {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_personal_records12m.rs"
    ));
}
pub use workout_exercises_personal_records12m::WorkoutExercisesPersonalRecords12m;

pub mod workout_exercises_score_trend_point {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_score_trend_point.rs"
    ));
}
pub use workout_exercises_score_trend_point::WorkoutExercisesScoreTrendPoint;

pub mod workout_exercises_score_trend30d {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_score_trend30d.rs"
    ));
}
pub use workout_exercises_score_trend30d::WorkoutExercisesScoreTrend30d;

pub mod workout_exercises_strength_metric_mode {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_strength_metric_mode.rs"
    ));
}
pub use workout_exercises_strength_metric_mode::WorkoutExercisesStrengthMetricMode;

pub mod workout_exercises_strength_point {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_strength_point.rs"
    ));
}
pub use workout_exercises_strength_point::WorkoutExercisesStrengthPoint;

pub mod workout_exercises_strength_progression12m {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_exercises_strength_progression12m.rs"
    ));
}
pub use workout_exercises_strength_progression12m::WorkoutExercisesStrengthProgression12m;

pub mod workout_history_summary {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_history_summary.rs"
    ));
}
pub use workout_history_summary::WorkoutHistorySummary;

pub mod workout_progress_entry {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_progress_entry.rs"
    ));
}
pub use workout_progress_entry::WorkoutProgressEntry;

pub mod workout_progress_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/workout_progress_response.rs"
    ));
}
pub use workout_progress_response::WorkoutProgressResponse;

pub mod strava_authorization_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_authorization_response.rs"
    ));
}
pub use strava_authorization_response::StravaAuthorizationResponse;

pub mod strava_settings_response {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_settings_response.rs"
    ));
}
pub use strava_settings_response::StravaSettingsResponse;

pub mod strava_settings_update_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_settings_update_request.rs"
    ));
}
pub use strava_settings_update_request::StravaSettingsUpdateRequest;

pub mod strava_sharing_options {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_sharing_options.rs"
    ));
}
pub use strava_sharing_options::StravaSharingOptions;

pub mod strava_exercise_type {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_exercise_type.rs"
    ));
}
pub use strava_exercise_type::StravaExerciseType;

pub mod strava_exercise_mapping_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_exercise_mapping_request.rs"
    ));
}
pub use strava_exercise_mapping_request::StravaExerciseMappingRequest;

pub mod strava_mapping_source {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_mapping_source.rs"
    ));
}
pub use strava_mapping_source::StravaMappingSource;

pub mod strava_mapping_status {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_mapping_status.rs"
    ));
}
pub use strava_mapping_status::StravaMappingStatus;

pub mod strava_exercise_mapping_variant {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_exercise_mapping_variant.rs"
    ));
}
pub use strava_exercise_mapping_variant::StravaExerciseMappingVariant;

pub mod strava_exercise_mapping {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_exercise_mapping.rs"
    ));
}
pub use strava_exercise_mapping::StravaExerciseMapping;

pub mod share_workout_on_strava_request {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/share_workout_on_strava_request.rs"
    ));
}
pub use share_workout_on_strava_request::ShareWorkoutOnStravaRequest;

pub mod strava_share {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_share.rs"
    ));
}
pub use strava_share::StravaShare;

pub mod strava_unmapped_entry {
    include!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/target/generated/openapi/rust/src/models/strava_unmapped_entry.rs"
    ));
}
pub use strava_unmapped_entry::StravaUnmappedEntry;
