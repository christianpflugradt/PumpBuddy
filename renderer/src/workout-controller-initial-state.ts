import type { AppState, SessionUser } from './workout-types'
import { createInitialStartScreenState } from './workout-state'
import { peekStravaOutcome } from './strava-outcome'

type ConfiguratorScreens = Pick<
  AppState,
  | 'configuratorLoadProfilesScreen'
  | 'configuratorLoadProfileDetailScreen'
  | 'configuratorGymsScreen'
  | 'configuratorExercisesScreen'
  | 'configuratorTrainingPlansScreen'
  | 'configuratorGymDetailScreen'
  | 'configuratorStationCompatibilityScreen'
>

type BrowsingScreens = Pick<
  AppState,
  | 'aboutScreen'
  | 'historyScreen'
  | 'progressScreen'
  | 'exercisesScreen'
  | 'gymsScreen'
  | 'trainingPlansScreen'
  | 'trainingPlanDetailScreen'
  | 'gymDetailScreen'
  | 'stationDetailScreen'
  | 'workoutDetailScreen'
>

const createInitialConfiguratorScreens = (): ConfiguratorScreens => ({
  configuratorLoadProfilesScreen: {
    loadProfiles: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
  },
  configuratorLoadProfileDetailScreen: {
    loadProfileId: null,
    detail: null,
    isLoading: false,
    errorMessage: null,
  },
  configuratorGymsScreen: {
    gyms: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
  },
  configuratorExercisesScreen: {
    exercises: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
  },
  configuratorTrainingPlansScreen: {
    trainingPlans: [],
    exercises: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
  },
  configuratorGymDetailScreen: {
    gymId: null,
    detail: null,
    stations: [],
    isLoading: false,
    errorMessage: null,
  },
  configuratorStationCompatibilityScreen: {
    gymId: null,
    stationId: null,
    detail: null,
    isLoading: false,
    errorMessage: null,
  },
})

const createInitialListScreens = (): Pick<
  BrowsingScreens,
  | 'aboutScreen'
  | 'historyScreen'
  | 'progressScreen'
  | 'exercisesScreen'
  | 'gymsScreen'
  | 'trainingPlansScreen'
> => ({
  aboutScreen: {
    metadata: null,
    errorMessage: null,
  },
  historyScreen: {
    workouts: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
    restoreWorkoutId: null,
  },
  progressScreen: {
    workouts: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
    selectedWorkoutId: null,
  },
  exercisesScreen: {
    groups: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
    restoreScrollY: null,
  },
  gymsScreen: {
    gyms: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
  },
  trainingPlansScreen: {
    trainingPlans: [],
    isLoading: false,
    errorMessage: null,
    hasLoaded: false,
    selectedTrainingPlanId: null,
    selectedGymId: null,
  },
})

const createInitialDetailScreens = (): Pick<
  BrowsingScreens,
  | 'trainingPlanDetailScreen'
  | 'gymDetailScreen'
  | 'stationDetailScreen'
  | 'workoutDetailScreen'
> => ({
  trainingPlanDetailScreen: {
    trainingPlanId: null,
    selectedGymId: null,
    selectedVersionNumber: null,
    detail: null,
    isLoading: false,
    errorMessage: null,
  },
  gymDetailScreen: {
    gymId: null,
    detail: null,
    activeSheet: 'stations',
    isLoading: false,
    errorMessage: null,
    stationChooser: null,
  },
  stationDetailScreen: {
    gymId: null,
    stationId: null,
    detail: null,
    isLoading: false,
    errorMessage: null,
    loadProfilePopupOpen: false,
  },
  workoutDetailScreen: {
    workoutId: null,
    detail: null,
    isLoading: false,
    errorMessage: null,
  },
})

const createInitialWorkoutState = (): Pick<
  AppState,
  | 'completion'
  | 'confirmDialog'
  | 'configuratorDraft'
  | 'configuratorExitGuard'
  | 'activeWorkout'
  | 'workoutSave'
  | 'uiFeedback'
> => ({
  completion: {
    startedAt: null,
    completedAt: null,
    averageDurationMinutes: null,
  },
  confirmDialog: {
    message: null,
    confirmActionLabel: null,
    onConfirm: null,
  },
  configuratorDraft: {
    source: null,
    isDirty: false,
  },
  configuratorExitGuard: null,
  activeWorkout: {
    id: null,
    startedAt: null,
    persistedExerciseCount: 0,
    lastSetCompletedAt: null,
  },
  workoutSave: {
    isSaving: false,
    errorMessage: null,
  },
  uiFeedback: {
    completedSetPulseToken: 0,
    loadTickToken: 0,
    repsTickToken: 0,
  },
})

const resolveInitialViewState = (): AppState['viewState'] =>
  peekStravaOutcome() === null ? { screen: 'start' } : { screen: 'settings' }

export const createInitialAppState = (
  sessionUser: SessionUser | null,
): AppState => ({
  sessionUser,
  ...createInitialConfiguratorScreens(),
  ...createInitialListScreens(),
  ...createInitialDetailScreens(),
  startScreen: createInitialStartScreenState(),
  workoutPlan: null,
  viewState: resolveInitialViewState(),
  ...createInitialWorkoutState(),
})
