use crate::application::workouts::{
    ActiveWorkoutAdvanceCommand, ActiveWorkoutCompletionCommand,
    ActiveWorkoutOptionSelectionCommand, ActiveWorkoutPostponeCommand, ActiveWorkoutReopenCommand,
    ActiveWorkoutSkipCommand, ActiveWorkoutStartCommand,
};
use crate::domain::{
    ActiveWorkout as DomainActiveWorkout, ActiveWorkoutExercise as DomainActiveWorkoutExercise,
    ActiveWorkoutSet as DomainActiveWorkoutSet,
    CompletedActiveWorkoutSet as DomainCompletedActiveWorkoutSet, ConfiguratorStationUpdate,
    ExerciseUpdate, ExerciseVariantUpdate, GymUpdate, LoadProfileDefinitionInput,
    LoadProfileUpdate, NewConfiguratorStation, NewExercise, NewExerciseVariant, NewGym,
    NewLoadProfile, NewWorkout, NewWorkoutExercise, NewWorkoutSet, SuggestionBasis,
    TrainingPlanDefinition, TrainingPlanExerciseDefinition, TrainingPlanExerciseGuidance,
    TrainingPlanExerciseVariantGuidanceOverride, TrainingPlanGuidance, TrainingPlanGuidanceValues,
    TrainingPlanSaveRequest, WorkoutDetail as DomainWorkoutDetail,
    WorkoutDetailExercise as DomainWorkoutDetailExercise,
    WorkoutDetailSetLine as DomainWorkoutDetailSetLine,
    WorkoutExercisesPerformanceGroup as DomainWorkoutExercisesPerformanceGroup,
    WorkoutExercisesPerformanceRow as DomainWorkoutExercisesPerformanceRow,
    WorkoutHistorySummary as DomainWorkoutHistorySummary,
    WorkoutProgressEntry as DomainWorkoutProgressEntry, WorkoutSummary as DomainWorkoutSummary,
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

use super::boundary::{
    EnumTranslationError, LoadInputMode, RepetitionKind, SetTrackingMode, load_input_mode_optional,
    repetition_kind, repetition_kind_optional, set_tracking_mode, set_tracking_mode_optional,
};
use super::error::ApiError;

pub use crate::models::active_workout::ActiveWorkout as ActiveWorkoutDetailResponse;
pub use crate::models::active_workout_exercise::ActiveWorkoutExercise as ActiveWorkoutExerciseResponse;
use crate::models::active_workout_exercise::LoadInputMode as ActiveWorkoutExerciseLoadInputModeResponse;
use crate::models::active_workout_exercise::SetTrackingMode as ActiveWorkoutExerciseSetTrackingModeResponse;
pub use crate::models::active_workout_next_set_hint::ActiveWorkoutNextSetHint as ActiveWorkoutNextSetHintResponse;
use crate::models::active_workout_next_set_hint::SetSide as ActiveWorkoutNextSetSideResponse;
pub use crate::models::active_workout_other_station_hint::ActiveWorkoutOtherStationHint as ActiveWorkoutOtherStationHintResponse;
pub use crate::models::active_workout_response::ActiveWorkoutResponse;
pub use crate::models::active_workout_set::ActiveWorkoutSet as ActiveWorkoutSetResponse;
use crate::models::active_workout_set::Basis as ActiveWorkoutSetBasisResponse;
use crate::models::active_workout_set::RepetitionKind as ActiveWorkoutSetRepetitionKindResponse;
use crate::models::active_workout_set::SetSide as ActiveWorkoutSetSideResponse;
pub use crate::models::active_workout_set_alternative::ActiveWorkoutSetAlternative as ActiveWorkoutSetAlternativeResponse;
pub use crate::models::active_workout_set_draft_input::ActiveWorkoutSetDraftInput;
pub use crate::models::auth_increment_side_menu_middle_click_request::AuthIncrementSideMenuMiddleClickRequest;
pub use crate::models::auth_login_request::AuthLoginRequest;
pub use crate::models::auth_login_response::AuthLoginResponse;
pub use crate::models::auth_session_response::AuthSessionResponse;
pub use crate::models::auth_session_user::AuthSessionUser as AuthSessionUserResponse;
pub use crate::models::auth_update_display_name_request::AuthUpdateDisplayNameRequest;
pub use crate::models::auth_update_password_request::AuthUpdatePasswordRequest;
pub use crate::models::complete_active_workout_request::CompleteActiveWorkoutRequest;
pub use crate::models::completed_active_workout_set::CompletedActiveWorkoutSet as CompletedActiveWorkoutSetResponse;
use crate::models::completed_active_workout_set::RepetitionKind as CompletedActiveWorkoutSetRepetitionKindResponse;
use crate::models::completed_active_workout_set::SetSide as CompletedActiveWorkoutSetSideResponse;
pub use crate::models::configurator_exercise_variant_compatibility_response::ConfiguratorExerciseVariantCompatibilityResponse;
pub use crate::models::configurator_exercise_variant_compatibility_selection_request::ConfiguratorExerciseVariantCompatibilitySelectionRequest;
pub use crate::models::configurator_exercise_variant_compatibility_station::ConfiguratorExerciseVariantCompatibilityStation as ConfiguratorExerciseVariantCompatibilityStationResponse;
pub use crate::models::configurator_station_compatibility_response::ConfiguratorStationCompatibilityResponse;
pub use crate::models::configurator_station_compatibility_selection_request::ConfiguratorStationCompatibilitySelectionRequest;
pub use crate::models::configurator_station_compatibility_variant::ConfiguratorStationCompatibilityVariant as ConfiguratorStationCompatibilityVariantResponse;
pub use crate::models::configurator_station_create_request::ConfiguratorStationCreateRequest;
pub use crate::models::configurator_station_load_profile::ConfiguratorStationLoadProfile as ConfiguratorStationLoadProfileResponse;
pub use crate::models::configurator_station_response::ConfiguratorStationResponse;
pub use crate::models::configurator_station_update_request::ConfiguratorStationUpdateRequest;
pub use crate::models::confirm_active_workout_set_request::ConfirmActiveWorkoutSetRequest;
pub use crate::models::create_active_workout_request::CreateActiveWorkoutRequest;
pub use crate::models::create_workout_request::CreateWorkoutRequest;
pub use crate::models::create_workout_set_input::CreateWorkoutSetInput;
pub use crate::models::exercise_create_request::ExerciseCreateRequest;
pub use crate::models::exercise_summary::ExerciseSummary as ExerciseSummaryResponse;
pub use crate::models::exercise_update_request::ExerciseUpdateRequest;
pub use crate::models::exercise_variant::ExerciseVariant as ExerciseVariantResponse;
pub use crate::models::exercise_variant_create_request::ExerciseVariantCreateRequest;
pub use crate::models::exercise_variant_update_request::ExerciseVariantUpdateRequest;
pub use crate::models::gym_create_request::GymCreateRequest;
pub use crate::models::gym_detail_response::GymDetailResponse;
pub use crate::models::gym_exercise_group::GymExerciseGroup as GymExerciseGroupResponse;
pub use crate::models::gym_exercise_variant_summary::GymExerciseVariantSummary as GymExerciseVariantSummaryResponse;
pub use crate::models::gym_load_profile_summary::GymLoadProfileSummary as GymLoadProfileSummaryResponse;
pub use crate::models::gym_station_detail_response::GymStationDetailResponse;
pub use crate::models::gym_station_exercise_group::GymStationExerciseGroup as GymStationExerciseGroupResponse;
pub use crate::models::gym_station_exercise_variant_summary::GymStationExerciseVariantSummary as GymStationExerciseVariantSummaryResponse;
pub use crate::models::gym_station_option::GymStationOption as GymStationOptionResponse;
pub use crate::models::gym_station_summary::GymStationSummary as GymStationSummaryResponse;
pub use crate::models::gym_summary::GymSummary as GymSummaryResponse;
pub use crate::models::gym_update_request::GymUpdateRequest;
pub use crate::models::load_profile_create_request::LoadProfileCreateRequest;
pub use crate::models::load_profile_definition::LoadProfileDefinition as LoadProfileDefinitionRequest;
pub use crate::models::load_profile_detail_response::LoadProfileDetailResponse;
pub use crate::models::load_profile_summary::LoadProfileSummary as LoadProfileSummaryResponse;
pub use crate::models::load_profile_update_request::LoadProfileUpdateRequest;
pub use crate::models::postpone_active_workout_exercise_request::PostponeActiveWorkoutExerciseRequest;
pub use crate::models::reopen_active_workout_exercise_request::ReopenActiveWorkoutExerciseRequest;
pub use crate::models::select_active_workout_exercise_option_request::SelectActiveWorkoutExerciseOptionRequest;
pub use crate::models::side_menu_middle_click_counts::SideMenuMiddleClickCounts as SideMenuMiddleClickCountsResponse;
pub use crate::models::skip_active_workout_exercise_request::SkipActiveWorkoutExerciseRequest;
pub use crate::models::training_plan_definition_request::TrainingPlanDefinitionRequest;
pub use crate::models::training_plan_detail_response::ExecutionStatus as TrainingPlanDetailExecutionStatusResponse;
pub use crate::models::training_plan_detail_response::TrainingPlanDetailResponse;
pub use crate::models::training_plan_exercise_detail::ExecutionStatus as TrainingPlanExerciseExecutionStatusResponse;
pub use crate::models::training_plan_exercise_detail::TrainingPlanExerciseDetail as TrainingPlanExerciseDetailResponse;
pub use crate::models::training_plan_exercise_variant_detail::Availability as TrainingPlanVariantAvailabilityResponse;
pub use crate::models::training_plan_exercise_variant_detail::LoadInputMode as TrainingPlanVariantLoadInputModeResponse;
pub use crate::models::training_plan_exercise_variant_detail::RepetitionKind as TrainingPlanVariantRepetitionKindResponse;
pub use crate::models::training_plan_exercise_variant_detail::SetTrackingMode as TrainingPlanVariantSetTrackingModeResponse;
pub use crate::models::training_plan_exercise_variant_detail::TrainingPlanExerciseVariantDetail as TrainingPlanExerciseVariantDetailResponse;
pub use crate::models::training_plan_exercise_variant_summary::TrainingPlanExerciseVariantSummary as TrainingPlanExerciseVariantSummaryResponse;
pub use crate::models::training_plan_exercise_variants_response::TrainingPlanExerciseVariantsResponse;
pub use crate::models::training_plan_save_impact_response::TrainingPlanSaveImpactResponse;
pub use crate::models::training_plan_save_response::TrainingPlanSaveResponse;
pub use crate::models::training_plan_summary::TrainingPlanSummary as TrainingPlanSummaryResponse;
pub use crate::models::training_plan_version_summary::TrainingPlanVersionSummary;
pub use crate::models::update_active_workout_request::UpdateActiveWorkoutRequest;
use crate::models::workout_detail_completion_stats::WorkoutProgressStatus as WorkoutDetailProgressStatus;
use crate::models::workout_detail_exercise::RepetitionKind as WorkoutDetailExerciseRepetitionKindResponse;
use crate::models::workout_detail_exercise::SetTrackingMode as WorkoutDetailExerciseSetTrackingModeResponse;
use crate::models::workout_detail_hero::WorkoutDetailHero as WorkoutDetailHeroResponse;
pub use crate::models::workout_detail_response::WorkoutDetailResponse;
use crate::models::workout_detail_set_line::RepetitionKind as WorkoutDetailSetLineRepetitionKindResponse;
use crate::models::workout_detail_set_line::SetSide as WorkoutDetailSetSideResponse;
use crate::models::workout_exercises_performance_group::Tone as WorkoutExercisesPerformanceGroupTone;
pub use crate::models::workout_exercises_performance_group::WorkoutExercisesPerformanceGroup as WorkoutExercisesPerformanceGroupResponse;
pub use crate::models::workout_exercises_performance_response::WorkoutExercisesPerformanceResponse;
use crate::models::workout_exercises_performance_row::PerformanceStatus as WorkoutExercisesPerformanceStatus;
use crate::models::workout_exercises_performance_row::PerformanceTone as WorkoutExercisesPerformanceTone;
pub use crate::models::workout_exercises_performance_row::WorkoutExercisesPerformanceRow as WorkoutExercisesPerformanceRowResponse;
use crate::models::workout_exercises_personal_record_entry::WorkoutExercisesPersonalRecordEntry as WorkoutExercisesPersonalRecordEntryResponse;
use crate::models::workout_exercises_personal_records12m::MetricFamily as WorkoutExercisesPersonalRecordsMetricFamily;
use crate::models::workout_exercises_personal_records12m::WorkoutExercisesPersonalRecords12m as WorkoutExercisesPersonalRecords12mResponse;
use crate::models::workout_exercises_score_trend_point::WorkoutExercisesScoreTrendPoint as WorkoutExercisesScoreTrendPointResponse;
use crate::models::workout_exercises_score_trend30d::WorkoutExercisesScoreTrend30d as WorkoutExercisesScoreTrend30dResponse;
use crate::models::workout_exercises_strength_metric_mode::Family as WorkoutExercisesStrengthFamily;
use crate::models::workout_exercises_strength_metric_mode::StationModes as WorkoutExercisesStrengthStationMode;
use crate::models::workout_exercises_strength_metric_mode::WorkoutExercisesStrengthMetricMode as WorkoutExercisesStrengthMetricModeResponse;
use crate::models::workout_exercises_strength_point::WorkoutExercisesStrengthPoint as WorkoutExercisesStrengthPointResponse;
use crate::models::workout_exercises_strength_progression12m::WorkoutExercisesStrengthProgression12m as WorkoutExercisesStrengthProgression12mResponse;
pub use crate::models::workout_history_summary::WorkoutHistorySummary as WorkoutHistorySummaryResponse;
use crate::models::workout_progress_entry::ProgressTone as WorkoutProgressTone;
pub use crate::models::workout_progress_entry::WorkoutProgressEntry as WorkoutProgressEntryResponse;
use crate::models::workout_progress_entry::WorkoutProgressStatus as WorkoutProgressStatusResponse;
pub use crate::models::workout_progress_response::WorkoutProgressResponse;
use crate::models::workout_summary::WorkoutProgressStatus;
pub use crate::models::workout_summary::WorkoutSummary as WorkoutSummaryResponse;
use crate::performance::{PerformanceAvailability, PerformanceToneCategory, classify_average};
pub type WorkoutHistoryListResponse = Vec<WorkoutHistorySummaryResponse>;

impl ExerciseCreateRequest {
    #[must_use]
    pub fn into_domain(self) -> NewExercise {
        NewExercise { name: self.name }
    }
}
impl TrainingPlanDefinitionRequest {
    #[must_use]
    pub fn into_domain(self) -> TrainingPlanSaveRequest {
        TrainingPlanSaveRequest {
            definition: TrainingPlanDefinition {
                name: self.name,
                exercises: self
                    .exercises
                    .into_iter()
                    .map(|exercise| TrainingPlanExerciseDefinition {
                        exercise_id: exercise.exercise_id,
                        allowed_variant_ids: exercise.allowed_variant_ids,
                    })
                    .collect(),
            },
            guidance: self.guidance.map(|guidance| TrainingPlanGuidance {
                exercises: guidance
                    .exercises
                    .into_iter()
                    .map(|exercise| TrainingPlanExerciseGuidance {
                        exercise_id: exercise.exercise_id,
                        defaults: training_plan_guidance_values_from_api(&exercise.defaults),
                        set_drop_percent: exercise.set_drop_percent,
                        variant_overrides: exercise
                            .variant_overrides
                            .into_iter()
                            .map(|override_| TrainingPlanExerciseVariantGuidanceOverride {
                                variant_id: override_.variant_id,
                                guidance: training_plan_guidance_values_from_api(
                                    &override_.guidance,
                                ),
                            })
                            .collect(),
                    })
                    .collect(),
            }),
            replace_existing_variant_override_count: self.replace_existing_variant_override_count,
        }
    }
}

fn training_plan_guidance_values_from_api(
    values: &crate::models::training_plan_guidance_values::TrainingPlanGuidanceValues,
) -> TrainingPlanGuidanceValues {
    TrainingPlanGuidanceValues {
        rep_min: values.rep_min,
        rep_max: values.rep_max,
        target_sets: values.target_sets,
    }
}

pub(crate) fn training_plan_guidance_values_response(
    values: &TrainingPlanGuidanceValues,
) -> crate::models::training_plan_guidance_values::TrainingPlanGuidanceValues {
    crate::models::training_plan_guidance_values::TrainingPlanGuidanceValues {
        rep_min: values.rep_min,
        rep_max: values.rep_max,
        target_sets: values.target_sets,
    }
}
impl ExerciseUpdateRequest {
    #[must_use]
    pub fn into_domain(self) -> ExerciseUpdate {
        ExerciseUpdate { name: self.name }
    }
}
impl ExerciseVariantCreateRequest {
    #[must_use]
    pub fn into_domain(self) -> NewExerciseVariant {
        NewExerciseVariant {
            name: self.name,
            requires_station: self.requires_station,
            load_input_mode: match self.load_input_mode {
                crate::models::exercise_variant_create_request::LoadInputMode::Total => {
                    "TOTAL".into()
                }
                crate::models::exercise_variant_create_request::LoadInputMode::PerSide => {
                    "PER_SIDE".into()
                }
            },
            set_tracking_mode: match self.set_tracking_mode {
                crate::models::exercise_variant_create_request::SetTrackingMode::Bilateral => {
                    "BILATERAL".into()
                }
                crate::models::exercise_variant_create_request::SetTrackingMode::Unilateral => {
                    "UNILATERAL".into()
                }
            },
            repetition_kind: match self.repetition_kind {
                crate::models::exercise_variant_create_request::RepetitionKind::Reps => {
                    "REPS".into()
                }
                crate::models::exercise_variant_create_request::RepetitionKind::Secs => {
                    "SECS".into()
                }
            },
        }
    }
}
impl ExerciseVariantUpdateRequest {
    #[must_use]
    pub fn into_domain(self) -> ExerciseVariantUpdate {
        ExerciseVariantUpdate {
            name: self.name,
            requires_station: self.requires_station,
            load_input_mode: self.load_input_mode.map(|x| match x {
                crate::models::exercise_variant_update_request::LoadInputMode::Total => {
                    "TOTAL".into()
                }
                crate::models::exercise_variant_update_request::LoadInputMode::PerSide => {
                    "PER_SIDE".into()
                }
            }),
            set_tracking_mode: self.set_tracking_mode.map(|x| match x {
                crate::models::exercise_variant_update_request::SetTrackingMode::Bilateral => {
                    "BILATERAL".into()
                }
                crate::models::exercise_variant_update_request::SetTrackingMode::Unilateral => {
                    "UNILATERAL".into()
                }
            }),
            repetition_kind: self.repetition_kind.map(|x| match x {
                crate::models::exercise_variant_update_request::RepetitionKind::Reps => {
                    "REPS".into()
                }
                crate::models::exercise_variant_update_request::RepetitionKind::Secs => {
                    "SECS".into()
                }
            }),
        }
    }
}

#[derive(Serialize)]
pub struct AboutMetadataResponse {
    pub app_version: String,
    pub commit_hash_short: String,
    pub build_timestamp_utc: String,
    pub channel: String,
}

#[derive(Deserialize)]
pub struct TrainingPlanDetailQuery {
    #[serde(rename = "versionNumber")]
    pub version_number: Option<i32>,
    #[serde(rename = "gymId")]
    pub gym_id: Option<String>,
}

#[derive(Deserialize)]
pub struct TrainingPlanExerciseVariantsQuery {
    #[serde(rename = "gymId")]
    pub gym_id: String,
    #[serde(rename = "activeWorkoutId")]
    pub active_workout_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GymWriteRequest {
    pub name: String,
}

impl GymWriteRequest {
    pub fn into_new_gym(self) -> NewGym {
        NewGym { name: self.name }
    }

    pub fn into_gym_update(self) -> GymUpdate {
        GymUpdate { name: self.name }
    }
}

impl From<GymCreateRequest> for GymWriteRequest {
    fn from(request: GymCreateRequest) -> Self {
        Self { name: request.name }
    }
}

impl From<GymUpdateRequest> for GymWriteRequest {
    fn from(request: GymUpdateRequest) -> Self {
        Self { name: request.name }
    }
}

impl ConfiguratorStationCreateRequest {
    #[must_use]
    pub fn into_new_configurator_station(self) -> NewConfiguratorStation {
        NewConfiguratorStation {
            name: self.name,
            load_profile_id: self.load_profile_id,
        }
    }
}
impl ConfiguratorStationUpdateRequest {
    #[must_use]
    pub fn into_configurator_station_update(self) -> ConfiguratorStationUpdate {
        ConfiguratorStationUpdate {
            name: self.name,
            load_profile_id: self.load_profile_id,
        }
    }
}

impl LoadProfileCreateRequest {
    pub fn validate_and_into_domain(self) -> Result<NewLoadProfile, ApiError> {
        Ok(NewLoadProfile {
            name: self.name,
            weight_unit: load_profile_weight_unit_to_domain(self.weight_unit),
            definition: load_profile_definition_to_domain(*self.definition),
        })
    }
}

impl LoadProfileUpdateRequest {
    pub fn validate_and_into_domain(self) -> Result<LoadProfileUpdate, ApiError> {
        Ok(LoadProfileUpdate {
            name: self.name,
            weight_unit: self.weight_unit.map(load_profile_weight_unit_to_domain),
            definition: self
                .definition
                .map(|definition| load_profile_definition_to_domain(*definition)),
        })
    }
}

impl CreateWorkoutRequest {
    pub fn validate_and_into_domain(self) -> Result<NewWorkout, ApiError> {
        if self.training_plan_id.trim().is_empty() {
            return Err(ApiError::Validation(
                "training_plan_id is required".to_owned(),
            ));
        }
        let gym_id = empty_string_to_none(self.gym_id);
        let started_at = self.started_at.flatten();
        let completed_at = self.completed_at.flatten();

        let mut seen_positions = HashSet::new();
        let mut exercises = Vec::with_capacity(self.exercises.len());

        for exercise in self.exercises {
            if exercise.training_plan_exercise_id.trim().is_empty() {
                return Err(ApiError::Validation(
                    "training_plan_exercise_id is required".to_owned(),
                ));
            }

            if exercise.position < 1 {
                return Err(ApiError::Validation(
                    "Exercise position must be at least 1".to_owned(),
                ));
            }

            if !seen_positions.insert(exercise.position) {
                return Err(ApiError::Validation(
                    "Exercise positions must be unique".to_owned(),
                ));
            }

            validate_create_set_input(&exercise.set)?;

            exercises.push(NewWorkoutExercise {
                training_plan_exercise_id: exercise.training_plan_exercise_id,
                position: exercise.position,
                selected_variant_id: empty_string_to_none(exercise.selected_variant_id.flatten()),
                selected_station_id: empty_string_to_none(exercise.selected_station_id.flatten()),
                selected_training_plan_exercise_variant_id: empty_string_to_none(
                    exercise
                        .selected_training_plan_exercise_variant_id
                        .flatten(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: completed_at.clone(),
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: exercise.set.repetition_value.flatten(),
                    load_display_value: exercise.set.load_value,
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: exercise.set.load_value,
                    completed_at: completed_at.clone(),
                }],
            });
        }

        let workout = NewWorkout {
            training_plan_id: self.training_plan_id,
            gym_id,
            started_at,
            completed_at,
            current_exercise_position: None,
            exercises,
        };

        workout
            .validate_mode_invariants()
            .map_err(ApiError::Validation)?;

        Ok(workout)
    }
}

fn load_profile_definition_to_domain(
    definition: LoadProfileDefinitionRequest,
) -> LoadProfileDefinitionInput {
    LoadProfileDefinitionInput {
        kind: match definition.kind {
            crate::models::load_profile_definition::Kind::FixedList => "fixed_list".to_owned(),
            crate::models::load_profile_definition::Kind::Formula => "formula".to_owned(),
        },
        values: definition.values,
        min: definition.min,
        step: definition.step,
    }
}

fn load_profile_weight_unit_to_domain<T>(weight_unit: T) -> String
where
    T: Into<LoadProfileWeightUnitWrapper>,
{
    match weight_unit.into() {
        LoadProfileWeightUnitWrapper::Create(
            crate::models::load_profile_create_request::WeightUnit::Kg,
        )
        | LoadProfileWeightUnitWrapper::Update(
            crate::models::load_profile_update_request::WeightUnit::Kg,
        ) => "KG".to_owned(),
        LoadProfileWeightUnitWrapper::Create(
            crate::models::load_profile_create_request::WeightUnit::Lbs,
        )
        | LoadProfileWeightUnitWrapper::Update(
            crate::models::load_profile_update_request::WeightUnit::Lbs,
        ) => "LBS".to_owned(),
    }
}

enum LoadProfileWeightUnitWrapper {
    Create(crate::models::load_profile_create_request::WeightUnit),
    Update(crate::models::load_profile_update_request::WeightUnit),
}

impl From<crate::models::load_profile_create_request::WeightUnit> for LoadProfileWeightUnitWrapper {
    fn from(value: crate::models::load_profile_create_request::WeightUnit) -> Self {
        Self::Create(value)
    }
}

impl From<crate::models::load_profile_update_request::WeightUnit> for LoadProfileWeightUnitWrapper {
    fn from(value: crate::models::load_profile_update_request::WeightUnit) -> Self {
        Self::Update(value)
    }
}

impl CreateActiveWorkoutRequest {
    pub fn validate_and_into_command(&self) -> Result<ActiveWorkoutStartCommand, ApiError> {
        if self.training_plan_id.trim().is_empty() {
            return Err(ApiError::Validation(
                "training_plan_id is required".to_owned(),
            ));
        }

        if self.started_at.trim().is_empty() {
            return Err(ApiError::Validation("started_at is required".to_owned()));
        }

        Ok(ActiveWorkoutStartCommand {
            training_plan_id: self.training_plan_id.clone(),
            gym_id: empty_string_to_none(self.gym_id.clone().flatten()),
            started_at: self.started_at.clone(),
        })
    }
}

impl UpdateActiveWorkoutRequest {
    pub fn validate_and_into_command(&self) -> Result<ActiveWorkoutAdvanceCommand, ApiError> {
        validate_confirmed_position(self.current_exercise_position, "current_exercise_position")?;
        Ok(ActiveWorkoutAdvanceCommand {
            current_exercise_position: self.current_exercise_position,
        })
    }
}

const MIN_UTC_OFFSET_MINUTES: i32 = -720;
const MAX_UTC_OFFSET_MINUTES: i32 = 840;

/// The renderer's UTC offset in minutes; absent means UTC.
pub fn validate_utc_offset(utc_offset_minutes: Option<i32>) -> Result<i32, ApiError> {
    let offset = utc_offset_minutes.unwrap_or_default();
    if !(MIN_UTC_OFFSET_MINUTES..=MAX_UTC_OFFSET_MINUTES).contains(&offset) {
        return Err(ApiError::Validation(format!(
            "utc_offset_minutes must be between {MIN_UTC_OFFSET_MINUTES} and {MAX_UTC_OFFSET_MINUTES}"
        )));
    }
    Ok(offset)
}

impl CompleteActiveWorkoutRequest {
    pub fn validate_and_into_command(&self) -> Result<ActiveWorkoutCompletionCommand, ApiError> {
        if self.completed_at.trim().is_empty() {
            return Err(ApiError::Validation("completed_at is required".to_owned()));
        }

        Ok(ActiveWorkoutCompletionCommand {
            completed_at: self.completed_at.clone(),
        })
    }
}

impl ConfirmActiveWorkoutSetRequest {
    pub fn validate_and_into_draft(
        &self,
    ) -> Result<crate::application::workouts::ActiveWorkoutSetDraft, ApiError> {
        validate_active_set_draft_input(&self.set)?;
        Ok(crate::application::workouts::ActiveWorkoutSetDraft {
            load_value: self.set.load_value,
            repetition_value: self.set.repetition_value,
        })
    }
}

impl SelectActiveWorkoutExerciseOptionRequest {
    pub fn validate_and_into_command(
        &self,
    ) -> Result<ActiveWorkoutOptionSelectionCommand, ApiError> {
        if self.training_plan_exercise_variant_id.trim().is_empty() {
            return Err(ApiError::Validation(
                "training_plan_exercise_variant_id is required".to_owned(),
            ));
        }

        Ok(ActiveWorkoutOptionSelectionCommand {
            training_plan_exercise_variant_id: self.training_plan_exercise_variant_id.clone(),
            selected_station_id: empty_string_to_none(self.selected_station_id.clone()),
        })
    }
}

impl SkipActiveWorkoutExerciseRequest {
    pub fn validate_and_into_command(&self) -> Result<ActiveWorkoutSkipCommand, ApiError> {
        if self.skipped_at.trim().is_empty() {
            return Err(ApiError::Validation("skipped_at is required".to_owned()));
        }
        validate_confirmed_position(self.current_exercise_position, "current_exercise_position")?;

        Ok(ActiveWorkoutSkipCommand {
            skipped_at: self.skipped_at.clone(),
            current_exercise_position: self.current_exercise_position,
        })
    }
}

impl PostponeActiveWorkoutExerciseRequest {
    pub fn validate_and_into_command(&self) -> Result<ActiveWorkoutPostponeCommand, ApiError> {
        validate_confirmed_position(self.current_exercise_position, "current_exercise_position")?;
        Ok(ActiveWorkoutPostponeCommand {
            current_exercise_position: self.current_exercise_position,
        })
    }
}

impl ReopenActiveWorkoutExerciseRequest {
    pub fn validate_and_into_command(&self) -> Result<ActiveWorkoutReopenCommand, ApiError> {
        validate_confirmed_position(self.current_exercise_position, "current_exercise_position")?;
        Ok(ActiveWorkoutReopenCommand {
            current_exercise_position: self.current_exercise_position,
        })
    }
}

pub fn empty_string_to_none(value: Option<String>) -> Option<String> {
    value.and_then(|candidate| {
        let trimmed = candidate.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_owned())
        }
    })
}

