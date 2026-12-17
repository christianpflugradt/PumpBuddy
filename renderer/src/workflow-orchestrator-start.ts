import {
  loadActiveWorkout,
  loadStartScreenData,
  loadTrainingPlanOptions,
} from './workout-api'
import type {
  ActiveWorkoutResponse,
  StravaUnmappedEntry,
} from './workout-contract'
import type {
  AppState,
  StartScreenState,
  WorkoutMode,
  WorkoutPlan,
} from './workout-types'
import { getNextViewState } from './workout-state'
import {
  buildBlockedStartModalState,
  buildWorkoutPlanFromActiveWorkout,
  buildWorkoutPlanFromFreeModeActiveWorkout,
  countPersistedExercises,
  selectDefaultGymId,
  selectDefaultTrainingPlanId,
} from './workout-contract-state'
import {
  savingFinished,
  type WorkflowDependencies,
} from './workflow-orchestrator-context'

type TrainingPlanOption = StartScreenState['trainingPlans'][number]

const workoutModeFromApiGymId = (gymId: string | null): WorkoutMode =>
  gymId === null ? 'free-mode' : 'configured-gym'

const gymIdForApiWorkoutMode = (
  mode: WorkoutMode,
  selectedGymId: string,
): string | null => (mode === 'free-mode' ? null : selectedGymId)

const emptyCompletion = (): AppState['completion'] => ({
  startedAt: null,
  completedAt: null,
  averageDurationMinutes: null,
  workoutProgress: null,
  workoutProgressStatus: 'NOT_ENOUGH_DATA',
})

const closedConfirmDialog = (): AppState['confirmDialog'] => ({
  message: null,
  confirmActionLabel: null,
  onConfirm: null,
})

const resetUiFeedback = (): AppState['uiFeedback'] => ({
  completedSetPulseToken: 0,
  loadTickToken: 0,
  repsTickToken: 0,
})

export const loadStartScreenSelections = async (
  context: WorkflowDependencies,
): Promise<void> => {
  const state = context.getState()
  const { trainingPlans, gyms } = await loadStartScreenData(context.fetchJson)

  context.setState({
    ...state,
    workoutPlan: null,
    viewState:
      state.viewState.screen === 'settings'
        ? state.viewState
        : { screen: 'start' },
    completion: emptyCompletion(),
    confirmDialog: closedConfirmDialog(),
    startScreen: {
      ...state.startScreen,
      isLoading: false,
      isStarting: false,
      errorMessage: null,
      blockedStartModal: null,
      trainingPlans,
      gyms,
      selectedTrainingPlanId: selectDefaultTrainingPlanId(trainingPlans),
      selectedGymId: selectDefaultGymId(gyms, state.sessionUser?.favoriteGymId),
      selectedWorkoutMode: 'configured-gym',
    },
    activeWorkout: {
      id: null,
      startedAt: null,
      persistedExerciseCount: 0,
      lastSetCompletedAt: null,
    },
    workoutSave: savingFinished(),
    uiFeedback: resetUiFeedback(),
  })
}

const loadRestoredTrainingPlanOptions = (
  context: WorkflowDependencies,
  response: ActiveWorkoutResponse,
): ReturnType<typeof loadTrainingPlanOptions> =>
  loadTrainingPlanOptions(
    context.fetchJson,
    response.workout.training_plan_id,
    response.workout.gym_id ?? '',
    response.workout.id,
  )

const restoreActiveWorkout = (
  context: WorkflowDependencies,
  response: ActiveWorkoutResponse,
  workoutPlan: WorkoutPlan,
): void => {
  const { workout } = response

  workoutPlan.exercises.forEach((exercise, index) => {
    exercise.isReadOnly = index < workout.current_exercise_position - 1
  })

  context.setState({
    ...context.getState(),
    workoutPlan,
    viewState: {
      screen: 'exercise',
      exerciseIndex: workout.current_exercise_position - 1,
    },
    confirmDialog: closedConfirmDialog(),
    startScreen: {
      ...context.getState().startScreen,
      isLoading: false,
      isStarting: false,
      errorMessage: null,
      blockedStartModal: null,
      selectedTrainingPlanId: workout.training_plan_id,
      selectedGymId: workout.gym_id ?? '',
      selectedWorkoutMode: workoutModeFromApiGymId(workout.gym_id),
    },
    completion: emptyCompletion(),
    activeWorkout: {
      id: workout.id,
      startedAt: workout.started_at,
      persistedExerciseCount: countPersistedExercises(response),
      lastSetCompletedAt: null,
    },
    workoutSave: savingFinished(),
    uiFeedback: resetUiFeedback(),
  })
}

export const bootstrapStartScreen = async (
  context: WorkflowDependencies,
): Promise<void> => {
  try {
    const activeWorkoutResponse = await loadActiveWorkout(context.fetchJson)

    if (activeWorkoutResponse) {
      const freeModeWorkout =
        workoutModeFromApiGymId(activeWorkoutResponse.workout.gym_id) ===
        'free-mode'
      const workoutPlan = freeModeWorkout
        ? buildWorkoutPlanFromFreeModeActiveWorkout(activeWorkoutResponse)
        : buildWorkoutPlanFromActiveWorkout(
            activeWorkoutResponse,
            await loadRestoredTrainingPlanOptions(
              context,
              activeWorkoutResponse,
            ),
          )
      restoreActiveWorkout(context, activeWorkoutResponse, workoutPlan)
    } else {
      await loadStartScreenSelections(context)
    }
  } catch {
    const current = context.getState()
    context.setState({
      ...current,
      startScreen: {
        ...current.startScreen,
        isLoading: false,
        isStarting: false,
        errorMessage: 'Unable to load start selections. Refresh and try again.',
        blockedStartModal: null,
      },
    })
  }

  context.render()
}

