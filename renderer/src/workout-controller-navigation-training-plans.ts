import {
  commitState,
  type NavigationDeps,
  type NavigationHandlers,
  readPayload,
  trimmedString,
  trimmedStringOrNull,
} from './workout-controller-navigation-shared'
import type { AppState } from './workout-types'

const findTrainingPlanExerciseDetail = (state: AppState) => {
  if (state.viewState.screen !== 'training-plan-exercise-detail') {
    return null
  }

  const route = state.viewState
  const detail = state.trainingPlanDetailScreen.detail
  if (
    !detail ||
    state.trainingPlanDetailScreen.trainingPlanId !== route.trainingPlanId ||
    state.trainingPlanDetailScreen.selectedGymId !== route.selectedGymId
  ) {
    return null
  }

  const exercise =
    detail.exercises.find(
      (candidate) =>
        candidate.training_plan_exercise_id === route.trainingPlanExerciseId,
    ) ?? null
  return exercise ? { detail, exercise } : null
}

const findTrainingPlanExerciseVariant = (
  state: AppState,
  variantId: string,
) => {
  const match = findTrainingPlanExerciseDetail(state)
  if (!match) {
    return null
  }

  const variant =
    match.exercise.variants.find(
      (candidate) => candidate.variant_id === variantId,
    ) ?? null
  return variant ? { ...match, variant } : null
}

const isCompatibleTrainingPlanStation = (
  state: AppState,
  stationId: string,
): boolean =>
  Boolean(
    findTrainingPlanExerciseDetail(state)?.exercise.variants.some((variant) =>
      variant.compatible_stations.some(
        (station) => station.station_id === stationId,
      ),
    ),
  )

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

const openTrainingPlanDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'training-plans') {
    return
  }
  const payload = readPayload(event)
  const trainingPlanId = trimmedString(payload?.trainingPlanId)
  const selectedGymId = trimmedStringOrNull(payload?.selectedGymId)
  if (trainingPlanId.length === 0) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'training-plan-detail',
      trainingPlanId,
      selectedGymId,
      selectedVersionNumber: null,
    },
  })
  void deps.loadTrainingPlanDetailScreenData(
    trainingPlanId,
    selectedGymId,
    null,
  )
}

const openTrainingPlanExerciseDetail = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'training-plan-detail') {
    return
  }
  const trainingPlanExerciseId = trimmedString(
    readPayload(event)?.trainingPlanExerciseId,
  )
  if (trainingPlanExerciseId.length === 0) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'training-plan-exercise-detail',
      trainingPlanId: state.viewState.trainingPlanId,
      trainingPlanExerciseId,
      selectedGymId: state.viewState.selectedGymId,
      selectedVersionNumber: state.viewState.selectedVersionNumber,
    },
  })
}

const selectTrainingPlanDetailGym = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'training-plan-detail') {
    return
  }
  const selectedGymId = trimmedStringOrNull(readPayload(event)?.selectedGymId)
  const { trainingPlanId, selectedVersionNumber } = state.viewState
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'training-plan-detail',
      trainingPlanId,
      selectedGymId,
      selectedVersionNumber,
    },
  })
  void deps.loadTrainingPlanDetailScreenData(
    trainingPlanId,
    selectedGymId,
    selectedVersionNumber,
  )
}

const selectTrainingPlanDetailVersion = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'training-plan-detail') {
    return
  }
  const selectedVersionNumber = readPayload(event)?.selectedVersionNumber
  if (!isPositiveInteger(selectedVersionNumber)) {
    return
  }
  const { trainingPlanId, selectedGymId } = state.viewState
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'training-plan-detail',
      trainingPlanId,
      selectedGymId,
      selectedVersionNumber,
    },
  })
  void deps.loadTrainingPlanDetailScreenData(
    trainingPlanId,
    selectedGymId,
    selectedVersionNumber,
  )
}

const returnFromTrainingPlanDetail = (
  _event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'training-plan-detail') {
    return
  }
  commitState(deps, { ...state, viewState: { screen: 'training-plans' } })
}

const returnFromTrainingPlanExerciseDetail = (
  _event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'training-plan-exercise-detail') {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'training-plan-detail',
      trainingPlanId: state.viewState.trainingPlanId,
      selectedGymId: state.viewState.selectedGymId,
      selectedVersionNumber: state.viewState.selectedVersionNumber,
    },
  })
}

const openTrainingPlanExerciseVariantDetail = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'training-plan-exercise-detail') {
    return
  }
  const variantId = trimmedString(readPayload(event)?.variantId)
  if (variantId.length === 0) {
    return
  }
  const match = findTrainingPlanExerciseVariant(state, variantId)
  if (!match) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'exercise-variant-detail',
      variantId,
      returnScreen: 'training-plan-exercise-detail',
      returnTrainingPlanId: state.viewState.trainingPlanId,
      returnTrainingPlanExerciseId: state.viewState.trainingPlanExerciseId,
      returnSelectedGymId: state.viewState.selectedGymId,
      returnSelectedVersionNumber: state.viewState.selectedVersionNumber,
      fallbackExerciseName: match.exercise.exercise_name,
      fallbackVariantName: match.variant.variant_name,
    },
  })
}

const openTrainingPlanExerciseStationDetail = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (
    state.viewState.screen !== 'training-plan-exercise-detail' ||
    !state.viewState.selectedGymId
  ) {
    return
  }
  const stationId = trimmedString(readPayload(event)?.stationId)
  if (
    stationId.length === 0 ||
    !isCompatibleTrainingPlanStation(state, stationId)
  ) {
    return
  }
  const gymId = state.viewState.selectedGymId
  commitState(deps, {
    ...state,
    stationDetailScreen: {
      gymId,
      stationId,
      detail: null,
      isLoading: true,
      errorMessage: null,
      loadProfilePopupOpen: false,
    },
    viewState: {
      screen: 'station-detail',
      gymId,
      stationId,
      returnScreen: 'training-plan-exercise-detail',
      returnTrainingPlanId: state.viewState.trainingPlanId,
      returnTrainingPlanExerciseId: state.viewState.trainingPlanExerciseId,
      returnSelectedGymId: state.viewState.selectedGymId,
      returnSelectedVersionNumber: state.viewState.selectedVersionNumber,
    },
  })
  void deps.loadStationDetailScreenData(gymId, stationId)
}

export const trainingPlanNavigationHandlers: NavigationHandlers = {
  'open-training-plan-detail': openTrainingPlanDetail,
  'open-training-plan-exercise-detail': openTrainingPlanExerciseDetail,
  'select-training-plan-detail-gym': selectTrainingPlanDetailGym,
  'select-training-plan-detail-version': selectTrainingPlanDetailVersion,
  'navigate-back-from-training-plan-detail': returnFromTrainingPlanDetail,
  'navigate-back-from-training-plan-exercise-detail':
    returnFromTrainingPlanExerciseDetail,
  'open-training-plan-exercise-variant-detail':
    openTrainingPlanExerciseVariantDetail,
  'open-training-plan-exercise-station-detail':
    openTrainingPlanExerciseStationDetail,
}
