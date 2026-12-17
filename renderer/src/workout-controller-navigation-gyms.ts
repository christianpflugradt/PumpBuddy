import {
  closeStationLoadProfilePopup,
  commitState,
  type NavigationDeps,
  type NavigationHandlers,
  openStationDetail,
  readPayload,
  resolveTrainingPlanExerciseReturn,
  trimmedString,
} from './workout-controller-navigation-shared'
import type { AppState } from './workout-types'

type GymDetailSheet = AppState['gymDetailScreen']['activeSheet']

const gymDetailSheets: readonly unknown[] = [
  'exercises',
  'stations',
] satisfies GymDetailSheet[]

const isGymDetailSheet = (value: unknown): value is GymDetailSheet =>
  gymDetailSheets.includes(value)

const findGymVariant = (state: AppState, variantId: string) => {
  const detail = state.gymDetailScreen.detail
  if (!detail) {
    return null
  }

  for (const group of detail.exercise_groups) {
    const variant =
      group.variants.find((candidate) => candidate.variant_id === variantId) ??
      null
    if (variant) {
      return { group, variant }
    }
  }

  return null
}

type GymVariantMatch = NonNullable<ReturnType<typeof findGymVariant>>

const findStationVariant = (state: AppState, variantId: string) => {
  const detail = state.stationDetailScreen.detail
  if (!detail) {
    return null
  }

  for (const group of detail.suitable_variant_groups) {
    const variant =
      group.variants.find((candidate) => candidate.variant_id === variantId) ??
      null
    if (variant) {
      return { group, variant }
    }
  }

  return null
}

const sortedStationOptions = (match: GymVariantMatch) =>
  [...(match.variant.station_options ?? [])]
    .filter((option) => option.station_id.trim().length > 0)
    .sort((left, right) => left.station_name.localeCompare(right.station_name))

const openGymDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'gyms') {
    return
  }
  const gymId = trimmedString(readPayload(event)?.gymId)
  if (gymId.length === 0) {
    return
  }
  commitState(deps, {
    ...state,
    gymDetailScreen: {
      gymId,
      detail: null,
      activeSheet: 'stations',
      isLoading: true,
      errorMessage: null,
      stationChooser: null,
    },
    viewState: { screen: 'gym-detail', gymId },
  })
  void deps.loadGymDetailScreenData(gymId)
}

const switchGymDetailSheet = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'gym-detail') {
    return
  }
  const sheet = readPayload(event)?.sheet
  if (!isGymDetailSheet(sheet)) {
    return
  }
  commitState(deps, {
    ...state,
    gymDetailScreen: {
      ...state.gymDetailScreen,
      activeSheet: sheet,
      stationChooser: null,
    },
  })
}

const openGymStationDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'gym-detail') {
    return
  }
  const stationId = trimmedString(readPayload(event)?.stationId)
  if (stationId.length === 0) {
    return
  }
  openStationDetail(deps, state, state.viewState.gymId, stationId)
}

const openStationlessGymVariant = (
  deps: NavigationDeps,
  state: AppState,
  gymId: string,
  match: GymVariantMatch,
): void => {
  commitState(deps, {
    ...state,
    gymDetailScreen: { ...state.gymDetailScreen, stationChooser: null },
    viewState: {
      screen: 'exercise-variant-detail',
      variantId: match.variant.variant_id,
      returnScreen: 'gym-detail',
      returnGymId: gymId,
      fallbackExerciseName: match.group.exercise_name,
      fallbackVariantName: match.variant.variant_name,
    },
  })
}

const openGymVariant = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'gym-detail') {
    return
  }
  const variantId = trimmedString(readPayload(event)?.variantId)
  if (variantId.length === 0) {
    return
  }
  const match = findGymVariant(state, variantId)
  if (!match) {
    return
  }
  const { gymId } = state.viewState
  const stationOptions = sortedStationOptions(match)
  if (
    stationOptions.length === 0 ||
    match.variant.station_availability === 'STATIONLESS'
  ) {
    openStationlessGymVariant(deps, state, gymId, match)
    return
  }
  const [onlyStation] = stationOptions
  if (stationOptions.length === 1 && onlyStation) {
    openStationDetail(deps, state, gymId, onlyStation.station_id)
    return
  }
  commitState(deps, {
    ...state,
    gymDetailScreen: {
      ...state.gymDetailScreen,
      stationChooser: {
        variantId,
        exerciseName: match.group.exercise_name,
        variantName: match.variant.variant_name,
        stationOptions,
      },
    },
  })
}

const chooseGymVariantStation = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  const { stationChooser } = state.gymDetailScreen
  if (state.viewState.screen !== 'gym-detail' || !stationChooser) {
    return
  }
  const stationId = trimmedString(readPayload(event)?.stationId)
  const isKnownStation = stationChooser.stationOptions.some(
    (option) => option.station_id === stationId,
  )
  if (!isKnownStation) {
    return
  }
  openStationDetail(deps, state, state.viewState.gymId, stationId)
}

const dismissGymStationChooser = (
  _event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (!state.gymDetailScreen.stationChooser) {
    return
  }
  commitState(deps, {
    ...state,
    gymDetailScreen: { ...state.gymDetailScreen, stationChooser: null },
  })
}

const openStationLoadProfile = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'station-detail') {
    return
  }
  commitState(deps, {
    ...state,
    stationDetailScreen: {
      ...state.stationDetailScreen,
      loadProfilePopupOpen: true,
    },
  })
}

const dismissStationLoadProfile = (
  _event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (
    state.viewState.screen !== 'station-detail' ||
    !state.stationDetailScreen.loadProfilePopupOpen
  ) {
    return
  }
  commitState(deps, {
    ...state,
    stationDetailScreen: closeStationLoadProfilePopup(state),
  })
}

const openStationVariantDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'station-detail') {
    return
  }
  const variantId = trimmedString(readPayload(event)?.variantId)
  if (variantId.length === 0) {
    return
  }
  const match = findStationVariant(state, variantId)
  if (!match) {
    return
  }
  commitState(deps, {
    ...state,
    stationDetailScreen: closeStationLoadProfilePopup(state),
    viewState: {
      screen: 'exercise-variant-detail',
      variantId,
      returnScreen: 'station-detail',
      returnGymId: state.viewState.gymId,
      returnStationId: state.viewState.stationId,
      fallbackExerciseName: match.group.exercise_name,
      fallbackVariantName: match.variant.variant_name,
    },
  })
}

const returnFromStationDetail = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'station-detail') {
    return
  }
  const trainingPlanExerciseReturn = resolveTrainingPlanExerciseReturn(
    state.viewState,
  )
  if (trainingPlanExerciseReturn === 'invalid') {
    return
  }
  commitState(deps, {
    ...state,
    stationDetailScreen: closeStationLoadProfilePopup(state),
    viewState: trainingPlanExerciseReturn ?? {
      screen: 'gym-detail',
      gymId: state.viewState.gymId,
    },
  })
}

export const gymNavigationHandlers: NavigationHandlers = {
  'open-gym-detail': openGymDetail,
  'switch-gym-detail-sheet': switchGymDetailSheet,
  'open-station-detail': openGymStationDetail,
  'open-gym-variant': openGymVariant,
  'choose-gym-variant-station': chooseGymVariantStation,
  'dismiss-gym-station-chooser': dismissGymStationChooser,
  'open-station-load-profile': openStationLoadProfile,
  'dismiss-station-load-profile': dismissStationLoadProfile,
  'open-station-variant-detail': openStationVariantDetail,
  'navigate-back-from-station-detail': returnFromStationDetail,
}