pub fn validate_create_set_input(set: &CreateWorkoutSetInput) -> Result<(), ApiError> {
    if let Some(load_value) = set.load_value
        && (!load_value.is_finite() || load_value < 0.0)
    {
        return Err(ApiError::Validation(
            "set.load_value must be a non-negative finite number when provided".to_owned(),
        ));
    }

    if let Some(repetition_value) = set.repetition_value.flatten()
        && repetition_value < 1
    {
        return Err(ApiError::Validation(
            "set.repetition_value must be greater than 0 when provided".to_owned(),
        ));
    }

    Ok(())
}

pub fn validate_active_set_draft_input(set: &ActiveWorkoutSetDraftInput) -> Result<(), ApiError> {
    if let Some(load_value) = set.load_value
        && (!load_value.is_finite() || load_value < 0.0)
    {
        return Err(ApiError::Validation(
            "set.load_value must be a non-negative finite number when provided".to_owned(),
        ));
    }

    if let Some(repetition_value) = set.repetition_value
        && repetition_value < 1
    {
        return Err(ApiError::Validation(
            "set.repetition_value must be greater than 0 when provided".to_owned(),
        ));
    }

    Ok(())
}

pub fn validate_confirmed_position(position: i32, field_name: &str) -> Result<(), ApiError> {
    if position < 1 {
        return Err(ApiError::Validation(format!(
            "{field_name} must be at least 1"
        )));
    }

    Ok(())
}

