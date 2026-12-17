import {
  commitState,
  type NavigationDeps,
  type NavigationHandlers,
  readPayload,
  trimmedString,
} from './workout-controller-navigation-shared'
import type { AppState } from './workout-types'

type ViewState = AppState['viewState']

const returnFrom =
  (fromScreen: ViewState['screen'], viewState: ViewState) =>
  (_event: Event, deps: NavigationDeps): void => {
    const state = deps.getState()
    if (state.viewState.screen !== fromScreen) {
      return
    }
    commitState(deps, { ...state, viewState })
  }

const loadingConfiguratorGymDetail = (
  gymId: string,
): AppState['configuratorGymDetailScreen'] => ({
  gymId,
  detail: null,
  stations: [],
  isLoading: true,
  errorMessage: null,
})

const openTrainingPlanDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  const trainingPlanId = trimmedString(readPayload(event)?.trainingPlanId)
  if (
    state.viewState.screen !== 'configurator-training-plans' ||
    !trainingPlanId
  ) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: { screen: 'configurator-training-plan-detail', trainingPlanId },
  })
  void deps.loadTrainingPlanDetailScreenData(trainingPlanId, null, null)
}

const startExerciseCreate = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'configurator-exercises') {
    return
  }
  commitState(deps, {
    ...state,
    viewState: { screen: 'configurator-exercise-detail', exerciseId: null },
  })
}

const openExerciseDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  const exerciseId = trimmedString(readPayload(event)?.exerciseId)
  if (
    state.viewState.screen !== 'configurator-exercises' ||
    !exerciseId ||
    !state.configuratorExercisesScreen?.exercises.some(
      (exercise) => exercise.id === exerciseId,
    )
  ) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: { screen: 'configurator-exercise-detail', exerciseId },
  })
  void deps.loadConfiguratorExerciseDetailScreenData(exerciseId)
}

const startExerciseVariantCreate = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  const exerciseId = readPayload(event)?.exerciseId as string | undefined
  if (
    state.viewState.screen !== 'configurator-exercise-detail' ||
    !exerciseId
  ) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'configurator-exercise-variant-detail',
      exerciseId,
      variantId: null,
    },
  })
}

const openExerciseVariantDetail = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  const payload = readPayload(event) as
    | { exerciseId?: string; variantId?: string }
    | undefined
  if (
    state.viewState.screen !== 'configurator-exercise-detail' ||
    !payload?.exerciseId ||
    !payload.variantId ||
    !state.configuratorExerciseDetailScreen?.variants.some(
      (variant) => variant.id === payload.variantId,
    )
  ) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'configurator-exercise-variant-detail',
      exerciseId: payload.exerciseId,
      variantId: payload.variantId,
    },
  })
  void deps.loadConfiguratorExerciseVariantCompatibilityScreenData(
    payload.exerciseId,
    payload.variantId,
  )
}

const openExerciseVariantCompatibleStation = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  const payload = readPayload(event)
  const gymId = trimmedString(payload?.gymId)
  const stationId = trimmedString(payload?.stationId)
  if (
    state.viewState.screen !== 'configurator-exercise-variant-detail' ||
    !gymId ||
    !stationId
  ) {
    return
  }
  commitState(deps, {
    ...state,
    configuratorGymDetailScreen: loadingConfiguratorGymDetail(gymId),
    viewState: {
      screen: 'configurator-station-detail',
      gymId,
      stationId,
      returnExerciseId: state.viewState.exerciseId,
      returnVariantId: state.viewState.variantId ?? undefined,
    },
  })
  void deps.loadConfiguratorGymDetailScreenData(gymId)
  void deps.loadConfiguratorLoadProfilesScreenData()
  void deps.loadConfiguratorStationCompatibilityScreenData(gymId, stationId)
}

const returnFromExerciseVariantDetail = (
  _event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'configurator-exercise-variant-detail') {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'configurator-exercise-detail',
      exerciseId: state.viewState.exerciseId,
    },
  })
}

const startGymCreate = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'configurator-gyms') {
    return
  }
  commitState(deps, {
    ...state,
    viewState: { screen: 'configurator-gym-detail', gymId: null },
  })
}

const openGymDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'configurator-gyms') {
    return
  }
  const gymId = trimmedString(readPayload(event)?.gymId)
  if (
    !(
      gymId &&
      state.configuratorGymsScreen?.gyms.some((gym) => gym.id === gymId)
    )
  ) {
    return
  }
  commitState(deps, {
    ...state,
    configuratorGymDetailScreen: loadingConfiguratorGymDetail(gymId),
    viewState: { screen: 'configurator-gym-detail', gymId },
  })
  void deps.loadConfiguratorGymDetailScreenData(gymId)
}

