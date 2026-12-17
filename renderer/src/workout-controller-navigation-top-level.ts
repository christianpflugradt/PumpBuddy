import {
  commitState,
  type NavigationDeps,
  type NavigationHandlers,
} from './workout-controller-navigation-shared'
import type { AppState } from './workout-types'

type ViewState = AppState['viewState']

const navigableScreens = new Set<ViewState['screen']>([
  'start',
  'configurator-overview',
  'configurator-load-profiles',
  'configurator-load-profile-detail',
  'configurator-gyms',
  'configurator-exercises',
  'configurator-training-plans',
  'configurator-exercise-detail',
  'configurator-gym-detail',
  'about',
  'settings',
  'strava-exercise-mapping',
  'history',
  'progress',
  'exercises',
  'gyms',
  'training-plans',
  'training-plan-detail',
  'training-plan-exercise-detail',
  'gym-detail',
  'station-detail',
  'exercise-variant-detail',
  'workout-detail',
])

const stravaExerciseMappingSourceScreens = new Set<string>([
  'settings',
  'start',
  'completion',
  'workout-detail',
])

const canNavigateFromScreen = (state: AppState): boolean =>
  navigableScreens.has(state.viewState.screen)

const isProgressReturnFlow = (state: AppState): boolean => {
  if (state.viewState.screen === 'workout-detail') {
    return state.viewState.returnScreen === 'progress'
  }

  if (state.viewState.screen === 'exercise-variant-detail') {
    return state.viewState.returnWorkoutSourceScreen === 'progress'
  }

  return false
}

const clearProgressSelection = (state: AppState): AppState => {
  if ((state.progressScreen.selectedWorkoutId ?? null) === null) {
    return state
  }

  return {
    ...state,
    progressScreen: {
      ...state.progressScreen,
      selectedWorkoutId: null,
    },
  }
}

const leaveProgressFlow = (state: AppState): AppState =>
  state.viewState.screen === 'progress' || isProgressReturnFlow(state)
    ? clearProgressSelection(state)
    : state

type TopLevelNavigation = {
  viewState: ViewState
  load?: (deps: NavigationDeps) => Promise<void>
  keepProgressSelection?: boolean
}

const navigateToTopLevelScreen =
  ({ viewState, load, keepProgressSelection }: TopLevelNavigation) =>
  (_event: Event, deps: NavigationDeps): void => {
    const state = deps.getState()
    if (!canNavigateFromScreen(state)) {
      return
    }
    const nextState = keepProgressSelection ? state : leaveProgressFlow(state)
    commitState(deps, { ...nextState, viewState })
    if (load) {
      void load(deps)
    }
  }

const navigateHistory = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (!canNavigateFromScreen(state)) {
    return
  }

  if (
    state.viewState.screen === 'workout-detail' &&
    state.viewState.returnScreen === 'progress'
  ) {
    commitState(deps, { ...state, viewState: { screen: 'progress' } })
    return
  }

  const shouldLoadHistoryData = state.viewState.screen !== 'workout-detail'
  const restoreWorkoutId =
    state.viewState.screen === 'workout-detail'
      ? state.viewState.workoutId
      : state.historyScreen.restoreWorkoutId
  const nextState = leaveProgressFlow(state)

  commitState(deps, {
    ...nextState,
    historyScreen: {
      ...nextState.historyScreen,
      restoreWorkoutId,
    },
    viewState: { screen: 'history' },
  })

  if (shouldLoadHistoryData) {
    void deps.loadHistoryScreenData()
  }
}

const navigateExercises = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (!canNavigateFromScreen(state)) {
    return
  }

  const shouldLoadExercisesData =
    state.viewState.screen !== 'exercise-variant-detail'
  commitState(deps, {
    ...leaveProgressFlow(state),
    viewState: { screen: 'exercises' },
  })
  if (shouldLoadExercisesData) {
    void deps.loadExercisesScreenData()
  }
}

const navigateStravaExerciseMapping = (
  _event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (!stravaExerciseMappingSourceScreens.has(state.viewState.screen)) {
    return
  }
  commitState(deps, {
    ...state,
    startScreen: { ...state.startScreen, unmappedExercisesModal: null },
    viewState: { screen: 'strava-exercise-mapping' },
  })
}

const completeExercisesRestore = (
  _event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (state.exercisesScreen.restoreScrollY === null) {
    return
  }
  commitState(deps, {
    ...state,
    exercisesScreen: { ...state.exercisesScreen, restoreScrollY: null },
  })
}

const completeHistoryRestore = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.historyScreen.restoreWorkoutId === null) {
    return
  }
  commitState(deps, {
    ...state,
    historyScreen: { ...state.historyScreen, restoreWorkoutId: null },
  })
}

export const topLevelNavigationHandlers: NavigationHandlers = {
  'navigate-configurator-overview': navigateToTopLevelScreen({
    viewState: { screen: 'configurator-overview' },
    load: (deps) => deps.loadConfiguratorOverviewScreenData(),
  }),
  'navigate-configurator-load-profiles': navigateToTopLevelScreen({
    viewState: { screen: 'configurator-load-profiles' },
    load: (deps) => deps.loadConfiguratorLoadProfilesScreenData(),
  }),
  'navigate-configurator-gyms': navigateToTopLevelScreen({
    viewState: { screen: 'configurator-gyms' },
    load: (deps) => deps.loadConfiguratorGymsScreenData(),
  }),
  'navigate-configurator-exercises': navigateToTopLevelScreen({
    viewState: { screen: 'configurator-exercises' },
    load: (deps) => deps.loadConfiguratorExercisesScreenData(),
  }),
  'navigate-configurator-training-plans': navigateToTopLevelScreen({
    viewState: { screen: 'configurator-training-plans' },
    load: (deps) => deps.loadConfiguratorTrainingPlansScreenData(),
    keepProgressSelection: true,
  }),
  'navigate-settings': navigateToTopLevelScreen({
    viewState: { screen: 'settings' },
  }),
  'navigate-history': navigateHistory,
  'navigate-progress': navigateToTopLevelScreen({
    viewState: { screen: 'progress' },
    load: (deps) => deps.loadProgressScreenData(),
    keepProgressSelection: true,
  }),
  'navigate-exercises': navigateExercises,
  'navigate-gyms': navigateToTopLevelScreen({
    viewState: { screen: 'gyms' },
    load: (deps) => deps.loadGymsScreenData(),
  }),
  'navigate-training-plans': navigateToTopLevelScreen({
    viewState: { screen: 'training-plans' },
    load: (deps) => deps.loadTrainingPlansScreenData(),
  }),
  'navigate-strava-exercise-mapping': navigateStravaExerciseMapping,
  'navigate-about': navigateToTopLevelScreen({
    viewState: { screen: 'about' },
    load: (deps) => deps.loadAboutScreenMetadata(),
  }),
  'navigate-workout': navigateToTopLevelScreen({
    viewState: { screen: 'start' },
  }),
  'exercises-restore-complete': completeExercisesRestore,
  'history-restore-complete': completeHistoryRestore,
}