pub fn active_workout_response(
    workout: DomainActiveWorkout,
) -> Result<ActiveWorkoutResponse, EnumTranslationError> {
    Ok(ActiveWorkoutResponse {
        workout: Box::new(ActiveWorkoutDetailResponse {
            id: workout.id,
            training_plan_id: workout.training_plan_id,
            training_plan_name: workout.training_plan_name,
            gym_id: workout.gym_id,
            gym_name: workout.gym_name,
            started_at: workout.started_at,
            updated_at: workout.updated_at,
            current_exercise_position: workout.current_exercise_position,
            total_exercise_count: workout.total_exercise_count,
            exercises: workout
                .exercises
                .into_iter()
                .map(active_workout_exercise_response)
                .collect::<Result<Vec<_>, _>>()?,
        }),
    })
}

fn active_workout_exercise_response(
    exercise: DomainActiveWorkoutExercise,
) -> Result<ActiveWorkoutExerciseResponse, EnumTranslationError> {
    let load_input_mode =
        active_workout_load_input_mode_response(exercise.load_input_mode.as_deref())?;
    let set_tracking_mode =
        active_workout_set_tracking_mode_response(exercise.set_tracking_mode.as_deref())?;
    let repetition_kind = exercise.repetition_kind.as_deref();
    Ok(ActiveWorkoutExerciseResponse {
        training_plan_exercise_id: exercise.training_plan_exercise_id,
        position: exercise.position,
        exercise_name: exercise.exercise_name,
        selected_training_plan_exercise_variant_id: exercise
            .selected_training_plan_exercise_variant_id,
        selected_variant_id: exercise.selected_variant_id,
        selected_variant_name: exercise.selected_variant_name,
        load_input_mode,
        set_tracking_mode,
        selected_station_id: exercise.selected_station_id,
        selected_station_name: exercise.selected_station_name,
        effective_guidance: Box::new(training_plan_guidance_values_response(
            &exercise.effective_guidance,
        )),
        skipped_at: exercise.skipped_at.map(Some),
        completed_at: exercise.completed_at.map(Some),
        completed_sets: exercise
            .completed_sets
            .iter()
            .map(|set| active_workout_completed_set_response(set, load_input_mode, repetition_kind))
            .collect::<Result<Vec<_>, _>>()?,
        suggested_set: Box::new(active_workout_set_response(
            &exercise.suggested_set,
            load_input_mode,
            repetition_kind,
        )?),
        next_set: Box::new(ActiveWorkoutNextSetHintResponse {
            set_index: exercise.next_set.set_index,
            set_side: format_active_next_set_side_response(&exercise.next_set.set_side),
        }),
    })
}

