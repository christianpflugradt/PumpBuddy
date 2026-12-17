import {
  loadWorkoutDetail,
  loadWorkoutExercisesPerformance,
  loadWorkoutHistory,
  loadWorkoutProgress,
} from './workout-api'
import {
  commitScreenState,
  createRequestTokens,
  type RequestTokens,
  runScreenLoad,
  type ScreenDataContext,
} from './workout-controller-screen-data-loading'

// The list loaders below derive their results from the state captured when
// loading started, not from the latest state.
const loadHistoryScreen = (context: ScreenDataContext): Promise<void> => {
  const state = context.getState()
  if (state.historyScreen.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    historyScreen: {
      ...state.historyScreen,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    load: () => loadWorkoutHistory(context.fetchJson),
    applySuccess: (workouts) => ({
      ...state,
      historyScreen: {
        workouts,
        isLoading: false,
        errorMessage: null,
        hasLoaded: true,
        restoreWorkoutId: state.historyScreen.restoreWorkoutId,
      },
    }),
    applyFailure: () => ({
      ...state,
      historyScreen: {
        ...state.historyScreen,
        isLoading: false,
        errorMessage: 'Unable to load workout history right now.',
        hasLoaded: false,
      },
    }),
  })
}

const loadProgressScreen = (context: ScreenDataContext): Promise<void> => {
  const state = context.getState()
  if (state.progressScreen.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    progressScreen: {
      ...state.progressScreen,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    load: () => loadWorkoutProgress(context.fetchJson),
    applySuccess: (response) => ({
      ...state,
      progressScreen: {
        ...state.progressScreen,
        workouts: response.workouts,
        isLoading: false,
        errorMessage: null,
        hasLoaded: true,
      },
    }),
    applyFailure: () => ({
      ...state,
      progressScreen: {
        ...state.progressScreen,
        isLoading: false,
        errorMessage: 'Unable to load progress right now.',
        hasLoaded: false,
      },
    }),
  })
}

const loadExercisesScreen = (context: ScreenDataContext): Promise<void> => {
  const state = context.getState()
  if (state.exercisesScreen.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    exercisesScreen: {
      ...state.exercisesScreen,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    load: () => loadWorkoutExercisesPerformance(context.fetchJson),
    applySuccess: (response) => ({
      ...state,
      exercisesScreen: {
        groups: response.groups,
        isLoading: false,
        errorMessage: null,
        hasLoaded: true,
        restoreScrollY: state.exercisesScreen.restoreScrollY,
      },
    }),
    applyFailure: () => ({
      ...state,
      exercisesScreen: {
        ...state.exercisesScreen,
        isLoading: false,
        errorMessage: 'Unable to load exercises performance right now.',
        hasLoaded: false,
      },
    }),
  })
}

const loadWorkoutDetailScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  workoutId: string,
): Promise<void> => {
  if (!workoutId.trim()) {
    return Promise.resolve()
  }

  const isStale = tokens.issue()
  commitScreenState(context, {
    ...context.getState(),
    workoutDetailScreen: {
      workoutId,
      detail: null,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadWorkoutDetail(context.fetchJson, workoutId),
    applySuccess: (detail) => ({
      ...context.getState(),
      workoutDetailScreen: {
        workoutId,
        detail,
        isLoading: false,
        errorMessage: null,
      },
    }),
    applyFailure: () => ({
      ...context.getState(),
      workoutDetailScreen: {
        workoutId,
        detail: null,
        isLoading: false,
        errorMessage: 'Unable to load workout detail right now.',
      },
    }),
  })
}

export const createWorkoutScreenLoaders = (context: ScreenDataContext) => {
  const workoutDetailTokens = createRequestTokens()

  return {
    loadHistoryScreenData: () => loadHistoryScreen(context),
    loadProgressScreenData: () => loadProgressScreen(context),
    loadExercisesScreenData: () => loadExercisesScreen(context),
    loadWorkoutDetailScreenData: (workoutId: string) =>
      loadWorkoutDetailScreen(context, workoutDetailTokens, workoutId),
  }
}
