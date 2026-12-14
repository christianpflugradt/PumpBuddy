import { assert, vi } from 'vitest'
import type { ActiveWorkoutApi } from '../src/workout-api'
import type { AppState } from '../src/workout-types'

export const requireFixtureValue = <T>(value: T): NonNullable<T> => {
  assert.exists(value, 'Expected fixture value to exist')
  return value
}

export const createAppStateFixture = (): AppState => ({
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
  startScreen: {
    isLoading: false,
    isStarting: false,
    errorMessage: null,
    blockedStartModal: null,
    unmappedExercisesModal: null,
    trainingPlans: [],
    gyms: [],
    selectedTrainingPlanId: '',
    selectedGymId: '',
    selectedWorkoutMode: 'configured-gym',
  },
  workoutPlan: null,
  viewState: { screen: 'start' },
  completion: { startedAt: null, completedAt: null },
  confirmDialog: { message: null, confirmActionLabel: null, onConfirm: null },
  configuratorDraft: { source: null, isDirty: false },
  configuratorExitGuard: null,
  activeWorkout: { id: null, startedAt: null, persistedExerciseCount: 0 },
  workoutSave: { isSaving: false, errorMessage: null },
  uiFeedback: {
    completedSetPulseToken: 0,
    loadTickToken: 0,
    repsTickToken: 0,
  },
})

export const createActiveWorkoutApiFixture = (
  overrides: Partial<ActiveWorkoutApi> = {},
): ActiveWorkoutApi => ({
  createActiveWorkout: vi.fn(),
  updateActiveWorkout: vi.fn(),
  selectActiveWorkoutExerciseOption: vi.fn(),
  confirmActiveWorkoutSet: vi.fn(),
  deleteLatestActiveWorkoutSet: vi.fn(),
  skipActiveWorkoutExercise: vi.fn(),
  reopenActiveWorkoutExercise: vi.fn(),
  postponeActiveWorkoutExercise: vi.fn(),
  cancelActiveWorkout: vi.fn(),
  completeActiveWorkout: vi.fn(),
  shareWorkoutOnStrava: vi.fn(),
  ...overrides,
})