fn active_workout_completed_set_response(
    set: &DomainCompletedActiveWorkoutSet,
    load_input_mode: Option<ActiveWorkoutExerciseLoadInputModeResponse>,
    repetition_kind: Option<&str>,
) -> Result<CompletedActiveWorkoutSetResponse, EnumTranslationError> {
    let load_value_per_side = set.load_value.map(|total| match load_input_mode {
        Some(ActiveWorkoutExerciseLoadInputModeResponse::PerSide) => total / 2.0,
        _ => total,
    });

    Ok(CompletedActiveWorkoutSetResponse {
        set_index: set.set_index,
        set_side: format_completed_set_side_response(&set.set_side),
        load_value: set.load_value,
        load_value_per_side: Some(load_value_per_side),
        repetition_kind: Some(completed_set_repetition_kind_response(repetition_kind)?),
        repetition_value: Some(set.repetition_value),
    })
}

fn active_workout_set_response(
    set: &DomainActiveWorkoutSet,
    load_input_mode: Option<ActiveWorkoutExerciseLoadInputModeResponse>,
    repetition_kind: Option<&str>,
) -> Result<ActiveWorkoutSetResponse, EnumTranslationError> {
    let input_load = |total: Option<f64>| {
        total.map(|total| match load_input_mode {
            Some(ActiveWorkoutExerciseLoadInputModeResponse::PerSide) => total / 2.0,
            _ => total,
        })
    };

    Ok(ActiveWorkoutSetResponse {
        set_index: set.set_index,
        set_side: format_active_set_side_response(&set.set_side),
        suggested_load_input_kg: input_load(set.load_value),
        suggested_load_total_kg: set.load_value,
        repetition_kind: Some(active_set_repetition_kind_response(repetition_kind)?),
        repetition_value: Some(set.repetition_value),
        basis: suggestion_basis_response(set.basis),
        explanation: set.explanation.clone(),
        alternative: set.alternative.as_ref().map(|alternative| {
            Box::new(ActiveWorkoutSetAlternativeResponse {
                suggested_load_input_kg: input_load(alternative.load_value),
                suggested_load_total_kg: alternative.load_value,
                repetition_value: alternative.repetition_value,
                explanation: alternative.explanation.clone(),
            })
        }),
        other_station_hint: set.other_station_hint.as_ref().map(|hint| {
            Box::new(ActiveWorkoutOtherStationHintResponse {
                station_name: hint.station_name.clone(),
                load_input_kg: input_load(hint.load_value),
                load_total_kg: hint.load_value,
                repetition_value: hint.repetition_value,
                completed_at: hint.completed_at.clone(),
            })
        }),
    })
}

