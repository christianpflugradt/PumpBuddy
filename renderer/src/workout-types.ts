import type {
  ActiveWorkoutSet,
  AboutMetadata,
  BlockedStartModalState,
  ConfiguratorStation,
  ExerciseSummary,
  GymDetailResponse,
  GymStationDetailResponse,
  GymStationOption,
  GymSummary,
  LoadProfileDetailResponse,
  LoadProfileSummary,
  PlanExerciseOptionSummary,
  TrainingPlanGuidanceValues,
  TrainingPlanDetailResponse,
  TrainingPlanSummary,
  WorkoutDetailResponse,
  WorkoutExercisesPerformanceGroup,
  WorkoutHistorySummary,
  WorkoutProgressEntry,
  StravaShare,
  StravaUnmappedEntry,
  WorkoutProgressStatus,
} from './workout-contract'
import type { SideMenuMiddleClickCounts } from './side-menu-preferences'

export type WorkoutPlan = {
  id: string
  name: string
  exercises: ExerciseStep[]
}

// UI token only; persisted/API workout mode is derived from gym_id at boundaries.
export type WorkoutMode = 'configured-gym' | 'free-mode'

export type WorkoutSetDraft = {
  loadValue: number | null
  reps: number
}

export type RepetitionKind = 'REPS' | 'SECS'

export type LoadInputMode = 'TOTAL' | 'PER_SIDE'
export type SetTrackingMode = 'UNILATERAL' | 'BILATERAL'
export type SetSide = 'LEFT' | 'RIGHT' | 'BILATERAL'

export type WorkoutSetDraftInput = {
  loadValue: string
  reps: string
}

export type CompletedExerciseSet = WorkoutSetDraft & {
  setIndex: number
  setSide?: SetSide
}

export type ExerciseStep = {
  trainingPlanExerciseId: string
  name: string
  fallbackOptions: PlanExerciseOptionSummary[]
  selectedTrainingPlanExerciseVariantId: string | null
  selectedVariantId: string | null
  selectedStationId: string | null
  selectedStationProfileLoadsKg: number[]
  loadInputMode?: LoadInputMode | null
  repetitionKind: RepetitionKind
  setTrackingMode?: SetTrackingMode | null
  effectiveGuidance?: TrainingPlanGuidanceValues | undefined
  isFallbackOptionConfirmed: boolean
  skippedAt?: string | null
  suggestedSet: WorkoutSetDraft
  setSuggestion?: Pick<
    ActiveWorkoutSet,
    'explanation' | 'alternative' | 'other_station_hint'
  > | null
  activeSet: WorkoutSetDraft
  activeSetInput: WorkoutSetDraftInput
  completedSets: CompletedExerciseSet[]
  currentSetIndex?: number
  currentSetSide?: SetSide
  isReadOnly: boolean
  isSecsTimerRunning: boolean
}

