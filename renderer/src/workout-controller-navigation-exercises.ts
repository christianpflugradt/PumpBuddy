import {
  closeStationLoadProfilePopup,
  commitState,
  type NavigationDeps,
  type NavigationHandlers,
  readPayload,
  resolveTrainingPlanExerciseReturn,
  trimmedString,
} from './workout-controller-navigation-shared'
import type { AppState } from './workout-types'

type ViewState = AppState['viewState']
type ExerciseVariantDetailRoute = Extract<
  ViewState,
  { screen: 'exercise-variant-detail' }
>
type WorkoutDetailRoute = Extract<ViewState, { screen: 'workout-detail' }>

const restoreScrollYFrom = (scrollY: unknown): number =>
  typeof scrollY === 'number' && Number.isFinite(scrollY)
    ? Math.max(0, scrollY)
    : 0

const variantDetailFromWorkout = (
  variantId: string,
  workoutDetail: WorkoutDetailRoute,
): ExerciseVariantDetailRoute => ({
  screen: 'exercise-variant-detail',
  variantId,
  returnScreen: 'workout-detail',
  returnWorkoutId: workoutDetail.workoutId,
  ...(workoutDetail.returnScreen
    ? { returnWorkoutSourceScreen: workoutDetail.returnScreen }
    : {}),
})

const openVariantFromWorkoutDetail = (
  deps: NavigationDeps,
  state: AppState,
  route: ExerciseVariantDetailRoute,
): void => {
  commitState(deps, { ...state, viewState: route })
  if (!(state.exercisesScreen.hasLoaded || state.exercisesScreen.isLoading)) {
    void deps.loadExercisesScreenData()
  }
}

const openExerciseVariantDetail = (
  event: Event,
  deps: NavigationDeps,
): void => {
  const state = deps.getState()
  if (
    state.viewState.screen !== 'exercises' &&
    state.viewState.screen !== 'workout-detail'
  ) {
    return
  }
  const payload = readPayload(event)
  const variantId = trimmedString(payload?.variantId)
  if (variantId.length === 0) {
    return
  }
  if (state.viewState.screen === 'workout-detail') {
    openVariantFromWorkoutDetail(
      deps,
      state,
      variantDetailFromWorkout(variantId, state.viewState),
    )
    return
  }
  commitState(deps, {
    ...state,
    exercisesScreen: {
      ...state.exercisesScreen,
      restoreScrollY: restoreScrollYFrom(payload?.scrollY),
    },
    viewState: {
      screen: 'exercise-variant-detail',
      variantId,
      returnScreen: 'exercises',
    },
  })
}

type VariantDetailReturn = { viewState: ViewState; closesStationPopup: boolean }

const stationDetailReturn = (
  route: ExerciseVariantDetailRoute,
): VariantDetailReturn | 'invalid' | null => {
  if (
    route.returnScreen !== 'station-detail' ||
    typeof route.returnGymId !== 'string' ||
    typeof route.returnStationId !== 'string'
  ) {
    return null
  }
  const gymId = route.returnGymId.trim()
  const stationId = route.returnStationId.trim()
  if (gymId.length === 0 || stationId.length === 0) {
    return 'invalid'
  }
  return {
    viewState: { screen: 'station-detail', gymId, stationId },
    closesStationPopup: true,
  }
}

const gymDetailReturn = (
  route: ExerciseVariantDetailRoute,
): VariantDetailReturn | 'invalid' | null => {
  if (
    route.returnScreen !== 'gym-detail' ||
    typeof route.returnGymId !== 'string'
  ) {
    return null
  }
  const gymId = route.returnGymId.trim()
  if (gymId.length === 0) {
    return 'invalid'
  }
  return {
    viewState: { screen: 'gym-detail', gymId },
    closesStationPopup: false,
  }
}

const workoutDetailReturn = (
  route: ExerciseVariantDetailRoute,
): VariantDetailReturn | 'invalid' | null => {
  if (
    route.returnScreen !== 'workout-detail' ||
    typeof route.returnWorkoutId !== 'string'
  ) {
    return null
  }
  const workoutId = route.returnWorkoutId.trim()
  if (workoutId.length === 0) {
    return 'invalid'
  }
  return {
    viewState: {
      screen: 'workout-detail',
      workoutId,
      ...(route.returnWorkoutSourceScreen
        ? { returnScreen: route.returnWorkoutSourceScreen }
        : {}),
    },
    closesStationPopup: false,
  }
}

const trainingPlanExerciseReturn = (
  route: ExerciseVariantDetailRoute,
): VariantDetailReturn | 'invalid' | null => {
  const viewState = resolveTrainingPlanExerciseReturn(route)
  if (viewState === 'invalid' || viewState === null) {
    return viewState
  }
  return { viewState, closesStationPopup: false }
}

const variantDetailReturnResolvers = [
  trainingPlanExerciseReturn,
  stationDetailReturn,
  gymDetailReturn,
  workoutDetailReturn,
]

const resolveVariantDetailReturn = (
  route: ExerciseVariantDetailRoute,
): VariantDetailReturn | 'invalid' => {
  for (const resolve of variantDetailReturnResolvers) {
    const resolved = resolve(route)
    if (resolved !== null) {
      return resolved
    }
  }
  return { viewState: { screen: 'exercises' }, closesStationPopup: false }
}

const returnFromVariantDetail = (_event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (state.viewState.screen !== 'exercise-variant-detail') {
    return
  }
  const target = resolveVariantDetailReturn(state.viewState)
  if (target === 'invalid') {
    return
  }
  commitState(deps, {
    ...state,
    ...(target.closesStationPopup
      ? { stationDetailScreen: closeStationLoadProfilePopup(state) }
      : {}),
    viewState: target.viewState,
  })
}

const workoutSelectionFrom = (
  state: AppState,
  workoutId: string,
  openedFromHistory: boolean,
): Pick<AppState, 'progressScreen' | 'historyScreen'> => {
  if (openedFromHistory) {
    return {
      progressScreen: state.progressScreen,
      historyScreen: { ...state.historyScreen, restoreWorkoutId: workoutId },
    }
  }
  return {
    progressScreen: { ...state.progressScreen, selectedWorkoutId: workoutId },
    historyScreen: state.historyScreen,
  }
}

const openWorkoutDetail = (event: Event, deps: NavigationDeps): void => {
  const state = deps.getState()
  if (
    state.viewState.screen !== 'history' &&
    state.viewState.screen !== 'progress'
  ) {
    return
  }
  const workoutId = trimmedString(readPayload(event)?.workoutId)
  if (workoutId.length === 0) {
    return
  }
  const openedFromHistory = state.viewState.screen === 'history'
  commitState(deps, {
    ...state,
    ...workoutSelectionFrom(state, workoutId, openedFromHistory),
    workoutDetailScreen: {
      workoutId,
      detail: null,
      isLoading: true,
      errorMessage: null,
    },
    viewState: {
      screen: 'workout-detail',
      workoutId,
      ...(openedFromHistory ? {} : { returnScreen: 'progress' }),
    },
  })
  void deps.loadWorkoutDetailScreenData(workoutId)
}

export const exerciseNavigationHandlers: NavigationHandlers = {
  'open-exercise-variant-detail': openExerciseVariantDetail,
  'navigate-back-from-variant-detail': returnFromVariantDetail,
  'open-workout-detail': openWorkoutDetail,
}