fn suggestion_basis_response(basis: SuggestionBasis) -> ActiveWorkoutSetBasisResponse {
    match basis {
        SuggestionBasis::None => ActiveWorkoutSetBasisResponse::None,
        SuggestionBasis::Repeat => ActiveWorkoutSetBasisResponse::Repeat,
        SuggestionBasis::Progression => ActiveWorkoutSetBasisResponse::Progression,
        SuggestionBasis::Adapted => ActiveWorkoutSetBasisResponse::Adapted,
    }
}

fn active_workout_load_input_mode_response(
    mode: Option<&str>,
) -> Result<Option<ActiveWorkoutExerciseLoadInputModeResponse>, EnumTranslationError> {
    Ok(match load_input_mode_optional(mode)? {
        Some(LoadInputMode::PerSide) => Some(ActiveWorkoutExerciseLoadInputModeResponse::PerSide),
        Some(LoadInputMode::Total) => Some(ActiveWorkoutExerciseLoadInputModeResponse::Total),
        None => None,
    })
}

fn active_workout_set_tracking_mode_response(
    mode: Option<&str>,
) -> Result<Option<ActiveWorkoutExerciseSetTrackingModeResponse>, EnumTranslationError> {
    Ok(match set_tracking_mode_optional(mode)? {
        Some(SetTrackingMode::Unilateral) => {
            Some(ActiveWorkoutExerciseSetTrackingModeResponse::Unilateral)
        }
        Some(SetTrackingMode::Bilateral) => {
            Some(ActiveWorkoutExerciseSetTrackingModeResponse::Bilateral)
        }
        None => None,
    })
}

