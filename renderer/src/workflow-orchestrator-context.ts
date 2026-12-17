import type { ActiveWorkoutApi, FetchJson } from './workout-api'
import type { ActiveWorkoutResponse } from './workout-contract'
import { countPersistedExercises } from './workout-contract-state'
import type { StravaStartCheck } from './strava-start-check'
import type { AppState, WorkoutPlan } from './workout-types'

const SYNC_PENDING_MESSAGE =
  'Connection issue. Your workout progress is still saved in this session on this device and has not synced yet. Keep this page open and retry when your network returns.'

export type WorkflowDependencies = {
  getState: () => AppState
  setState: (next: AppState) => void
  render: () => void
  fetchJson: FetchJson
  activeWorkoutApi: ActiveWorkoutApi
  now: () => string
  openConfirmDialog: (
    message: string,
    label: string,
    onConfirm: () => void | Promise<void>,
  ) => void
  closeConfirmDialog: () => void
  pulseUiFeedback: (key: keyof AppState['uiFeedback']) => void
  watchPendingShare?: (workoutId: string) => void
  checkStravaCoverage?: StravaStartCheck
}

export const savingStarted = (): AppState['workoutSave'] => ({
  isSaving: true,
  errorMessage: null,
})

export const savingFinished = (): AppState['workoutSave'] => ({
  isSaving: false,
  errorMessage: null,
})

export const reportSyncPending = (
  context: WorkflowDependencies,
  overrides: Partial<AppState> = {},
): void => {
  const current = context.getState()
  context.setState({
    ...current,
    ...overrides,
    workoutSave: {
      isSaving: false,
      errorMessage: SYNC_PENDING_MESSAGE,
    },
  })
}

export const editableExercise = (
  state: AppState,
): { workoutPlan: WorkoutPlan; exerciseIndex: number } | null => {
  if (
    state.viewState.screen !== 'exercise' ||
    !state.workoutPlan ||
    state.workoutSave.isSaving
  ) {
    return null
  }
  return {
    workoutPlan: state.workoutPlan,
    exerciseIndex: state.viewState.exerciseIndex,
  }
}

export const activeWorkoutFromResponse = (
  context: WorkflowDependencies,
  response: ActiveWorkoutResponse,
): AppState['activeWorkout'] => ({
  id: response.workout.id,
  startedAt: response.workout.started_at,
  persistedExerciseCount: countPersistedExercises(response),
  lastSetCompletedAt:
    context.getState().activeWorkout.lastSetCompletedAt ?? null,
})

export const markExercisesBeforeCursorReadOnly = (
  workoutPlan: WorkoutPlan,
  response: ActiveWorkoutResponse,
): void => {
  for (const [index, exercise] of workoutPlan.exercises.entries()) {
    exercise.isReadOnly = index < response.workout.current_exercise_position - 1
  }
}
