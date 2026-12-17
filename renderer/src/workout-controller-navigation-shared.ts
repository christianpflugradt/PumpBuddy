import type { ScreenDataLoaders } from './workout-controller-screen-data'
import type { AppState } from './workout-types'

export type NavigationDeps = ScreenDataLoaders & {
  getState: () => AppState
  setState: (next: AppState) => void
  render: () => void
}

export type NavigationHandler = (event: Event, deps: NavigationDeps) => void

export type NavigationHandlers = Record<string, NavigationHandler>

type ActionPayload = Record<string, unknown> | undefined

export const readPayload = (event: Event): ActionPayload =>
  (event as CustomEvent<{ payload?: unknown }>).detail?.payload as ActionPayload

export const trimmedString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''

export const trimmedStringOrNull = (value: unknown): string | null => {
  const trimmed = trimmedString(value)
  return trimmed.length > 0 ? trimmed : null
}

export const commitState = (deps: NavigationDeps, next: AppState): void => {
  deps.setState(next)
  deps.render()
}

export const closeStationLoadProfilePopup = (
  state: AppState,
): AppState['stationDetailScreen'] => ({
  ...state.stationDetailScreen,
  loadProfilePopupOpen: false,
})

export const openStationDetail = (
  deps: NavigationDeps,
  state: AppState,
  gymId: string,
  stationId: string,
): void => {
  commitState(deps, {
    ...state,
    gymDetailScreen: {
      ...state.gymDetailScreen,
      stationChooser: null,
    },
    stationDetailScreen: {
      gymId,
      stationId,
      detail: null,
      isLoading: true,
      errorMessage: null,
      loadProfilePopupOpen: false,
    },
    viewState: { screen: 'station-detail', gymId, stationId },
  })
  void deps.loadStationDetailScreenData(gymId, stationId)
}

type TrainingPlanExerciseReturnSource = {
  returnScreen?: string
  returnTrainingPlanId?: string
  returnTrainingPlanExerciseId?: string
  returnSelectedGymId?: string | null
  returnSelectedVersionNumber?: number | null
}

export const resolveTrainingPlanExerciseReturn = (
  source: TrainingPlanExerciseReturnSource,
):
  | Extract<AppState['viewState'], { screen: 'training-plan-exercise-detail' }>
  | null
  | 'invalid' => {
  if (
    source.returnScreen !== 'training-plan-exercise-detail' ||
    typeof source.returnTrainingPlanId !== 'string' ||
    typeof source.returnTrainingPlanExerciseId !== 'string'
  ) {
    return null
  }

  const trainingPlanId = source.returnTrainingPlanId.trim()
  const trainingPlanExerciseId = source.returnTrainingPlanExerciseId.trim()
  if (trainingPlanId.length === 0 || trainingPlanExerciseId.length === 0) {
    return 'invalid'
  }

  return {
    screen: 'training-plan-exercise-detail',
    trainingPlanId,
    trainingPlanExerciseId,
    selectedGymId: source.returnSelectedGymId ?? null,
    selectedVersionNumber: source.returnSelectedVersionNumber ?? null,
  }
}
