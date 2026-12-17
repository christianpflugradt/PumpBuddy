import type { AppState } from './workout-types'
import type { AppStore, UiActionHandler } from './workout-controller-context'

const startWorkoutAction: UiActionHandler = (context) => {
  void context.orchestrator.startWorkout()
}

const startWorkoutAnywayAction: UiActionHandler = (context) => {
  if (context.getState().viewState.screen !== 'start') {
    return
  }
  void context.orchestrator.startWorkout({ skipStravaCheck: true })
}

const dismissStartBlockedModalAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (state.viewState.screen !== 'start') {
    return
  }
  context.setState({
    ...state,
    startScreen: { ...state.startScreen, blockedStartModal: null },
  })
  context.render()
}

export const startScreenActionHandlers: Record<string, UiActionHandler> = {
  'start-workout': startWorkoutAction,
  'start-workout-anyway': startWorkoutAnywayAction,
  'dismiss-start-blocked-modal': dismissStartBlockedModalAction,
}

const resolveStartScreenSelection = (
  action: string,
  value: string,
): Partial<AppState['startScreen']> | null => {
  if (action === 'select-training-plan') {
    return { selectedTrainingPlanId: value }
  }
  if (action === 'select-gym') {
    return { selectedGymId: value }
  }
  if (
    action === 'select-workout-mode' &&
    (value === 'configured-gym' || value === 'free-mode')
  ) {
    return { selectedWorkoutMode: value }
  }
  return null
}

export const handleStartScreenInput = (
  store: AppStore,
  action: string,
  value: string,
): void => {
  const selection = resolveStartScreenSelection(action, value)
  if (!selection) {
    return
  }
  const state = store.getState()
  store.setState({
    ...state,
    startScreen: {
      ...state.startScreen,
      ...selection,
      errorMessage: null,
      blockedStartModal: null,
    },
  })
  store.render()
}
