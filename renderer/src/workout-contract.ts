import type {
  LoadInputMode,
  RepetitionKind,
  SetSide,
  SetTrackingMode,
} from './workout-types'

export type TrainingPlanSummary = {
  id: string
  name: string
  exercise_count: number
  last_completed_at?: string | null
  start_selection_rank?: number
}

export type GymSummary = {
  id: string
  name: string
  // Optional while workout-facing consumers complete their staged migration.
  status?: 'new' | 'active' | 'inactive'
  station_count?: number | null
  last_visited_at?: string | null
}

export type LoadProfileSummary = {
  id: string
  name: string
  status: 'new' | 'active' | 'inactive'
  definition_kind: 'fixed_list' | 'formula'
  weight_unit: 'KG' | 'LBS'
  station_count: number
}

export type ExerciseSummary = {
  id: string
  name: string
  status: 'new' | 'active' | 'inactive'
  variant_count: number
}

export type ExerciseCreateRequest = {
  name: string
}

export type ExerciseUpdateRequest = {
  name: string
}

export type ConfiguratorExerciseVariant = {
  id: string
  exercise_id: string
  name: string
  status: 'new' | 'active' | 'inactive'
  requires_station: boolean
  load_input_mode: 'TOTAL' | 'PER_SIDE'
  set_tracking_mode: 'BILATERAL' | 'UNILATERAL'
  repetition_kind: 'REPS' | 'SECS'
}

export type ConfiguratorExerciseVariantCreateRequest = Pick<
  ConfiguratorExerciseVariant,
  | 'name'
  | 'requires_station'
  | 'load_input_mode'
  | 'set_tracking_mode'
  | 'repetition_kind'
>

export type ConfiguratorExerciseVariantUpdateRequest =
  | ConfiguratorExerciseVariantCreateRequest
  | Pick<ConfiguratorExerciseVariant, 'name'>

type LoadProfileDefinition = {
  kind: 'fixed_list' | 'formula'
  values?: number[]
  min?: number
  step?: number
}

export type LoadProfileDetailResponse = {
  id: string
  name: string
  status: 'new' | 'active' | 'inactive'
  weight_unit: 'KG' | 'LBS'
  station_count: number
  definition: LoadProfileDefinition
  possible_loads_kg: number[]
}

export type LoadProfileCreateRequest = {
  name: string
  weight_unit: 'KG' | 'LBS'
  definition: LoadProfileDefinition
}

export type LoadProfileUpdateRequest = {
  name: string
  weight_unit?: 'KG' | 'LBS'
  definition?: LoadProfileDefinition
}

export type GymStationOption = {
  station_id: string
  station_name: string
  station_profile_loads_kg?: number[]
}

export type GymExerciseVariantSummary = {
  variant_id: string
  variant_name: string
  requires_station: boolean
  station_availability: 'STATIONLESS' | 'SINGLE_STATION' | 'MULTI_STATION'
  repetition_kind: RepetitionKind
  load_input_mode: LoadInputMode
  set_tracking_mode: SetTrackingMode
  station_options: GymStationOption[]
}

export type GymExerciseGroup = {
  exercise_id: string
  exercise_name: string
  variants: GymExerciseVariantSummary[]
}

export type GymStationSummary = {
  id: string
  name: string
  load_profile_name: string
  suitable_variant_count: number
}

export type ConfiguratorStation = {
  id: string
  gym_id: string
  name: string
  load_profile: {
    id: string
    name: string
    status: 'new' | 'active' | 'inactive'
  }
  status: 'new' | 'active' | 'inactive'
}

export type ConfiguratorStationCreateRequest = {
  name: string
  load_profile_id: string
}
export type ConfiguratorStationUpdateRequest = {
  name: string
  load_profile_id?: string
}

type ConfiguratorStationCompatibilityVariant = {
  exercise_id: string
  exercise_name: string
  variant_id: string
  variant_name: string
  repetition_kind: RepetitionKind
  load_input_mode: LoadInputMode
  set_tracking_mode: SetTrackingMode
}

