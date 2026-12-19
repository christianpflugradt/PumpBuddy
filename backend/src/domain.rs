#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SuggestionPreferences {
    pub set_drop_percent: i32,
    pub progression_gap_days: i32,
}

impl Default for SuggestionPreferences {
    fn default() -> Self {
        Self {
            set_drop_percent: 10,
            progression_gap_days: 28,
        }
    }
}

impl SuggestionPreferences {
    pub(crate) fn set_drop(self) -> f64 {
        f64::from(self.set_drop_percent) / 100.0
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct TrainingPlanDetail {
    pub id: String,
    pub name: String,
    pub selected_version_number: i32,
    pub versions: Vec<TrainingPlanVersionSummary>,
    pub selected_gym_id: Option<String>,
    pub is_executable: Option<bool>,
    pub execution_status: Option<TrainingPlanExecutionStatus>,
    pub execution_summary: Option<String>,
    pub exercises: Vec<TrainingPlanDetailExercise>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanVersionSummary {
    pub version_number: i32,
    pub is_current: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanSummary {
    pub id: String,
    pub name: String,
    pub exercise_count: i64,
    pub last_completed_at: Option<String>,
    pub start_selection_rank: i32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GymSummary {
    pub id: String,
    pub name: String,
    pub status: String,
    pub station_count: i64,
    pub last_visited_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewGym {
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GymUpdate {
    pub name: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StationStatus {
    New,
    Active,
    Inactive,
}

impl StationStatus {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::New => "new",
            Self::Active => "active",
            Self::Inactive => "inactive",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EquipmentStation {
    pub id: String,
    pub gym_id: String,
    pub name: String,
    pub load_profile_id: String,
    pub status: StationStatus,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfiguratorStation {
    pub id: String,
    pub gym_id: String,
    pub name: String,
    pub load_profile: ConfiguratorStationLoadProfile,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfiguratorStationLoadProfile {
    pub id: String,
    pub name: String,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewConfiguratorStation {
    pub name: String,
    pub load_profile_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfiguratorStationUpdate {
    pub name: String,
    pub load_profile_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfiguratorStationCompatibilityVariant {
    pub exercise_id: String,
    pub exercise_name: String,
    pub variant_id: String,
    pub variant_name: String,
    pub repetition_kind: String,
    pub load_input_mode: String,
    pub set_tracking_mode: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfiguratorStationCompatibilitySelection {
    pub gym_id: String,
    pub station_id: String,
    pub enabled_variants: Vec<ConfiguratorStationCompatibilityVariant>,
    pub eligible_variants: Vec<ConfiguratorStationCompatibilityVariant>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfiguratorExerciseVariantCompatibilityStation {
    pub gym_id: String,
    pub gym_name: String,
    pub station_id: String,
    pub station_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfiguratorExerciseVariantCompatibilitySelection {
    pub exercise_id: String,
    pub variant_id: String,
    pub enabled_stations: Vec<ConfiguratorExerciseVariantCompatibilityStation>,
    pub eligible_stations: Vec<ConfiguratorExerciseVariantCompatibilityStation>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoadProfileSummary {
    pub id: String,
    pub name: String,
    pub status: String,
    pub definition_kind: String,
    pub weight_unit: String,
    pub station_count: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct LoadProfileDetail {
    pub id: String,
    pub name: String,
    pub status: String,
    pub weight_unit: String,
    pub station_count: i64,
    pub definition: LoadProfileDefinitionInput,
    pub possible_loads_kg: Vec<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct LoadProfileDefinitionInput {
    pub kind: String,
    pub values: Option<Vec<f64>>,
    pub min: Option<f64>,
    pub step: Option<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NewLoadProfile {
    pub name: String,
    pub weight_unit: String,
    pub definition: LoadProfileDefinitionInput,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExerciseSummary {
    pub id: String,
    pub name: String,
    pub status: String,
    pub variant_count: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewExercise {
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExerciseUpdate {
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExerciseVariant {
    pub id: String,
    pub exercise_id: String,
    pub name: String,
    pub status: String,
    pub requires_station: bool,
    pub load_input_mode: String,
    pub set_tracking_mode: String,
    pub repetition_kind: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewExerciseVariant {
    pub name: String,
    pub requires_station: bool,
    pub load_input_mode: String,
    pub set_tracking_mode: String,
    pub repetition_kind: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExerciseVariantUpdate {
    pub name: String,
    pub requires_station: Option<bool>,
    pub load_input_mode: Option<String>,
    pub set_tracking_mode: Option<String>,
    pub repetition_kind: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct LoadProfileUpdate {
    pub name: String,
    pub weight_unit: Option<String>,
    pub definition: Option<LoadProfileDefinitionInput>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct GymDetail {
    pub id: String,
    pub name: String,
    pub status: String,
    pub station_count: i64,
    pub last_visited_at: Option<String>,
    pub stations: Vec<GymStationSummary>,
    pub exercise_groups: Vec<GymExerciseGroup>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GymStationSummary {
    pub id: String,
    pub name: String,
    pub load_profile_name: String,
    pub suitable_variant_count: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct GymStationDetail {
    pub gym_id: String,
    pub gym_name: String,
    pub station_id: String,
    pub station_name: String,
    pub load_profile: GymLoadProfileSummary,
    pub suitable_variant_groups: Vec<GymStationExerciseGroup>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct GymLoadProfileSummary {
    pub id: String,
    pub name: String,
    pub weight_unit: String,
    pub definition_kind: String,
    pub possible_loads_kg: Vec<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GymStationExerciseGroup {
    pub exercise_id: String,
    pub exercise_name: String,
    pub variants: Vec<GymStationExerciseVariantSummary>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GymStationExerciseVariantSummary {
    pub variant_id: String,
    pub variant_name: String,
    pub repetition_kind: String,
    pub load_input_mode: String,
    pub set_tracking_mode: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct GymExerciseGroup {
    pub exercise_id: String,
    pub exercise_name: String,
    pub variants: Vec<GymExerciseVariantSummary>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GymStationAvailability {
    Stationless,
    SingleStation,
    MultiStation,
}

#[derive(Debug, Clone, PartialEq)]
pub struct GymExerciseVariantSummary {
    pub variant_id: String,
    pub variant_name: String,
    pub requires_station: bool,
    pub station_availability: GymStationAvailability,
    pub repetition_kind: String,
    pub load_input_mode: String,
    pub set_tracking_mode: String,
    pub station_options: Vec<GymStationOption>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct GymStationOption {
    pub station_id: String,
    pub station_name: String,
    pub station_profile_loads_kg: Vec<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TrainingPlanDetailExercise {
    pub id: String,
    pub exercise_id: String,
    pub exercise_name: String,
    pub position: i32,
    pub configured_variant_count: i32,
    pub executable_variant_count: Option<i32>,
    pub execution_status: Option<TrainingPlanExecutionStatus>,
    pub default_guidance: TrainingPlanGuidanceValues,
    pub set_drop_percent: Option<i32>,
    pub variants: Vec<TrainingPlanExerciseVariantDetail>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanDefinition {
    pub name: String,
    pub exercises: Vec<TrainingPlanExerciseDefinition>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanSaveRequest {
    pub definition: TrainingPlanDefinition,
    pub guidance: Option<TrainingPlanGuidance>,
    pub replace_existing_variant_override_count: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanExerciseDefinition {
    pub exercise_id: String,
    pub allowed_variant_ids: Vec<String>,
}

/// Nullable advisory targets owned by the mutable training plan rather than a
/// versioned plan option. A present value must be valid on its own; a partial
/// repetition range deliberately remains valid because guidance is optional.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct TrainingPlanGuidanceValues {
    pub rep_min: Option<i32>,
    pub rep_max: Option<i32>,
    pub target_sets: Option<i32>,
}

impl TrainingPlanGuidanceValues {
    pub fn validate(&self) -> Result<(), String> {
        if self.rep_min.is_some_and(|value| value <= 0)
            || self.rep_max.is_some_and(|value| value <= 0)
            || self.target_sets.is_some_and(|value| value <= 0)
        {
            return Err("guidance values must be positive when provided".to_owned());
        }
        if let (Some(rep_min), Some(rep_max)) = (self.rep_min, self.rep_max)
            && rep_min > rep_max
        {
            return Err("guidance rep_min must not exceed rep_max".to_owned());
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanExerciseGuidance {
    pub exercise_id: String,
    pub defaults: TrainingPlanGuidanceValues,
    /// Outer None preserves the stored override. Some(None) clears it.
    pub set_drop_percent: Option<Option<i32>>,
    /// A row is retained for an all-null value when it intentionally overrides
    /// non-null defaults. Absence from this vector means inheritance.
    pub variant_overrides: Vec<TrainingPlanExerciseVariantGuidanceOverride>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanExerciseVariantGuidanceOverride {
    pub variant_id: String,
    pub guidance: TrainingPlanGuidanceValues,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct TrainingPlanGuidance {
    pub exercises: Vec<TrainingPlanExerciseGuidance>,
}

impl TrainingPlanGuidance {
    pub fn validate(&self) -> Result<(), String> {
        let mut exercise_ids = std::collections::HashSet::new();
        let mut variant_ids = std::collections::HashSet::new();
        for exercise in &self.exercises {
            if exercise.exercise_id.trim().is_empty() || !exercise_ids.insert(&exercise.exercise_id)
            {
                return Err("guidance exercise identifiers must be unique and non-empty".to_owned());
            }
            exercise.defaults.validate()?;
            if exercise
                .set_drop_percent
                .flatten()
                .is_some_and(|value| !(0..=30).contains(&value))
            {
                return Err("set_drop_percent must be between 0 and 30".to_owned());
            }
            for variant in &exercise.variant_overrides {
                if variant.variant_id.trim().is_empty() || !variant_ids.insert(&variant.variant_id)
                {
                    return Err(
                        "guidance variant identifiers must be unique and non-empty".to_owned()
                    );
                }
                variant.guidance.validate()?;
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrainingPlanSaveResult {
    pub training_plan_id: String,
    pub version_number: i32,
    pub created_new_version: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrainingPlanExecutionStatus {
    Green,
    Yellow,
    Red,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrainingPlanVariantAvailability {
    Available,
    NotAvailable,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TrainingPlanExerciseVariantDetail {
    pub id: String,
    pub training_plan_exercise_id: String,
    pub variant_id: String,
    pub variant_name: String,
    pub requires_station: bool,
    pub rep_min: Option<i32>,
    pub rep_max: Option<i32>,
    pub target_sets: Option<i32>,
    pub repetition_kind: String,
    pub load_input_mode: String,
    pub set_tracking_mode: String,
    pub availability: Option<TrainingPlanVariantAvailability>,
    pub compatible_stations: Vec<GymStationOption>,
    pub guidance_override: Option<TrainingPlanGuidanceValues>,
    pub effective_guidance: TrainingPlanGuidanceValues,
}

/// Read projection for a training-plan exercise variant resolved for one configured gym.
///
/// The underlying `TrainingPlanExerciseVariant` remains gym-agnostic. Station fields and
/// profile loads are derived from `ExerciseVariant.requires_station` plus compatibility rows
/// for the selected gym, then mapped to the existing API contract response shape at the
/// boundary.
#[derive(Debug, Clone, PartialEq)]
pub struct ConfiguredGymTrainingPlanExerciseVariantOption {
    pub id: String,
    pub training_plan_exercise_id: String,
    pub exercise_name: String,
    pub exercise_position: i32,
    pub rep_min: Option<i32>,
    pub rep_max: Option<i32>,
    pub target_sets: Option<i32>,
    pub variant_id: String,
    pub variant_name: String,
    pub repetition_kind: String,
    pub load_input_mode: String,
    pub set_tracking_mode: String,
    pub station_id: Option<String>,
    pub station_name: Option<String>,
    pub station_profile_loads_kg: Vec<f64>,
    pub suggested_start_load_kg: Option<f64>,
    pub last_completed_at: Option<String>,
    pub fallback_selection_rank: i32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Workout {
    pub id: String,
    pub training_plan_id: String,
    pub gym_id: Option<String>,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub exercises: Vec<WorkoutExercise>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercise {
    pub id: String,
    pub training_plan_exercise_id: String,
    pub position: i32,
    pub selected_variant_id: Option<String>,
    pub selected_station_id: Option<String>,
    pub selected_training_plan_exercise_variant_id: Option<String>,
    pub performance_score: Option<i32>,
    pub skipped_at: Option<String>,
    pub completed_at: Option<String>,
    pub sets: Vec<WorkoutSet>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutSet {
    pub id: String,
    pub set_index: i32,
    pub set_side: String,
    pub repetition_value: Option<i32>,
    pub load_display_value: Option<f64>,
    pub load_display_unit: String,
    pub load_canonical_kg: Option<f64>,
    pub completed_at: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutSummary {
    pub id: String,
    pub training_plan_id: String,
    pub training_plan_name: String,
    pub gym_id: Option<String>,
    pub gym_name: Option<String>,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub exercise_count: i64,
    pub completed_set_count: i64,
    pub average_duration_minutes: Option<i64>,
    pub workout_progress: Option<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutDetail {
    pub id: String,
    pub hero: WorkoutDetailHero,
    pub completion_stats: WorkoutDetailCompletionStats,
    pub exercises: Vec<WorkoutDetailExercise>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkoutDetailHero {
    pub training_plan_name: String,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub duration_minutes: Option<i64>,
    pub gym_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutDetailCompletionStats {
    pub exercise_count: i64,
    pub completed_set_count: i64,
    pub average_duration_minutes: Option<i64>,
    pub workout_progress: Option<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutDetailExercise {
    pub training_plan_exercise_id: String,
    pub exercise_position: i32,
    pub exercise_name: String,
    pub variant_id: Option<String>,
    pub variant_name: Option<String>,
    pub station_name: Option<String>,
    pub set_tracking_mode: Option<String>,
    pub repetition_kind: Option<String>,
    pub sets: Vec<WorkoutDetailSetLine>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutDetailSetLine {
    pub set_index: i32,
    pub set_side: String,
    pub load_value: Option<f64>,
    pub repetition_kind: Option<String>,
    pub repetition_value: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkoutHistorySummary {
    pub id: String,
    pub training_plan_name: String,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub gym_name: Option<String>,
    pub duration_minutes: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutProgressEntry {
    pub id: String,
    pub training_plan_name: String,
    pub completed_at: String,
    pub workout_progress: Option<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesPerformanceGroup {
    pub tone: String,
    pub rows: Vec<WorkoutExercisesPerformanceRow>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesPerformanceRow {
    pub variant_id: String,
    pub exercise_name: String,
    pub variant_name: String,
    pub last_performed_at: String,
    pub last_performed_days_ago: i32,
    pub last_performed_first_set_display: String,
    pub selected_station_average_score_30d: Option<f64>,
    pub variant_session_count_30d: i32,
    pub performance_status: String,
    pub performance_tone: String,
    pub score_trend_30d: Option<WorkoutExercisesScoreTrend30d>,
    pub strength_progression_12m: Option<WorkoutExercisesStrengthProgression12m>,
    pub personal_records_12m: Option<WorkoutExercisesPersonalRecords12m>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesScoreTrend30d {
    pub entries: Vec<WorkoutExercisesScoreTrendPoint>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesScoreTrendPoint {
    pub occurred_at: String,
    pub score: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesStrengthProgression12m {
    pub metric_modes: Vec<WorkoutExercisesStrengthMetricMode>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesStrengthMetricMode {
    pub id: String,
    pub label: String,
    pub family: String,
    pub station_modes: Vec<String>,
    pub points: Vec<WorkoutExercisesStrengthPoint>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesStrengthPoint {
    pub occurred_at: String,
    pub value: f64,
    pub station_id: Option<String>,
    pub station_label: Option<String>,
    pub is_primary_station: Option<bool>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesPersonalRecords12m {
    pub metric_family: String,
    pub entries: Vec<WorkoutExercisesPersonalRecordEntry>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutExercisesPersonalRecordEntry {
    pub occurred_at: String,
    pub load_kg: Option<f64>,
    pub reps: Option<i32>,
    pub seconds: Option<i32>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ActiveWorkout {
    pub id: String,
    pub training_plan_id: String,
    pub training_plan_name: String,
    pub gym_id: Option<String>,
    pub gym_name: Option<String>,
    pub started_at: String,
    pub updated_at: String,
    pub current_exercise_position: i32,
    pub total_exercise_count: i32,
    pub exercises: Vec<ActiveWorkoutExercise>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ActiveWorkoutExercise {
    pub training_plan_exercise_id: String,
    pub position: i32,
    pub exercise_name: String,
    pub selected_training_plan_exercise_variant_id: Option<String>,
    pub selected_variant_id: Option<String>,
    pub selected_variant_name: Option<String>,
    pub repetition_kind: Option<String>,
    pub load_input_mode: Option<String>,
    pub set_tracking_mode: Option<String>,
    pub selected_station_id: Option<String>,
    pub selected_station_name: Option<String>,
    pub effective_guidance: TrainingPlanGuidanceValues,
    pub skipped_at: Option<String>,
    pub completed_at: Option<String>,
    pub completed_sets: Vec<CompletedActiveWorkoutSet>,
    pub suggested_set: ActiveWorkoutSet,
    pub next_set: ActiveWorkoutNextSetHint,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ActiveWorkoutNextSetHint {
    pub set_index: i32,
    pub set_side: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompletedActiveWorkoutSet {
    pub set_index: i32,
    pub set_side: String,
    pub load_value: Option<f64>,
    pub repetition_value: Option<i32>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ActiveWorkoutSet {
    pub set_index: i32,
    pub set_side: String,
    pub load_value: Option<f64>,
    pub repetition_value: Option<i32>,
    pub basis: SuggestionBasis,
    pub explanation: Option<String>,
    pub alternative: Option<SuggestionAlternative>,
    pub other_station_hint: Option<OtherStationHint>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SuggestionBasis {
    None,
    Repeat,
    Progression,
    Adapted,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SuggestionAlternative {
    pub load_value: Option<f64>,
    pub repetition_value: Option<i32>,
    pub explanation: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct OtherStationHint {
    pub station_name: String,
    pub load_value: Option<f64>,
    pub repetition_value: Option<i32>,
    pub completed_at: String,
}

#[derive(Debug, Clone)]
pub struct NewWorkout {
    pub training_plan_id: String,
    pub gym_id: Option<String>,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub current_exercise_position: Option<i32>,
    pub exercises: Vec<NewWorkoutExercise>,
}

impl NewWorkout {
    pub fn validate_mode_invariants(&self) -> Result<(), String> {
        let configured_gym_mode = self.has_derived_configured_gym_mode();

        for exercise in &self.exercises {
            let has_option = has_value(
                exercise
                    .selected_training_plan_exercise_variant_id
                    .as_deref(),
            );
            let has_variant = has_value(exercise.selected_variant_id.as_deref());
            let has_station = has_value(exercise.selected_station_id.as_deref());

            if configured_gym_mode {
                if !has_option {
                    return Err(
                        "configured-gym workouts require selected_training_plan_exercise_variant_id for every exercise"
                            .to_owned(),
                    );
                }

                if !has_variant {
                    return Err(
                        "configured-gym workouts require selected_variant_id for every exercise"
                            .to_owned(),
                    );
                }
            } else if has_option || has_variant || has_station {
                return Err(
                    "free-mode workouts must not include selected option, variant, or station references"
                        .to_owned(),
                );
            }
        }

        Ok(())
    }

    fn has_derived_configured_gym_mode(&self) -> bool {
        self.gym_id
            .as_ref()
            .is_some_and(|gym_id| !gym_id.trim().is_empty())
    }
}

#[derive(Debug, Clone)]
pub struct NewWorkoutExercise {
    pub training_plan_exercise_id: String,
    pub position: i32,
    // These selections are still optional because the current renderer flow does not always
    // collect the final variant/station/option choice. Persist `NULL` until later plans replace
    // this placeholder path with real user-driven selections.
    pub selected_variant_id: Option<String>,
    pub selected_station_id: Option<String>,
    pub selected_training_plan_exercise_variant_id: Option<String>,
    pub load_input_mode: Option<String>,
    pub set_tracking_mode: Option<String>,
    pub skipped_at: Option<String>,
    pub completed_at: Option<String>,
    pub sets: Vec<NewWorkoutSet>,
}

#[derive(Debug, Clone)]
pub struct NewWorkoutSet {
    pub set_index: i32,
    pub set_side: String,
    pub repetition_kind: Option<String>,
    // Repetition value stays optional for now because the current vertical slice can still rely
    // on temporary fixed values or omit them entirely until the renderer captures real entry.
    pub repetition_value: Option<i32>,
    pub load_display_value: Option<f64>,
    pub load_display_unit: String,
    pub load_canonical_kg: Option<f64>,
    pub completed_at: Option<String>,
}

pub const REPETITION_KIND_REPS: &str = "REPS";
pub const REPETITION_KIND_SECS: &str = "SECS";

#[must_use]
pub fn normalize_repetition_kind(kind: Option<&str>) -> &'static str {
    match kind {
        Some(REPETITION_KIND_SECS) => REPETITION_KIND_SECS,
        _ => REPETITION_KIND_REPS,
    }
}

fn has_value(value: Option<&str>) -> bool {
    value.is_some_and(|candidate| !candidate.trim().is_empty())
}

#[cfg(test)]
mod tests;
