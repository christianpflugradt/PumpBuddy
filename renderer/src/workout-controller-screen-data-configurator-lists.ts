import {
  loadConfiguratorExerciseVariants,
  loadConfiguratorStations,
  loadExerciseSummaries,
  loadGymSummaries,
  loadLoadProfileSummaries,
  loadTrainingPlanSummaries,
  type FetchJson,
} from './workout-api'
import {
  commitScreenState,
  createRequestTokens,
  type RequestTokens,
  runScreenLoad,
  type ScreenDataContext,
} from './workout-controller-screen-data-loading'
import type { AppState } from './workout-types'

type ConfiguratorCounts = NonNullable<
  AppState['configuratorOverviewScreen']
>['counts']

const emptyConfiguratorCounts = (): ConfiguratorCounts => ({
  loadProfiles: 0,
  gyms: 0,
  stations: 0,
  exercises: 0,
  exerciseVariants: 0,
  trainingPlans: 0,
})

const loadConfiguratorSummaries = (fetchJson: FetchJson) =>
  Promise.all([
    loadLoadProfileSummaries(fetchJson),
    loadGymSummaries(fetchJson),
    loadExerciseSummaries(fetchJson),
    loadTrainingPlanSummaries(fetchJson),
  ])

const countConfiguratorEntities = (
  [loadProfiles, gyms, exercises, trainingPlans]: Awaited<
    ReturnType<typeof loadConfiguratorSummaries>
  >,
  stationLists: unknown[][],
): ConfiguratorCounts => ({
  loadProfiles: loadProfiles.length,
  gyms: gyms.length,
  stations: stationLists.reduce(
    (total, stations) => total + stations.length,
    0,
  ),
  exercises: exercises.length,
  exerciseVariants: exercises.reduce(
    (total, exercise) => total + exercise.variant_count,
    0,
  ),
  trainingPlans: trainingPlans.length,
})

const configuratorOverviewFailureState = (
  context: ScreenDataContext,
): AppState => {
  const nextState = context.getState()
  return {
    ...nextState,
    configuratorOverviewScreen: {
      counts:
        nextState.configuratorOverviewScreen?.counts ??
        emptyConfiguratorCounts(),
      isLoading: false,
      errorMessage: 'Unable to load configurator overview right now.',
    },
  }
}

// Both requests are awaited here directly instead of through runScreenLoad
// to keep the number of microtask ticks until the state commit unchanged.
const loadConfiguratorOverviewScreen = async (
  context: ScreenDataContext,
  tokens: RequestTokens,
): Promise<void> => {
  const isStale = tokens.issue()
  const state = context.getState()
  const current = state.configuratorOverviewScreen
  if (current?.isLoading) {
    return
  }

  commitScreenState(context, {
    ...state,
    configuratorOverviewScreen: {
      counts: current?.counts ?? emptyConfiguratorCounts(),
      isLoading: true,
      errorMessage: null,
    },
  })

  try {
    const summaries = await loadConfiguratorSummaries(context.fetchJson)
    const stationLists = await Promise.all(
      summaries[1].map((gym) =>
        loadConfiguratorStations(context.fetchJson, gym.id),
      ),
    )
    if (isStale()) {
      return
    }
    commitScreenState(context, {
      ...context.getState(),
      configuratorOverviewScreen: {
        counts: countConfiguratorEntities(summaries, stationLists),
        isLoading: false,
        errorMessage: null,
      },
    })
  } catch {
    if (isStale()) {
      return
    }
    commitScreenState(context, configuratorOverviewFailureState(context))
  }
}

const loadConfiguratorLoadProfilesScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
): Promise<void> => {
  const isStale = tokens.issue()
  const state = context.getState()
  const current = state.configuratorLoadProfilesScreen
  if (current?.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    configuratorLoadProfilesScreen: {
      loadProfiles: current?.loadProfiles ?? [],
      isLoading: true,
      errorMessage: null,
      hasLoaded: current?.hasLoaded ?? false,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadLoadProfileSummaries(context.fetchJson),
    applySuccess: (loadProfiles) => ({
      ...context.getState(),
      configuratorLoadProfilesScreen: {
        loadProfiles,
        isLoading: false,
        errorMessage: null,
        hasLoaded: true,
      },
    }),
    applyFailure: () => {
      const nextState = context.getState()
      return {
        ...nextState,
        configuratorLoadProfilesScreen: {
          loadProfiles:
            nextState.configuratorLoadProfilesScreen?.loadProfiles ?? [],
          isLoading: false,
          errorMessage: 'Unable to load load profiles right now.',
          hasLoaded: false,
        },
      }
    },
  })
}

const loadConfiguratorGymsScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
): Promise<void> => {
  const isStale = tokens.issue()
  const state = context.getState()
  const current = state.configuratorGymsScreen
  if (current?.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    configuratorGymsScreen: {
      gyms: current?.gyms ?? [],
      isLoading: true,
      errorMessage: null,
      hasLoaded: current?.hasLoaded ?? false,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadGymSummaries(context.fetchJson),
    applySuccess: (gyms) => ({
      ...context.getState(),
      configuratorGymsScreen: {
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
        configuratorGymsScreen: {
          gyms: nextState.configuratorGymsScreen?.gyms ?? [],
          isLoading: false,
          errorMessage: 'Unable to load gyms right now.',
          hasLoaded: false,
        },
      }
    },
  })
}

const loadConfiguratorExercisesScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
): Promise<void> => {
  const isStale = tokens.issue()
  const state = context.getState()
  const current = state.configuratorExercisesScreen
  if (current?.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    configuratorExercisesScreen: {
      exercises: current?.exercises ?? [],
      isLoading: true,
      errorMessage: null,
      hasLoaded: current?.hasLoaded ?? false,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () => loadExerciseSummaries(context.fetchJson),
    applySuccess: (exercises) => ({
      ...context.getState(),
      configuratorExercisesScreen: {
        exercises,
        isLoading: false,
        errorMessage: null,
        hasLoaded: true,
      },
    }),
    applyFailure: () => {
      const nextState = context.getState()
      return {
        ...nextState,
        configuratorExercisesScreen: {
          exercises: nextState.configuratorExercisesScreen?.exercises ?? [],
          isLoading: false,
          errorMessage: 'Unable to load exercises right now.',
          hasLoaded: false,
        },
      }
    },
  })
}

const configuratorTrainingPlansFailureState = (
  context: ScreenDataContext,
): AppState => {
  const stale = context.getState().configuratorTrainingPlansScreen
  return {
    ...context.getState(),
    configuratorTrainingPlansScreen: {
      trainingPlans: stale?.trainingPlans ?? [],
      exercises: stale?.exercises ?? [],
      isLoading: false,
      errorMessage: 'Unable to load training plans right now.',
      hasLoaded: false,
    },
  }
}

// Both requests are awaited here directly instead of through runScreenLoad
// to keep the number of microtask ticks until the state commit unchanged.
const loadConfiguratorTrainingPlansScreen = async (
  context: ScreenDataContext,
  tokens: RequestTokens,
): Promise<void> => {
  const { fetchJson } = context
  const isStale = tokens.issue()
  const current = context.getState().configuratorTrainingPlansScreen
  commitScreenState(context, {
    ...context.getState(),
    configuratorTrainingPlansScreen: {
      trainingPlans: current?.trainingPlans ?? [],
      exercises: current?.exercises ?? [],
      isLoading: true,
      errorMessage: null,
      hasLoaded: current?.hasLoaded ?? false,
    },
  })

  try {
    const [trainingPlans, exerciseSummaries] = await Promise.all([
      loadTrainingPlanSummaries(fetchJson),
      loadExerciseSummaries(fetchJson),
    ])
    const exercises = await Promise.all(
      exerciseSummaries.map(async (exercise) => ({
        ...exercise,
        variants: await loadConfiguratorExerciseVariants(
          fetchJson,
          exercise.id,
        ),
      })),
    )
    if (isStale()) {
      return
    }
    commitScreenState(context, {
      ...context.getState(),
      configuratorTrainingPlansScreen: {
        trainingPlans,
        exercises,
        isLoading: false,
        errorMessage: null,
        hasLoaded: true,
      },
    })
  } catch {
    if (isStale()) {
      return
    }
    commitScreenState(context, configuratorTrainingPlansFailureState(context))
  }
}

export const createConfiguratorListLoaders = (context: ScreenDataContext) => {
  const overviewTokens = createRequestTokens()
  const loadProfilesTokens = createRequestTokens()
  const gymsTokens = createRequestTokens()
  const exercisesTokens = createRequestTokens()
  const trainingPlansTokens = createRequestTokens()

  return {
    loadConfiguratorOverviewScreenData: () =>
      loadConfiguratorOverviewScreen(context, overviewTokens),
    loadConfiguratorLoadProfilesScreenData: () =>
      loadConfiguratorLoadProfilesScreen(context, loadProfilesTokens),
    loadConfiguratorGymsScreenData: () =>
      loadConfiguratorGymsScreen(context, gymsTokens),
    loadConfiguratorExercisesScreenData: () =>
      loadConfiguratorExercisesScreen(context, exercisesTokens),
    loadConfiguratorTrainingPlansScreenData: () =>
      loadConfiguratorTrainingPlansScreen(context, trainingPlansTokens),
  }
}