export type ConfiguratorStationCompatibilityResponse = {
  gym_id: string
  station_id: string
  enabled_variants: ConfiguratorStationCompatibilityVariant[]
  eligible_variants: ConfiguratorStationCompatibilityVariant[]
}

export type ConfiguratorStationCompatibilitySelectionRequest = {
  exercise_variant_ids: string[]
}

type ConfiguratorExerciseVariantCompatibilityStation = {
  gym_id: string
  gym_name: string
  station_id: string
  station_name: string
}

export type ConfiguratorExerciseVariantCompatibilityResponse = {
  exercise_id: string
  variant_id: string
  enabled_stations: ConfiguratorExerciseVariantCompatibilityStation[]
  eligible_stations: ConfiguratorExerciseVariantCompatibilityStation[]
}

export type ConfiguratorExerciseVariantCompatibilitySelectionRequest = {
  station_ids: Set<string>
}

export type GymDetailResponse = {
  id: string
  name: string
  status: 'new' | 'active' | 'inactive'
  station_count: number
  last_visited_at: string | null
  stations: GymStationSummary[]
  exercise_groups: GymExerciseGroup[]
}

export type GymCreateRequest = {
  name: string
}

export type GymUpdateRequest = {
  name: string
}

type GymLoadProfileSummary = {
  id: string
  name: string
  weight_unit: 'KG' | 'LBS'
  definition_kind: 'fixed_list' | 'formula'
  possible_loads_kg: number[]
}

export type GymStationExerciseVariantSummary = {
  variant_id: string
  variant_name: string
  repetition_kind: RepetitionKind
  load_input_mode: LoadInputMode
  set_tracking_mode: SetTrackingMode
}

export type GymStationExerciseGroup = {
  exercise_id: string
  exercise_name: string
  variants: GymStationExerciseVariantSummary[]
}

export type GymStationDetailResponse = {
  gym_id: string
  gym_name: string
  station_id: string
  station_name: string
  load_profile: GymLoadProfileSummary
  suitable_variant_groups: GymStationExerciseGroup[]
}

export type PlanExerciseOptionSummary = {
  id: string
  training_plan_exercise_id: string
  exercise_name: string
  exercise_position: number
  rep_min?: number | null
  rep_max?: number | null
  // Nullable in API payloads; optional here for compatibility with older cached state.
  target_sets?: number | null
  variant_id: string
  variant_name: string
  repetition_kind?: RepetitionKind | string
  station_id: string | null
  station_name: string | null
  station_profile_loads_kg?: number[]
  suggested_start_load_kg?: number | null
  last_completed_at?: string | null
  fallback_selection_rank?: number
  load_input_mode?: LoadInputMode | null
  set_tracking_mode?: SetTrackingMode | null
}

export type TrainingPlanDefinitionRequest = {
  name: string
  exercises: Array<{ exercise_id: string; allowed_variant_ids: string[] }>
  guidance?: TrainingPlanGuidance
  replace_existing_variant_override_count?: number
}

export type TrainingPlanGuidanceValues = {
  rep_min: number | null
  rep_max: number | null
  target_sets: number | null
}

type TrainingPlanExerciseVariantGuidanceOverride = {
  variant_id: string
  guidance: TrainingPlanGuidanceValues
}

type TrainingPlanExerciseGuidance = {
  exercise_id: string
  defaults: TrainingPlanGuidanceValues
  set_drop_percent?: number | null
  variant_overrides: TrainingPlanExerciseVariantGuidanceOverride[]
}

export type TrainingPlanGuidance = {
  exercises: TrainingPlanExerciseGuidance[]
}

export type TrainingPlanSaveResponse = {
  training_plan_id: string
  version_number: number
  created_new_version: boolean
}

export type TrainingPlanSaveImpactResponse = {
  creates_new_version: boolean
}

export type AboutMetadata = {
  app_version: string
  commit_hash_short: string
  build_timestamp_utc: string
  channel: 'stable'
}

export type StravaSettings = {
  client_id?: string
  has_client_secret: boolean
  connected: boolean
  athlete_name?: string
  sharing: {
    auto_share: boolean
    include_gym_name: boolean
    share_exercises: boolean
  }
  callback_domain: string
}