export type ViewState =
  | { screen: 'start' }
  | { screen: 'configurator-overview' }
  | { screen: 'configurator-load-profiles' }
  | { screen: 'configurator-load-profile-detail'; loadProfileId: string | null }
  | { screen: 'configurator-gyms' }
  | { screen: 'configurator-exercises' }
  | { screen: 'configurator-training-plans' }
  | { screen: 'configurator-training-plan-detail'; trainingPlanId: string }
  | { screen: 'configurator-exercise-detail'; exerciseId: string | null }
  | {
      screen: 'configurator-exercise-variant-detail'
      exerciseId: string
      variantId: string | null
    }
  | { screen: 'configurator-gym-detail'; gymId: string | null }
  | {
      screen: 'configurator-station-detail'
      gymId: string
      stationId: string | null
      returnExerciseId?: string
      returnVariantId?: string | undefined
    }
  | { screen: 'history' }
  | { screen: 'progress' }
  | { screen: 'exercises' }
  | { screen: 'gyms' }
  | { screen: 'training-plans' }
  | {
      screen: 'training-plan-detail'
      trainingPlanId: string
      selectedGymId: string | null
      selectedVersionNumber: number | null
    }
  | {
      screen: 'training-plan-exercise-detail'
      trainingPlanId: string
      trainingPlanExerciseId: string
      selectedGymId: string | null
      selectedVersionNumber: number | null
    }
  | {
      screen: 'exercise-variant-detail'
      variantId: string
      returnScreen?:
        | 'exercises'
        | 'workout-detail'
        | 'gym-detail'
        | 'station-detail'
        | 'training-plan-exercise-detail'
      returnWorkoutId?: string | undefined
      returnWorkoutSourceScreen?: 'progress'
      returnGymId?: string
      returnStationId?: string
      returnTrainingPlanId?: string
      returnTrainingPlanExerciseId?: string
      returnSelectedGymId?: string | null
      returnSelectedVersionNumber?: number | null
      fallbackExerciseName?: string
      fallbackVariantName?: string
    }
  | { screen: 'gym-detail'; gymId: string }
  | {
      screen: 'station-detail'
      gymId: string
      stationId: string
      returnScreen?: 'training-plan-exercise-detail'
      returnTrainingPlanId?: string
      returnTrainingPlanExerciseId?: string
      returnSelectedGymId?: string | null
      returnSelectedVersionNumber?: number | null
    }
  | { screen: 'workout-detail'; workoutId: string; returnScreen?: 'progress' }
  | { screen: 'settings' }
  | { screen: 'about' }
  | { screen: 'strava-exercise-mapping' }
  | { screen: 'exercise'; exerciseIndex: number }
  | { screen: 'completion' }

export type SessionUser = {
  id: string
  displayName: string
  maxLoadKg?: number | undefined
  setDropPercent?: number | undefined
  progressionGapDays?: number | undefined
  login?: string | undefined
  registrationDate?: string | undefined
  favoriteGymId?: string | null | undefined
  sideMenuMiddleClickCounts?: SideMenuMiddleClickCounts | undefined
}

export type StartScreenState = {
  // Session user comes from existing /auth/session payload for greeting personalization.
  sessionUser?: SessionUser | null
  isLoading: boolean
  isStarting: boolean
  errorMessage: string | null
  blockedStartModal: BlockedStartModalState | null
  unmappedExercisesModal: StravaUnmappedEntry[] | null
  trainingPlans: TrainingPlanSummary[]
  gyms: GymSummary[]
  selectedTrainingPlanId: string
  selectedGymId: string
  selectedWorkoutMode: WorkoutMode
}

export type GymDetailActiveSheet = 'stations' | 'exercises'

export type ConfiguratorDraftSource =
  | 'configurator-load-profile-detail'
  | 'configurator-exercise-detail'
  | 'configurator-exercise-variant-detail'
  | 'configurator-gym-detail'
  | 'configurator-station-detail'
  | 'configurator-training-plan-detail'
  | 'configurator-training-plan-create'

export type GymStationChooserState = {
  variantId: string
  exerciseName: string
  variantName: string
  stationOptions: GymStationOption[]
} | null

