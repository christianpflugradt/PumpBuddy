import {
  loadConfiguratorExerciseVariantCompatibilities,
  loadConfiguratorExerciseVariants,
  loadConfiguratorStationCompatibilities,
  loadConfiguratorStations,
  loadGymDetail,
  loadLoadProfileDetail,
} from './workout-api'
import {
  commitScreenState,
  createRequestTokens,
  type RequestTokens,
  runScreenLoad,
  type ScreenDataContext,
} from './workout-controller-screen-data-loading'

const loadConfiguratorExerciseDetailScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  exerciseId: string,
): Promise<void> => {
  const isStale = tokens.issue()
  commitScreenState(context, {
    ...context.getState(),
    configuratorExerciseDetailScreen: {
      exerciseId,
      variants: [],
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadConfiguratorExerciseVariants(context.fetchJson, exerciseId),
    applySuccess: (variants) => ({
      ...context.getState(),
      configuratorExerciseDetailScreen: {
        exerciseId,
        variants,
        isLoading: false,
        errorMessage: null,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      configuratorExerciseDetailScreen: {
        exerciseId,
        variants: [],
        isLoading: false,
        errorMessage: 'Unable to load Variants right now.',
      },
    }),
  })
}

const loadConfiguratorGymDetailScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  gymId: string,
): Promise<void> => {
  if (!gymId.trim()) {
    return Promise.resolve()
  }
  const isStale = tokens.issue()
  commitScreenState(context, {
    ...context.getState(),
    configuratorGymDetailScreen: {
      gymId,
      detail: null,
      stations: [],
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () =>
      Promise.all([
        loadGymDetail(context.fetchJson, gymId),
        loadConfiguratorStations(context.fetchJson, gymId),
      ]),
    applySuccess: ([detail, stations]) => ({
      ...context.getState(),
      configuratorGymDetailScreen: {
        gymId,
        detail,
        stations,
        isLoading: false,
        errorMessage: null,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      configuratorGymDetailScreen: {
        gymId,
        detail: null,
        stations: [],
        isLoading: false,
        errorMessage: 'Unable to load Gym right now.',
      },
    }),
  })
}

const loadConfiguratorStationCompatibilityScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  ids: { gymId: string; stationId: string },
): Promise<void> => {
  const { gymId, stationId } = ids
  if (!(gymId.trim() && stationId.trim())) {
    return Promise.resolve()
  }
  const isStale = tokens.issue()
  commitScreenState(context, {
    ...context.getState(),
    configuratorStationCompatibilityScreen: {
      gymId,
      stationId,
      detail: null,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () =>
      loadConfiguratorStationCompatibilities(
        context.fetchJson,
        gymId,
        stationId,
      ),
    applySuccess: (detail) => ({
      ...context.getState(),
      configuratorStationCompatibilityScreen: {
        gymId,
        stationId,
        detail,
        isLoading: false,
        errorMessage: null,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      configuratorStationCompatibilityScreen: {
        gymId,
        stationId,
        detail: null,
        isLoading: false,
        errorMessage: 'Unable to load compatible Exercise Variants right now.',
      },
    }),
  })
}

const loadConfiguratorExerciseVariantCompatibilityScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  ids: { exerciseId: string; variantId: string },
): Promise<void> => {
  const { exerciseId, variantId } = ids
  if (!(exerciseId.trim() && variantId.trim())) {
    return Promise.resolve()
  }
  const isStale = tokens.issue()
  commitScreenState(context, {
    ...context.getState(),
    configuratorExerciseVariantCompatibilityScreen: {
      exerciseId,
      variantId,
      detail: null,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () =>
      loadConfiguratorExerciseVariantCompatibilities(
        context.fetchJson,
        exerciseId,
        variantId,
      ),
    applySuccess: (detail) => ({
      ...context.getState(),
      configuratorExerciseVariantCompatibilityScreen: {
        exerciseId,
        variantId,
        detail,
        isLoading: false,
        errorMessage: null,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      configuratorExerciseVariantCompatibilityScreen: {
        exerciseId,
        variantId,
        detail: null,
        isLoading: false,
        errorMessage: 'Unable to load compatible Stations right now.',
      },
    }),
  })
}

const loadConfiguratorLoadProfileDetailScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  loadProfileId: string,
): Promise<void> => {
  if (!loadProfileId.trim()) {
    return Promise.resolve()
  }
  const isStale = tokens.issue()
  commitScreenState(context, {
    ...context.getState(),
    configuratorLoadProfileDetailScreen: {
      loadProfileId,
      detail: null,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadLoadProfileDetail(context.fetchJson, loadProfileId),
    applySuccess: (detail) => ({
      ...context.getState(),
      configuratorLoadProfileDetailScreen: {
        loadProfileId,
        detail,
        isLoading: false,
        errorMessage: null,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      configuratorLoadProfileDetailScreen: {
        loadProfileId,
        detail: null,
        isLoading: false,
        errorMessage: 'Unable to load load profile detail right now.',
      },
    }),
  })
}

export const createConfiguratorDetailLoaders = (context: ScreenDataContext) => {
  const exerciseDetailTokens = createRequestTokens()
  const gymDetailTokens = createRequestTokens()
  const stationCompatibilityTokens = createRequestTokens()
  const exerciseVariantCompatibilityTokens = createRequestTokens()
  const loadProfileDetailTokens = createRequestTokens()

  return {
    loadConfiguratorExerciseDetailScreenData: (exerciseId: string) =>
      loadConfiguratorExerciseDetailScreen(
        context,
        exerciseDetailTokens,
        exerciseId,
      ),
    loadConfiguratorGymDetailScreenData: (gymId: string) =>
      loadConfiguratorGymDetailScreen(context, gymDetailTokens, gymId),
    loadConfiguratorStationCompatibilityScreenData: (
      gymId: string,
      stationId: string,
    ) =>
      loadConfiguratorStationCompatibilityScreen(
        context,
        stationCompatibilityTokens,
        { gymId, stationId },
      ),
    loadConfiguratorExerciseVariantCompatibilityScreenData: (
      exerciseId: string,
      variantId: string,
    ) =>
      loadConfiguratorExerciseVariantCompatibilityScreen(
        context,
        exerciseVariantCompatibilityTokens,
        { exerciseId, variantId },
      ),
    loadConfiguratorLoadProfileDetailScreenData: (loadProfileId: string) =>
      loadConfiguratorLoadProfileDetailScreen(
        context,
        loadProfileDetailTokens,
        loadProfileId,
      ),
  }
}