export type StravaSettingsUpdate = {
  client_id?: string
  client_secret?: string
  auto_share?: boolean
  include_gym_name?: boolean
  share_exercises?: boolean
}

export type StravaExerciseType = { key: string; label: string }

export type StravaUnmappedEntry = {
  kind: 'EXERCISE' | 'VARIANT'
  id: string
  name: string
  exercise_name: string
}

export type StravaExerciseMappingSource =
  | 'MANUAL'
  | 'AUTOMATIC'
  | 'INHERITED'
  | 'NONE'

export type StravaExerciseMappingVariant = {
  id: string
  name: string
  status: 'new' | 'active' | 'inactive'
  manual_type?: string
  automatic_type?: string
  effective_type?: string
  source: StravaExerciseMappingSource
}

export type StravaExerciseMapping = StravaExerciseMappingVariant & {
  variants: StravaExerciseMappingVariant[]
}

export type WorkoutProgressStatus = 'AVAILABLE' | 'NOT_ENOUGH_DATA'
export type WorkoutProgressTone = 'GREEN' | 'YELLOW' | 'RED' | 'GRAY'

type StravaShareStatus = 'NOT_SHARED' | 'PENDING' | 'SHARED' | 'FAILED'
type StravaShareErrorCode =
  | 'RECONNECT_REQUIRED'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'REJECTED'
  | 'STALLED'
  | 'UNMAPPED_EXERCISES'

export type StravaShare = {
  status: StravaShareStatus
  strava_activity_id?: number
  error_code?: StravaShareErrorCode
}

export type ShareWorkoutOnStravaRequest = {
  utc_offset_minutes: number
}

export type WorkoutSummary = {
  id: string
  training_plan_id: string
  training_plan_name: string
  gym_id: string | null
  gym_name: string | null
  started_at: string
  completed_at: string
  exercise_count: number
  completed_set_count: number
  average_duration_minutes?: number | null
  workout_progress?: number | null
  workout_progress_status: WorkoutProgressStatus
  strava_share?: StravaShare
}

export type WorkoutHistorySummary = {
  id: string
  training_plan_name: string
  started_at: string | null
  completed_at: string | null
  gym_name: string | null
  duration_minutes: number
}

export type WorkoutHistoryListResponse = WorkoutHistorySummary[]

export type WorkoutProgressEntry = {
  id: string
  training_plan_name: string
  completed_at: string
  workout_progress: number | null
  workout_progress_status: WorkoutProgressStatus
  progress_tone: WorkoutProgressTone
}

export type WorkoutProgressResponse = {
  workouts: WorkoutProgressEntry[]
}

export type WorkoutExercisesPerformanceTone =
  | 'GREEN'
  | 'YELLOW'
  | 'RED'
  | 'GRAY'

export type WorkoutExercisesPerformanceStatus = 'AVAILABLE' | 'NOT_ENOUGH_DATA'

type WorkoutExercisesScoreTrendPoint = {
  occurred_at: string
  score: number
}

type WorkoutExercisesScoreTrend30d = {
  entries: WorkoutExercisesScoreTrendPoint[]
}

type WorkoutExercisesStrengthPoint = {
  occurred_at: string
  value: number
  station_id?: string | null
  station_label?: string | null
  is_primary_station?: boolean | null
}

type WorkoutExercisesStrengthMetricMode = {
  id: string
  label: string
  family: 'kg' | 'reps' | 'time'
  station_modes: Array<'primary' | 'all'>
  points: WorkoutExercisesStrengthPoint[]
}

type WorkoutExercisesStrengthProgression12m = {
  metric_modes: WorkoutExercisesStrengthMetricMode[]
}

type WorkoutExercisesPersonalRecordMetricFamily =
  | 'load_x_reps'
  | 'load_x_seconds'
  | 'reps_only'
  | 'seconds_only'

type WorkoutExercisesPersonalRecordEntry = {
  occurred_at: string
  load_kg?: number | null
  reps?: number | null
  seconds?: number | null
}