fn format_completed_set_side_response(side: &str) -> CompletedActiveWorkoutSetSideResponse {
    match side {
        "LEFT" => CompletedActiveWorkoutSetSideResponse::Left,
        "RIGHT" => CompletedActiveWorkoutSetSideResponse::Right,
        _ => CompletedActiveWorkoutSetSideResponse::Bilateral,
    }
}

fn format_active_set_side_response(side: &str) -> ActiveWorkoutSetSideResponse {
    match side {
        "LEFT" => ActiveWorkoutSetSideResponse::Left,
        "RIGHT" => ActiveWorkoutSetSideResponse::Right,
        _ => ActiveWorkoutSetSideResponse::Bilateral,
    }
}

fn format_active_next_set_side_response(side: &str) -> ActiveWorkoutNextSetSideResponse {
    match side {
        "LEFT" => ActiveWorkoutNextSetSideResponse::Left,
        "RIGHT" => ActiveWorkoutNextSetSideResponse::Right,
        _ => ActiveWorkoutNextSetSideResponse::Bilateral,
    }
}

fn active_set_repetition_kind_response(
    kind: Option<&str>,
) -> Result<Option<ActiveWorkoutSetRepetitionKindResponse>, EnumTranslationError> {
    Ok(match repetition_kind_optional(kind)? {
        Some(RepetitionKind::Secs) => Some(ActiveWorkoutSetRepetitionKindResponse::Secs),
        Some(RepetitionKind::Reps) => Some(ActiveWorkoutSetRepetitionKindResponse::Reps),
        None => None,
    })
}

fn completed_set_repetition_kind_response(
    kind: Option<&str>,
) -> Result<Option<CompletedActiveWorkoutSetRepetitionKindResponse>, EnumTranslationError> {
    Ok(match repetition_kind_optional(kind)? {
        Some(RepetitionKind::Secs) => Some(CompletedActiveWorkoutSetRepetitionKindResponse::Secs),
        Some(RepetitionKind::Reps) => Some(CompletedActiveWorkoutSetRepetitionKindResponse::Reps),
        None => None,
    })
}

pub fn workout_summary_response(summary: DomainWorkoutSummary) -> WorkoutSummaryResponse {
    let classification = classify_average(summary.workout_progress);
    let workout_progress = if classification.is_available() {
        Some(summary.workout_progress)
    } else {
        Some(None)
    };
    let workout_progress_status =
        workout_summary_progress_status_from_availability(classification.availability);

    WorkoutSummaryResponse {
        id: summary.id,
        training_plan_id: summary.training_plan_id,
        training_plan_name: summary.training_plan_name,
        gym_id: summary.gym_id,
        gym_name: summary.gym_name,
        started_at: Some(summary.started_at),
        completed_at: Some(summary.completed_at),
        exercise_count: summary.exercise_count,
        completed_set_count: summary.completed_set_count,
        average_duration_minutes: Some(summary.average_duration_minutes),
        workout_progress,
        workout_progress_status,
        strava_share: None,
    }
}

pub fn workout_detail_response(
    detail: DomainWorkoutDetail,
) -> Result<WorkoutDetailResponse, EnumTranslationError> {
    let classification = classify_average(detail.completion_stats.workout_progress);
    let workout_progress = if classification.is_available() {
        detail.completion_stats.workout_progress
    } else {
        None
    };
    let workout_progress_status =
        workout_detail_progress_status_from_availability(classification.availability);

    Ok(WorkoutDetailResponse {
        id: detail.id,
        hero: Box::new(WorkoutDetailHeroResponse {
            training_plan_name: detail.hero.training_plan_name,
            started_at: detail.hero.started_at,
            completed_at: detail.hero.completed_at,
            duration_minutes: detail.hero.duration_minutes,
            gym_name: detail.hero.gym_name,
        }),
        completion_stats: Box::new(
            crate::models::workout_detail_completion_stats::WorkoutDetailCompletionStats {
                exercise_count: detail.completion_stats.exercise_count,
                completed_set_count: detail.completion_stats.completed_set_count,
                average_duration_minutes: detail.completion_stats.average_duration_minutes,
                workout_progress,
                workout_progress_status,
            },
        ),
        exercises: detail
            .exercises
            .into_iter()
            .map(workout_detail_exercise_response)
            .collect::<Result<Vec<_>, _>>()?,
        strava_share: None,
    })
}

fn workout_detail_exercise_response(
    exercise: DomainWorkoutDetailExercise,
) -> Result<crate::models::workout_detail_exercise::WorkoutDetailExercise, EnumTranslationError> {
    Ok(
        crate::models::workout_detail_exercise::WorkoutDetailExercise {
            training_plan_exercise_id: exercise.training_plan_exercise_id,
            exercise_position: exercise.exercise_position,
            exercise_name: exercise.exercise_name,
            variant_id: Some(exercise.variant_id),
            variant_name: Some(exercise.variant_name),
            station_name: Some(exercise.station_name),
            set_tracking_mode: Some(
                exercise
                    .set_tracking_mode
                    .as_deref()
                    .map(workout_detail_set_tracking_mode_response)
                    .transpose()?,
            ),
            repetition_kind: Some(
                exercise
                    .repetition_kind
                    .as_deref()
                    .map(workout_detail_exercise_repetition_kind_response)
                    .transpose()?,
            ),
            sets: exercise
                .sets
                .iter()
                .map(workout_detail_set_line_response)
                .collect::<Result<Vec<_>, _>>()?,
        },
    )
}

