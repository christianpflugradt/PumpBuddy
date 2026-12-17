import {
  loadGymDetail,
  loadGymSummaries,
  loadStationDetail,
} from './workout-api'
import {
  commitScreenState,
  createRequestTokens,
  type RequestTokens,
  runScreenLoad,
  type ScreenDataContext,
} from './workout-controller-screen-data-loading'

const loadGymsScreen = (context: ScreenDataContext): Promise<void> => {
  const state = context.getState()
  if (state.gymsScreen.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    gymsScreen: {
      ...state.gymsScreen,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    load: () => loadGymSummaries(context.fetchJson),
    applySuccess: (gyms) => ({
      ...context.getState(),
      gymsScreen: {
        gyms,
        isLoading: false,
        errorMessage: null,
        hasLoaded: true,
      },
    }),
    applyFailure: () => {
      const nextState = context.getState()
      return {
        ...nextState,
        gymsScreen: {
          ...nextState.gymsScreen,
          isLoading: false,
          errorMessage: 'Unable to load gyms right now.',
          hasLoaded: false,
        },
      }
    },
  })
}

const loadGymDetailScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  gymId: string,
): Promise<void> => {
  if (!gymId.trim()) {
    return Promise.resolve()
  }

  const isStale = tokens.issue()
  const state = context.getState()
  commitScreenState(context, {
    ...state,
    gymDetailScreen: {
      ...state.gymDetailScreen,
      gymId,
      detail: null,
      activeSheet: 'stations',
      isLoading: true,
      errorMessage: null,
      stationChooser: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadGymDetail(context.fetchJson, gymId),
    applySuccess: (detail) => ({
      ...context.getState(),
      gymDetailScreen: {
        gymId,
        detail,
        activeSheet: 'stations',
        isLoading: false,
        errorMessage: null,
        stationChooser: null,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      gymDetailScreen: {
        gymId,
        detail: null,
        activeSheet: 'stations',
        isLoading: false,
        errorMessage: 'Unable to load gym detail right now.',
        stationChooser: null,
      },
    }),
  })
}

const loadStationDetailScreen = (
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
    stationDetailScreen: {
      gymId,
      stationId,
      detail: null,
      isLoading: true,
      errorMessage: null,
      loadProfilePopupOpen: false,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadStationDetail(context.fetchJson, gymId, stationId),
    applySuccess: (detail) => ({
      ...context.getState(),
      stationDetailScreen: {
        gymId,
        stationId,
        detail,
        isLoading: false,
        errorMessage: null,
        loadProfilePopupOpen: false,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      stationDetailScreen: {
        gymId,
        stationId,
        detail: null,
        isLoading: false,
        errorMessage: 'Unable to load station detail right now.',
        loadProfilePopupOpen: false,
      },
    }),
  })
}

export const createGymScreenLoaders = (context: ScreenDataContext) => {
  const gymDetailTokens = createRequestTokens()
  const stationDetailTokens = createRequestTokens()

  return {
    loadGymsScreenData: () => loadGymsScreen(context),
    loadGymDetailScreenData: (gymId: string) =>
      loadGymDetailScreen(context, gymDetailTokens, gymId),
    loadStationDetailScreenData: (gymId: string, stationId: string) =>
      loadStationDetailScreen(context, stationDetailTokens, {
        gymId,
        stationId,
      }),
  }
}