type WorkoutExercisesPersonalRecords12m = {
  metric_family: WorkoutExercisesPersonalRecordMetricFamily
  entries: WorkoutExercisesPersonalRecordEntry[]
}

export type WorkoutExercisesPerformanceRow = {
  variant_id: string
  exercise_name: string
  variant_name: string
  last_performed_at: string
  last_performed_days_ago: number
  last_performed_first_set_display: string
  selected_station_average_score_30d: number | null
  variant_session_count_30d: number
  performance_status: WorkoutExercisesPerformanceStatus
  performance_tone: WorkoutExercisesPerformanceTone
  score_trend_30d?: WorkoutExercisesScoreTrend30d | null
  strength_progression_12m?: WorkoutExercisesStrengthProgression12m | null
  personal_records_12m?: WorkoutExercisesPersonalRecords12m | null
}

export type WorkoutExercisesPerformanceGroup = {
  tone: WorkoutExercisesPerformanceTone
  rows: WorkoutExercisesPerformanceRow[]
}

export type WorkoutExercisesPerformanceResponse = {
  groups: WorkoutExercisesPerformanceGroup[]
}

export type WorkoutDetailSetLine = {
  set_index: number
  set_side: 'LEFT' | 'RIGHT' | 'BILATERAL'
  load_value: number | null
  repetition_kind: RepetitionKind | null
  repetition_value: number | null
}

export type WorkoutDetailExercise = {
  training_plan_exercise_id: string
  variant_id?: string | null
  exercise_position: number
  exercise_name: string
  variant_name: string | null
  station_name: string | null
  set_tracking_mode: SetTrackingMode | null
  repetition_kind: RepetitionKind | null
  sets: WorkoutDetailSetLine[]
}

export type WorkoutDetailResponse = {
  id: string
  hero: {
    training_plan_name: string
    started_at: string | null
    completed_at: string | null
    duration_minutes: number | null
    gym_name: string | null
  }
  completion_stats: {
    exercise_count: number
    completed_set_count: number
    average_duration_minutes: number | null
    workout_progress: number | null
    workout_progress_status: WorkoutProgressStatus
  }
  exercises: WorkoutDetailExercise[]
  strava_share?: StravaShare
}

export type ActiveWorkoutSet = {
  set_index?: number
  set_side?: SetSide
  load_value?: number | null
  suggested_load_input_kg?: number | null
  suggested_load_total_kg?: number | null
  repetition_kind?: RepetitionKind | null
  repetition_value?: number | null
  basis?: 'NONE' | 'REPEAT' | 'PROGRESSION' | 'ADAPTED'
  explanation?: string | null
  alternative?: {
    suggested_load_input_kg: number | null
    suggested_load_total_kg: number | null
    repetition_value: number | null
    explanation: string
  } | null
  other_station_hint?: {
    station_name: string
    load_input_kg: number | null
    load_total_kg: number | null
    repetition_value: number | null
    completed_at: string
  } | null
}

type CompletedActiveWorkoutSet = {
  set_index: number
  set_side?: SetSide
  load_value: number | null
  load_value_per_side?: number | null
  repetition_kind?: RepetitionKind | null
  repetition_value?: number | null
}

type ActiveWorkoutExercise = {
  training_plan_exercise_id: string
  position: number
  exercise_name: string
  selected_training_plan_exercise_variant_id: string | null
  selected_variant_id: string | null
  selected_variant_name: string | null
  load_input_mode?: LoadInputMode | null
  set_tracking_mode?: SetTrackingMode | null
  selected_station_id: string | null
  selected_station_name: string | null
  effective_guidance?: TrainingPlanGuidanceValues
  skipped_at?: string | null
  completed_at?: string | null
  completed_sets: CompletedActiveWorkoutSet[]
  suggested_set: ActiveWorkoutSet | null
  next_set?: {
    set_index: number
    set_side: SetSide
  } | null
}

type ActiveWorkout = {
  id: string
  training_plan_id: string
  training_plan_name: string
  gym_id: string | null
  gym_name: string | null
  started_at: string
  updated_at: string
  current_exercise_position: number
  total_exercise_count: number
  exercises: ActiveWorkoutExercise[]
}