const startStationCreate = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (
    state.viewState.screen !== 'configurator-gym-detail' ||
    state.viewState.gymId === null
  ) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'configurator-station-detail',
      gymId: state.viewState.gymId,
      stationId: null,
    },
  })
  void deps.loadConfiguratorLoadProfilesScreenData()
}

const openStationDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  const stationId = trimmedString(readPayload(event)?.stationId)
  if (
    state.viewState.screen !== 'configurator-gym-detail' ||
    state.viewState.gymId === null ||
    !stationId
  ) {
    return
  }
  commitState(deps, {
    ...state,
    viewState: {
      screen: 'configurator-station-detail',
      gymId: state.viewState.gymId,
      stationId,
    },
  })
  void deps.loadConfiguratorLoadProfilesScreenData()
  void deps.loadConfiguratorStationCompatibilityScreenData(
    state.viewState.gymId,
    stationId,
  )
}

const returnFromStationDetail = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'configurator-station-detail') {
    return
  }
  const { returnExerciseId, returnVariantId, gymId } = state.viewState
  if (returnExerciseId && returnVariantId) {
    commitState(deps, {
      ...state,
      viewState: {
        screen: 'configurator-exercise-variant-detail',
        exerciseId: returnExerciseId,
        variantId: returnVariantId,
      },
    })
    void deps.loadConfiguratorExerciseVariantCompatibilityScreenData(
      returnExerciseId,
      returnVariantId,
    )
    return
  }
  commitState(deps, {
    ...state,
    viewState: { screen: 'configurator-gym-detail', gymId },
  })
}

const startLoadProfileCreate = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'configurator-load-profiles') {
    return
  }
  commitState(deps, {
    ...state,
    configuratorLoadProfileDetailScreen: {
      loadProfileId: null,
      detail: null,
      isLoading: false,
      errorMessage: null,
    },
    viewState: {
      screen: 'configurator-load-profile-detail',
      loadProfileId: null,
    },
  })
}

const openLoadProfileDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'configurator-load-profiles') {
    return
  }
  const loadProfileId = trimmedString(readPayload(event)?.loadProfileId)
  if (loadProfileId.length === 0) {
    return
  }
  const exists = Boolean(
    state.configuratorLoadProfilesScreen?.loadProfiles.some(
      (loadProfile) => loadProfile.id === loadProfileId,
    ),
  )
  if (!exists) {
    return
  }
  commitState(deps, {
    ...state,
    configuratorLoadProfileDetailScreen: {
      loadProfileId,
      detail: null,
      isLoading: true,
      errorMessage: null,
    },
    viewState: { screen: 'configurator-load-profile-detail', loadProfileId },
  })
  void deps.loadConfiguratorLoadProfileDetailScreenData(loadProfileId)
}

export const configuratorNavigationHandlers: NavigationHandlers = {
  'navigate-back-from-configurator-training-plan-create': returnFrom(
    'configurator-training-plans',
    { screen: 'configurator-training-plans' },
  ),
  'open-configurator-training-plan-detail': openTrainingPlanDetail,
  'navigate-back-from-configurator-training-plan-detail': returnFrom(
    'configurator-training-plan-detail',
    { screen: 'configurator-training-plans' },
  ),
  'start-configurator-exercise-create': startExerciseCreate,
  'open-configurator-exercise-detail': openExerciseDetail,
  'navigate-back-from-configurator-exercise-detail': returnFrom(
    'configurator-exercise-detail',
    { screen: 'configurator-exercises' },
  ),
  'start-configurator-exercise-variant-create': startExerciseVariantCreate,
  'open-configurator-exercise-variant-detail': openExerciseVariantDetail,
  'open-configurator-exercise-variant-compatible-station':
    openExerciseVariantCompatibleStation,
  'navigate-back-from-configurator-exercise-variant-detail':
    returnFromExerciseVariantDetail,
  'start-configurator-gym-create': startGymCreate,
  'open-configurator-gym-detail': openGymDetail,
  'navigate-back-from-configurator-gym-detail': returnFrom(
    'configurator-gym-detail',
    { screen: 'configurator-gyms' },
  ),
  'start-configurator-station-create': startStationCreate,
  'open-configurator-station-detail': openStationDetail,
  'navigate-back-from-configurator-station-detail': returnFromStationDetail,
  'start-configurator-load-profile-create': startLoadProfileCreate,
  'open-configurator-load-profile-detail': openLoadProfileDetail,
  'navigate-back-from-configurator-load-profile-detail': returnFrom(
    'configurator-load-profile-detail',
    { screen: 'configurator-load-profiles' },
  ),
}