const selectedPlanToStart = (state: AppState): TrainingPlanOption | null => {
  if (
    !state.startScreen ||
    state.startScreen.isLoading ||
    state.startScreen.isStarting ||
    state.startScreen.errorMessage
  ) {
    return null
  }

  return (
    state.startScreen.trainingPlans.find(
      (plan) => plan.id === state.startScreen.selectedTrainingPlanId,
    ) ?? null
  )
}

const unmappedExercisesOf = async (
  context: WorkflowDependencies,
  options: { skipStravaCheck?: boolean },
  trainingPlanId: string,
  gymId: string | null,
): Promise<StravaUnmappedEntry[]> =>
  options.skipStravaCheck || !context.checkStravaCoverage
    ? []
    : context.checkStravaCoverage({ trainingPlanId, gymId })

const showUnmappedExercises = (
  context: WorkflowDependencies,
  unmapped: StravaUnmappedEntry[],
): void => {
  context.setState({
    ...context.getState(),
    startScreen: {
      ...context.getState().startScreen,
      isStarting: false,
      unmappedExercisesModal: unmapped,
    },
  })
  context.render()
}

const applyStartedWorkout = (
  context: WorkflowDependencies,
  createResponse: ActiveWorkoutResponse,
  nextWorkoutPlan: WorkoutPlan,
): void => {
  const nextState = {
    ...context.getState(),
    workoutPlan: nextWorkoutPlan,
    completion: emptyCompletion(),
    startScreen: {
      ...context.getState().startScreen,
      isStarting: false,
      blockedStartModal: null,
    },
    activeWorkout: {
      id: createResponse.workout.id,
      startedAt: createResponse.workout.started_at,
      persistedExerciseCount: countPersistedExercises(createResponse),
      lastSetCompletedAt: null,
    },
    workoutSave: savingFinished(),
    uiFeedback: resetUiFeedback(),
  } as AppState

  nextState.viewState = getNextViewState(
    nextState.viewState,
    'start-workout',
    nextWorkoutPlan.exercises.length,
  )
  context.setState(nextState)
}

const startFailureMessage = (mode: WorkoutMode): string =>
  mode === 'free-mode'
    ? 'Unable to prepare this workout for free mode.'
    : 'Unable to prepare this workout for the selected gym.'

const reportStartFailure = (
  context: WorkflowDependencies,
  error: unknown,
  selectedPlan: TrainingPlanOption,
): void => {
  const current = context.getState()
  const selectedGym =
    current.startScreen.gyms.find(
      (gym) => gym.id === current.startScreen.selectedGymId,
    ) ?? null
  const blockedStartModal =
    current.startScreen.selectedWorkoutMode === 'configured-gym'
      ? buildBlockedStartModalState(
          error,
          selectedPlan.name,
          selectedGym?.name ?? 'Configured Gym',
        )
      : null
  context.setState({
    ...current,
    startScreen: {
      ...current.startScreen,
      isStarting: false,
      errorMessage: blockedStartModal
        ? null
        : startFailureMessage(current.startScreen.selectedWorkoutMode),
      blockedStartModal,
    },
  })
}

export const startWorkout = async (
  context: WorkflowDependencies,
  options: { skipStravaCheck?: boolean } = {},
): Promise<void> => {
  const state = context.getState()
  const selectedPlan = selectedPlanToStart(state)
  if (!selectedPlan) {
    return
  }

  context.setState({
    ...state,
    startScreen: {
      ...state.startScreen,
      isStarting: true,
      errorMessage: null,
      blockedStartModal: null,
      unmappedExercisesModal: null,
    },
  })
  context.render()

  const unmapped = await unmappedExercisesOf(
    context,
    options,
    selectedPlan.id,
    gymIdForApiWorkoutMode(
      state.startScreen.selectedWorkoutMode,
      state.startScreen.selectedGymId,
    ),
  )
  if (unmapped.length > 0) {
    showUnmappedExercises(context, unmapped)
    return
  }

  try {
    const { startScreen } = state
    const createResponse = await context.activeWorkoutApi.createActiveWorkout({
      training_plan_id: selectedPlan.id,
      gym_id: gymIdForApiWorkoutMode(
        startScreen.selectedWorkoutMode,
        startScreen.selectedGymId,
      ),
      started_at: context.now(),
    })
    const nextWorkoutPlan =
      startScreen.selectedWorkoutMode === 'free-mode'
        ? buildWorkoutPlanFromFreeModeActiveWorkout(createResponse)
        : buildWorkoutPlanFromActiveWorkout(
            createResponse,
            await loadTrainingPlanOptions(
              context.fetchJson,
              selectedPlan.id,
              startScreen.selectedGymId,
            ),
          )
    applyStartedWorkout(context, createResponse, nextWorkoutPlan)
  } catch (error) {
    reportStartFailure(context, error, selectedPlan)
  }

  context.render()
}