export type ActiveWorkoutResponse = {
  workout: ActiveWorkout
}

export type CreateWorkoutExerciseInput = {
  training_plan_exercise_id: string
  position: number
  selected_training_plan_exercise_variant_id: string | null
  selected_variant_id: string | null
  selected_station_id: string | null
  set: {
    load_value: number | null
    repetition_kind?: RepetitionKind
    repetition_value?: number
  }
}

export type CreateWorkoutRequest = {
  training_plan_id: string
  gym_id: string | null
  started_at: string | null
  completed_at: string | null
  exercises: CreateWorkoutExerciseInput[]
}

type ActiveWorkoutSetDraftInput = {
  load_value: number | null
  repetition_value: number | null
}

export type ConfirmActiveWorkoutSetRequest = {
  set: ActiveWorkoutSetDraftInput
}

export type CreateActiveWorkoutRequest = {
  training_plan_id: string
  gym_id: string | null
  started_at: string
}

export type UpdateActiveWorkoutRequest = {
  current_exercise_position: number
}

export type SelectActiveWorkoutExerciseOptionRequest = {
  training_plan_exercise_variant_id: string
  selected_station_id: string | null
}

export type SkipActiveWorkoutExerciseRequest = {
  skipped_at: string
  current_exercise_position: number
}

export type ReopenActiveWorkoutExerciseRequest = {
  current_exercise_position: number
}

export type PostponeActiveWorkoutExerciseRequest = {
  current_exercise_position: number
}

export type CompleteActiveWorkoutRequest = {
  completed_at: string
  utc_offset_minutes?: number
}

export type TrainingPlanExerciseVariantsResponse = {
  training_plan_id: string
  gym_id: string
  exercise_variants?: PlanExerciseOptionSummary[]
  options?: PlanExerciseOptionSummary[]
}

export type TrainingPlanExecutionStatus = 'GREEN' | 'YELLOW' | 'RED'
export type TrainingPlanVariantAvailability = 'AVAILABLE' | 'NOT_AVAILABLE'

export type TrainingPlanExerciseVariantDetail = {
  id: string
  training_plan_exercise_id: string
  variant_id: string
  variant_name: string
  requires_station: boolean
  rep_min: number | null
  rep_max: number | null
  target_sets: number | null
  repetition_kind: RepetitionKind
  load_input_mode: LoadInputMode
  set_tracking_mode: SetTrackingMode
  availability: TrainingPlanVariantAvailability | null
  compatible_stations: GymStationOption[]
  guidance_override: TrainingPlanGuidanceValues | null
  effective_guidance: TrainingPlanGuidanceValues
}

export type TrainingPlanExerciseDetail = {
  training_plan_exercise_id: string
  exercise_name: string
  exercise_position: number
  configured_variant_count: number
  executable_variant_count: number | null
  execution_status: TrainingPlanExecutionStatus | null
  default_guidance: TrainingPlanGuidanceValues
  set_drop_percent?: number | null
  variants: TrainingPlanExerciseVariantDetail[]
}

export type TrainingPlanDetailResponse = {
  id: string
  name: string
  selected_version_number: number
  versions: TrainingPlanVersionSummary[]
  selected_gym_id: string | null
  is_executable: boolean | null
  execution_status: TrainingPlanExecutionStatus | null
  execution_summary: string | null
  exercises: TrainingPlanExerciseDetail[]
}

type TrainingPlanVersionSummary = {
  version_number: number
  is_current: boolean
}

export type MissingExerciseDetail = {
  training_plan_exercise_id: string
  exercise_position: number
  exercise_name: string
  reason: string
}

type ErrorDetails = {
  selected_gym_id?: string
  missing_exercises?: MissingExerciseDetail[]
}

export type ErrorResponse = {
  message: string
  details?: ErrorDetails
}

export type BlockedStartModalState = {
  message: string
  trainingPlanName: string
  gymName: string
  missingExercises: MissingExerciseDetail[]
}