fn workout_detail_set_line_response(
    set: &DomainWorkoutDetailSetLine,
) -> Result<crate::models::workout_detail_set_line::WorkoutDetailSetLine, EnumTranslationError> {
    Ok(
        crate::models::workout_detail_set_line::WorkoutDetailSetLine {
            set_index: set.set_index,
            set_side: parse_workout_detail_set_side_response(&set.set_side),
            load_value: Some(set.load_value),
            repetition_kind: Some(
                set.repetition_kind
                    .as_deref()
                    .map(workout_detail_set_repetition_kind_response)
                    .transpose()?,
            ),
            repetition_value: Some(set.repetition_value),
        },
    )
}

fn workout_detail_set_tracking_mode_response(
    mode: &str,
) -> Result<WorkoutDetailExerciseSetTrackingModeResponse, EnumTranslationError> {
    Ok(match set_tracking_mode(mode)? {
        SetTrackingMode::Bilateral => WorkoutDetailExerciseSetTrackingModeResponse::Bilateral,
        SetTrackingMode::Unilateral => WorkoutDetailExerciseSetTrackingModeResponse::Unilateral,
    })
}

fn workout_detail_exercise_repetition_kind_response(
    kind: &str,
) -> Result<WorkoutDetailExerciseRepetitionKindResponse, EnumTranslationError> {
    Ok(match repetition_kind(kind)? {
        RepetitionKind::Secs => WorkoutDetailExerciseRepetitionKindResponse::Secs,
        RepetitionKind::Reps => WorkoutDetailExerciseRepetitionKindResponse::Reps,
    })
}

fn workout_detail_set_repetition_kind_response(
    kind: &str,
) -> Result<WorkoutDetailSetLineRepetitionKindResponse, EnumTranslationError> {
    Ok(match repetition_kind(kind)? {
        RepetitionKind::Secs => WorkoutDetailSetLineRepetitionKindResponse::Secs,
        RepetitionKind::Reps => WorkoutDetailSetLineRepetitionKindResponse::Reps,
    })
}

fn parse_workout_detail_set_side_response(side: &str) -> WorkoutDetailSetSideResponse {
    match side {
        "LEFT" => WorkoutDetailSetSideResponse::Left,
        "RIGHT" => WorkoutDetailSetSideResponse::Right,
        _ => WorkoutDetailSetSideResponse::Bilateral,
    }
}

pub fn workout_history_response(
    summary: DomainWorkoutHistorySummary,
) -> WorkoutHistorySummaryResponse {
    WorkoutHistorySummaryResponse {
        id: summary.id,
        training_plan_name: summary.training_plan_name,
        started_at: summary.started_at,
        completed_at: summary.completed_at,
        gym_name: summary.gym_name,
        duration_minutes: summary.duration_minutes,
    }
}

pub fn workout_history_list_response(
    summaries: Vec<DomainWorkoutHistorySummary>,
) -> WorkoutHistoryListResponse {
    summaries
        .into_iter()
        .map(workout_history_response)
        .collect()
}

fn workout_progress_tone(progress: Option<f64>) -> WorkoutProgressTone {
    match classify_average(progress).tone {
        PerformanceToneCategory::Green => WorkoutProgressTone::Green,
        PerformanceToneCategory::Yellow => WorkoutProgressTone::Yellow,
        PerformanceToneCategory::Red => WorkoutProgressTone::Red,
        PerformanceToneCategory::Gray => WorkoutProgressTone::Gray,
    }
}

pub fn workout_progress_entry_response(
    entry: DomainWorkoutProgressEntry,
) -> WorkoutProgressEntryResponse {
    let classification = classify_average(entry.workout_progress);
    let workout_progress = if classification.is_available() {
        entry.workout_progress
    } else {
        None
    };
    let workout_progress_status =
        workout_progress_status_response_from_availability(classification.availability);

    WorkoutProgressEntryResponse {
        id: entry.id,
        training_plan_name: entry.training_plan_name,
        completed_at: entry.completed_at,
        workout_progress,
        workout_progress_status,
        progress_tone: workout_progress_tone(workout_progress),
    }
}

fn workout_summary_progress_status_from_availability(
    availability: PerformanceAvailability,
) -> WorkoutProgressStatus {
    match availability {
        PerformanceAvailability::Available => WorkoutProgressStatus::Available,
        PerformanceAvailability::NotEnoughData => WorkoutProgressStatus::NotEnoughData,
    }
}

fn workout_detail_progress_status_from_availability(
    availability: PerformanceAvailability,
) -> WorkoutDetailProgressStatus {
    match availability {
        PerformanceAvailability::Available => WorkoutDetailProgressStatus::Available,
        PerformanceAvailability::NotEnoughData => WorkoutDetailProgressStatus::NotEnoughData,
    }
}

fn workout_progress_status_response_from_availability(
    availability: PerformanceAvailability,
) -> WorkoutProgressStatusResponse {
    match availability {
        PerformanceAvailability::Available => WorkoutProgressStatusResponse::Available,
        PerformanceAvailability::NotEnoughData => WorkoutProgressStatusResponse::NotEnoughData,
    }
}

pub fn workout_progress_response(
    entries: Vec<DomainWorkoutProgressEntry>,
) -> WorkoutProgressResponse {
    WorkoutProgressResponse {
        workouts: entries
            .into_iter()
            .map(workout_progress_entry_response)
            .collect(),
    }
}

fn workout_exercises_performance_status_response(
    status: &str,
) -> Result<WorkoutExercisesPerformanceStatus, EnumTranslationError> {
    match status {
        "AVAILABLE" => Ok(WorkoutExercisesPerformanceStatus::Available),
        "NOT_ENOUGH_DATA" => Ok(WorkoutExercisesPerformanceStatus::NotEnoughData),
        value => Err(EnumTranslationError {
            field: "workout_exercises_performance_status",
            value: value.to_owned(),
        }),
    }
}

fn workout_exercises_performance_tone_response(
    tone: &str,
) -> Result<WorkoutExercisesPerformanceTone, EnumTranslationError> {
    match tone {
        "GREEN" => Ok(WorkoutExercisesPerformanceTone::Green),
        "YELLOW" => Ok(WorkoutExercisesPerformanceTone::Yellow),
        "RED" => Ok(WorkoutExercisesPerformanceTone::Red),
        "GRAY" => Ok(WorkoutExercisesPerformanceTone::Gray),
        value => Err(EnumTranslationError {
            field: "workout_exercises_performance_tone",
            value: value.to_owned(),
        }),
    }
}

fn workout_exercises_group_tone_response(
    tone: &str,
) -> Result<WorkoutExercisesPerformanceGroupTone, EnumTranslationError> {
    match tone {
        "GREEN" => Ok(WorkoutExercisesPerformanceGroupTone::Green),
        "YELLOW" => Ok(WorkoutExercisesPerformanceGroupTone::Yellow),
        "RED" => Ok(WorkoutExercisesPerformanceGroupTone::Red),
        "GRAY" => Ok(WorkoutExercisesPerformanceGroupTone::Gray),
        value => Err(EnumTranslationError {
            field: "workout_exercises_performance_group_tone",
            value: value.to_owned(),
        }),
    }
}