export type AppState = {
  sessionUser?: SessionUser | null
  configuratorOverviewScreen?: {
    counts: {
      loadProfiles: number
      gyms: number
      stations: number
      exercises: number
      exerciseVariants: number
      trainingPlans: number
    }
    isLoading: boolean
    errorMessage: string | null
  }
  configuratorLoadProfilesScreen?: {
    loadProfiles: LoadProfileSummary[]
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
  }
  configuratorLoadProfileDetailScreen?: {
    loadProfileId: string | null
    detail: LoadProfileDetailResponse | null
    isLoading: boolean
    errorMessage: string | null
  }
  configuratorGymsScreen?: {
    gyms: GymSummary[]
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
  }
  configuratorExercisesScreen?:
    | {
        exercises: ExerciseSummary[]
        isLoading: boolean
        errorMessage: string | null
        hasLoaded: boolean
      }
    | undefined
  configuratorTrainingPlansScreen?: {
    trainingPlans: TrainingPlanSummary[]
    exercises: Array<
      ExerciseSummary & {
        variants: import('./workout-contract').ConfiguratorExerciseVariant[]
      }
    >
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
  }
  configuratorExerciseDetailScreen?:
    | {
        exerciseId: string
        variants: import('./workout-contract').ConfiguratorExerciseVariant[]
        isLoading: boolean
        errorMessage: string | null
      }
    | undefined
  configuratorGymDetailScreen?:
    | {
        gymId: string | null
        detail: GymDetailResponse | null
        stations?: ConfiguratorStation[] | undefined
        isLoading: boolean
        errorMessage: string | null
      }
    | undefined
  configuratorStationCompatibilityScreen?: {
    gymId: string | null
    stationId: string | null
    detail:
      | import('./workout-contract').ConfiguratorStationCompatibilityResponse
      | null
    isLoading: boolean
    errorMessage: string | null
  }
  configuratorExerciseVariantCompatibilityScreen?: {
    exerciseId: string | null
    variantId: string | null
    detail:
      | import('./workout-contract').ConfiguratorExerciseVariantCompatibilityResponse
      | null
    isLoading: boolean
    errorMessage: string | null
  }
  aboutScreen?: {
    metadata: AboutMetadata | null
    errorMessage: string | null
  }
  historyScreen: {
    workouts: WorkoutHistorySummary[]
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
    restoreWorkoutId: string | null
  }
  progressScreen: {
    workouts: WorkoutProgressEntry[]
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
    selectedWorkoutId?: string | null
  }
  exercisesScreen: {
    groups: WorkoutExercisesPerformanceGroup[]
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
    restoreScrollY: number | null
  }
  gymsScreen: {
    gyms: GymSummary[]
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
  }
  trainingPlansScreen: {
    trainingPlans: TrainingPlanSummary[]
    isLoading: boolean
    errorMessage: string | null
    hasLoaded: boolean
    selectedTrainingPlanId: string | null
    selectedGymId: string | null
  }
  trainingPlanDetailScreen: {
    trainingPlanId: string | null
    selectedGymId: string | null
    selectedVersionNumber: number | null
    detail: TrainingPlanDetailResponse | null
    isLoading: boolean
    errorMessage: string | null
  }
  gymDetailScreen: {
    gymId: string | null
    detail: GymDetailResponse | null
    activeSheet: GymDetailActiveSheet
    isLoading: boolean
    errorMessage: string | null
    stationChooser: GymStationChooserState
  }
  stationDetailScreen: {
    gymId: string | null
    stationId: string | null
    detail: GymStationDetailResponse | null
    isLoading: boolean
    errorMessage: string | null
    loadProfilePopupOpen: boolean
  }
  workoutDetailScreen?: {
    workoutId: string | null
    detail: WorkoutDetailResponse | null
    isLoading: boolean
    errorMessage: string | null
  }
  startScreen: StartScreenState
  workoutPlan: WorkoutPlan | null
  viewState: ViewState
  completion: {
    startedAt: string | null
    completedAt: string | null
    averageDurationMinutes?: number | null
    workoutProgress?: number | null
    workoutProgressStatus?: WorkoutProgressStatus
    workoutId?: string | null
    stravaShare?: StravaShare | null
  }
  confirmDialog: {
    message: string | null
    confirmActionLabel: string | null
    dismissActionLabel?: string
    onConfirm: (() => void | Promise<void>) | null
  }
  configuratorDraft: {
    source: ConfiguratorDraftSource | null
    isDirty: boolean
  }
  configuratorExitGuard: {
    source: ConfiguratorDraftSource
  } | null
  activeWorkout: {
    id: string | null
    startedAt: string | null
    persistedExerciseCount: number
    /** Frontend-only timestamp for the active workout's most recently completed set. */
    lastSetCompletedAt?: string | null
  }
  workoutSave: {
    isSaving: boolean
    errorMessage: string | null
  }
  uiFeedback: {
    completedSetPulseToken: number
    loadTickToken: number
    repsTickToken: number
  }
}