fn ensure_workout_exercises_group_row_tone_alignment(
    group_tone: &str,
    row_tone: &str,
) -> Result<(), EnumTranslationError> {
    if group_tone == row_tone {
        Ok(())
    } else {
        Err(EnumTranslationError {
            field: "workout_exercises_performance_group_row_tone_alignment",
            value: format!("group={group_tone},row={row_tone}"),
        })
    }
}

fn workout_exercises_strength_family_response(
    value: &str,
) -> Result<WorkoutExercisesStrengthFamily, EnumTranslationError> {
    match value {
        "kg" => Ok(WorkoutExercisesStrengthFamily::Kg),
        "reps" => Ok(WorkoutExercisesStrengthFamily::Reps),
        "time" => Ok(WorkoutExercisesStrengthFamily::Time),
        other => Err(EnumTranslationError {
            field: "workout_exercises_strength_family",
            value: other.to_owned(),
        }),
    }
}

fn workout_exercises_strength_station_mode_response(
    value: &str,
) -> Result<WorkoutExercisesStrengthStationMode, EnumTranslationError> {
    match value {
        "primary" => Ok(WorkoutExercisesStrengthStationMode::Primary),
        "all" => Ok(WorkoutExercisesStrengthStationMode::All),
        other => Err(EnumTranslationError {
            field: "workout_exercises_strength_station_mode",
            value: other.to_owned(),
        }),
    }
}

fn workout_exercises_personal_records_metric_family_response(
    value: &str,
) -> Result<WorkoutExercisesPersonalRecordsMetricFamily, EnumTranslationError> {
    match value {
        "load_x_reps" => Ok(WorkoutExercisesPersonalRecordsMetricFamily::LoadXReps),
        "load_x_seconds" => Ok(WorkoutExercisesPersonalRecordsMetricFamily::LoadXSeconds),
        "reps_only" => Ok(WorkoutExercisesPersonalRecordsMetricFamily::RepsOnly),
        "seconds_only" => Ok(WorkoutExercisesPersonalRecordsMetricFamily::SecondsOnly),
        other => Err(EnumTranslationError {
            field: "workout_exercises_personal_records_metric_family",
            value: other.to_owned(),
        }),
    }
}

fn workout_exercises_score_trend_response(
    source: Option<crate::domain::WorkoutExercisesScoreTrend30d>,
) -> Option<Box<WorkoutExercisesScoreTrend30dResponse>> {
    source.map(|trend| {
        Box::new(WorkoutExercisesScoreTrend30dResponse {
            entries: trend
                .entries
                .into_iter()
                .map(|entry| WorkoutExercisesScoreTrendPointResponse {
                    occurred_at: entry.occurred_at,
                    score: entry.score,
                })
                .collect(),
        })
    })
}

fn workout_exercises_strength_progression_response(
    source: Option<crate::domain::WorkoutExercisesStrengthProgression12m>,
) -> Result<Option<Box<WorkoutExercisesStrengthProgression12mResponse>>, EnumTranslationError> {
    let Some(source) = source else {
        return Ok(None);
    };

    let metric_modes = source
        .metric_modes
        .into_iter()
        .map(|mode| {
            Ok(WorkoutExercisesStrengthMetricModeResponse {
                id: mode.id,
                label: mode.label,
                family: workout_exercises_strength_family_response(&mode.family)?,
                station_modes: mode
                    .station_modes
                    .into_iter()
                    .map(|station_mode| {
                        workout_exercises_strength_station_mode_response(station_mode.as_str())
                    })
                    .collect::<Result<Vec<_>, _>>()?,
                points: mode
                    .points
                    .into_iter()
                    .map(|point| WorkoutExercisesStrengthPointResponse {
                        occurred_at: point.occurred_at,
                        value: point.value,
                        station_id: Some(point.station_id),
                        station_label: point.station_label.map(Some),
                        is_primary_station: point.is_primary_station.map(Some),
                    })
                    .collect(),
            })
        })
        .collect::<Result<Vec<_>, EnumTranslationError>>()?;

    Ok(Some(Box::new(
        WorkoutExercisesStrengthProgression12mResponse { metric_modes },
    )))
}

fn workout_exercises_personal_records_response(
    source: Option<crate::domain::WorkoutExercisesPersonalRecords12m>,
) -> Result<Option<Box<WorkoutExercisesPersonalRecords12mResponse>>, EnumTranslationError> {
    let Some(source) = source else {
        return Ok(None);
    };

    Ok(Some(Box::new(WorkoutExercisesPersonalRecords12mResponse {
        metric_family: workout_exercises_personal_records_metric_family_response(
            source.metric_family.as_str(),
        )?,
        entries: source
            .entries
            .into_iter()
            .map(|entry| WorkoutExercisesPersonalRecordEntryResponse {
                occurred_at: entry.occurred_at,
                load_kg: Some(entry.load_kg),
                reps: Some(entry.reps),
                seconds: Some(entry.seconds),
            })
            .collect(),
    })))
}

pub fn workout_exercises_performance_row_response(
    row: DomainWorkoutExercisesPerformanceRow,
) -> Result<WorkoutExercisesPerformanceRowResponse, EnumTranslationError> {
    Ok(WorkoutExercisesPerformanceRowResponse {
        variant_id: row.variant_id,
        exercise_name: row.exercise_name,
        variant_name: row.variant_name,
        last_performed_at: row.last_performed_at,
        last_performed_days_ago: row.last_performed_days_ago,
        last_performed_first_set_display: row.last_performed_first_set_display,
        selected_station_average_score_30d: row.selected_station_average_score_30d,
        variant_session_count_30d: row.variant_session_count_30d,
        performance_status: workout_exercises_performance_status_response(&row.performance_status)?,
        performance_tone: workout_exercises_performance_tone_response(&row.performance_tone)?,
        score_trend_30d: workout_exercises_score_trend_response(row.score_trend_30d),
        strength_progression_12m: workout_exercises_strength_progression_response(
            row.strength_progression_12m,
        )?,
        personal_records_12m: workout_exercises_personal_records_response(
            row.personal_records_12m,
        )?,
    })
}

pub fn workout_exercises_performance_group_response(
    group: DomainWorkoutExercisesPerformanceGroup,
) -> Result<WorkoutExercisesPerformanceGroupResponse, EnumTranslationError> {
    let group_tone = group.tone.clone();
    Ok(WorkoutExercisesPerformanceGroupResponse {
        tone: workout_exercises_group_tone_response(&group_tone)?,
        rows: group
            .rows
            .into_iter()
            .map(|row| {
                ensure_workout_exercises_group_row_tone_alignment(
                    &group_tone,
                    &row.performance_tone,
                )?;
                workout_exercises_performance_row_response(row)
            })
            .collect::<Result<Vec<_>, _>>()?,
    })
}

pub fn workout_exercises_performance_response(
    groups: Vec<DomainWorkoutExercisesPerformanceGroup>,
) -> Result<WorkoutExercisesPerformanceResponse, EnumTranslationError> {
    Ok(WorkoutExercisesPerformanceResponse {
        groups: groups
            .into_iter()
            .map(workout_exercises_performance_group_response)
            .collect::<Result<Vec<_>, _>>()?,
    })
}

#[cfg(test)]
mod tests;
