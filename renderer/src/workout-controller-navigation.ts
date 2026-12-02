import type { AppState } from './workout-types'

type GetState = () => AppState
type SetState = (next: AppState) => void

type Dependencies = {
  getState: GetState
  setState: SetState
  render: () => void
  loadAboutScreenMetadata: () => Promise<void>
  loadConfiguratorOverviewScreenData: () => Promise<void>
  loadConfiguratorLoadProfilesScreenData: () => Promise<void>
  loadConfiguratorGymsScreenData: () => Promise<void>
  loadConfiguratorExercisesScreenData: () => Promise<void>
  loadConfiguratorTrainingPlansScreenData: () => Promise<void>
  loadConfiguratorExerciseDetailScreenData: (
    exerciseId: string,
  ) => Promise<void>
  loadConfiguratorGymDetailScreenData: (gymId: string) => Promise<void>
  loadConfiguratorStationCompatibilityScreenData: (
    gymId: string,
    stationId: string,
  ) => Promise<void>
  loadConfiguratorExerciseVariantCompatibilityScreenData: (
    exerciseId: string,
    variantId: string,
  ) => Promise<void>
  loadConfiguratorLoadProfileDetailScreenData: (
    loadProfileId: string,
  ) => Promise<void>
  loadHistoryScreenData: () => Promise<void>
  loadProgressScreenData: () => Promise<void>
  loadExercisesScreenData: () => Promise<void>
  loadGymsScreenData: () => Promise<void>
  loadGymDetailScreenData: (gymId: string) => Promise<void>
  loadStationDetailScreenData: (
    gymId: string,
    stationId: string,
  ) => Promise<void>
  loadWorkoutDetailScreenData: (workoutId: string) => Promise<void>
  loadTrainingPlansScreenData: () => Promise<void>
  loadTrainingPlanDetailScreenData: (
    trainingPlanId: string,
    selectedGymId?: string | null,
    selectedVersionNumber?: number | null,
  ) => Promise<void>
}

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

const shouldClearProgressSelection = (state: AppState): boolean =>
  state.viewState.screen === 'progress' || isProgressReturnFlow(state)

const canNavigateFromScreen = (state: AppState): boolean =>
  state.viewState.screen === 'start' ||
  state.viewState.screen === 'configurator-overview' ||
  state.viewState.screen === 'configurator-load-profiles' ||
  state.viewState.screen === 'configurator-load-profile-detail' ||
  state.viewState.screen === 'configurator-gyms' ||
  state.viewState.screen === 'configurator-exercises' ||
  state.viewState.screen === 'configurator-training-plans' ||
  state.viewState.screen === 'configurator-exercise-detail' ||
  state.viewState.screen === 'configurator-gym-detail' ||
  state.viewState.screen === 'about' ||
  state.viewState.screen === 'settings' ||
  state.viewState.screen === 'history' ||
  state.viewState.screen === 'progress' ||
  state.viewState.screen === 'exercises' ||
  state.viewState.screen === 'gyms' ||
  state.viewState.screen === 'training-plans' ||
  state.viewState.screen === 'training-plan-detail' ||
  state.viewState.screen === 'training-plan-exercise-detail' ||
  state.viewState.screen === 'gym-detail' ||
  state.viewState.screen === 'station-detail' ||
  state.viewState.screen === 'exercise-variant-detail' ||
  state.viewState.screen === 'workout-detail'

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

export const handleScreenNavigationAction = (
  event: Event,
  action: string,
  deps: Dependencies,
): boolean => {
  const {
    getState,
    setState,
    render,
    loadAboutScreenMetadata,
    loadConfiguratorOverviewScreenData,
    loadConfiguratorLoadProfilesScreenData,
    loadConfiguratorGymsScreenData,
    loadConfiguratorExercisesScreenData,
    loadConfiguratorTrainingPlansScreenData,
    loadConfiguratorExerciseDetailScreenData,
    loadConfiguratorGymDetailScreenData,
    loadConfiguratorStationCompatibilityScreenData,
    loadConfiguratorExerciseVariantCompatibilityScreenData,
    loadConfiguratorLoadProfileDetailScreenData,
    loadHistoryScreenData,
    loadProgressScreenData,
    loadExercisesScreenData,
    loadGymsScreenData,
    loadGymDetailScreenData,
    loadStationDetailScreenData,
    loadWorkoutDetailScreenData,
    loadTrainingPlansScreenData,
    loadTrainingPlanDetailScreenData,
  } = deps

  const openStationDetail = (
    state: AppState,
    gymId: string,
    stationId: string,
  ): void => {
    setState({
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
    render()
    void loadStationDetailScreenData(gymId, stationId)
  }

  switch (action) {
    case 'navigate-configurator-overview': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({ ...nextState, viewState: { screen: 'configurator-overview' } })
      render()
      void loadConfiguratorOverviewScreenData()
      return true
    }
    case 'navigate-configurator-load-profiles': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'configurator-load-profiles' },
      })
      render()
      void loadConfiguratorLoadProfilesScreenData()
      return true
    }
    case 'navigate-configurator-gyms': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({ ...nextState, viewState: { screen: 'configurator-gyms' } })
      render()
      void loadConfiguratorGymsScreenData()
      return true
    }
    case 'navigate-configurator-exercises': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'configurator-exercises' },
      })
      render()
      void loadConfiguratorExercisesScreenData()
      return true
    }
    case 'navigate-configurator-training-plans': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'configurator-training-plans' },
      })
      render()
      void loadConfiguratorTrainingPlansScreenData()
      return true
    }
    case 'navigate-back-from-configurator-training-plan-create': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-training-plans') {
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'configurator-training-plans' },
      })
      render()
      return true
    }
    case 'open-configurator-training-plan-detail': {
      const state = getState()
      const id = (
        event as CustomEvent<{ payload?: { trainingPlanId?: unknown } }>
      ).detail?.payload?.trainingPlanId
      const trainingPlanId = typeof id === 'string' ? id.trim() : ''
      if (
        state.viewState.screen !== 'configurator-training-plans' ||
        !trainingPlanId
      ) {
        return true
      }
      setState({
        ...state,
        viewState: {
          screen: 'configurator-training-plan-detail',
          trainingPlanId,
        },
      })
      render()
      void loadTrainingPlanDetailScreenData(trainingPlanId, null, null)
      return true
    }
    case 'navigate-back-from-configurator-training-plan-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-training-plan-detail') {
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'configurator-training-plans' },
      })
      render()
      return true
    }
    case 'start-configurator-exercise-create': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-exercises') {
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'configurator-exercise-detail', exerciseId: null },
      })
      render()
      return true
    }
    case 'open-configurator-exercise-detail': {
      const state = getState()
      const payload = (
        event as CustomEvent<{ payload?: { exerciseId?: unknown } }>
      ).detail?.payload
      const exerciseId =
        typeof payload?.exerciseId === 'string' ? payload.exerciseId.trim() : ''
      if (
        state.viewState.screen !== 'configurator-exercises' ||
        !exerciseId ||
        !state.configuratorExercisesScreen?.exercises.some(
          (exercise) => exercise.id === exerciseId,
        )
      ) {
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'configurator-exercise-detail', exerciseId },
      })
      render()
      void loadConfiguratorExerciseDetailScreenData(exerciseId)
      return true
    }
    case 'navigate-back-from-configurator-exercise-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-exercise-detail') {
        return true
      }
      setState({ ...state, viewState: { screen: 'configurator-exercises' } })
      render()
      return true
    }
    case 'start-configurator-exercise-variant-create': {
      const state = getState()
      const exerciseId = (
        event as CustomEvent<{ payload?: { exerciseId?: string } }>
      ).detail?.payload?.exerciseId
      if (
        state.viewState.screen !== 'configurator-exercise-detail' ||
        !exerciseId
      ) {
        return true
      }
      setState({
        ...state,
        viewState: {
          screen: 'configurator-exercise-variant-detail',
          exerciseId,
          variantId: null,
        },
      })
      render()
      return true
    }
    case 'open-configurator-exercise-variant-detail': {
      const state = getState()
      const payload = (
        event as CustomEvent<{
          payload?: { exerciseId?: string; variantId?: string }
        }>
      ).detail?.payload
      if (
        state.viewState.screen !== 'configurator-exercise-detail' ||
        !payload?.exerciseId ||
        !payload.variantId ||
        !state.configuratorExerciseDetailScreen?.variants.some(
          (variant) => variant.id === payload.variantId,
        )
      ) {
        return true
      }
      setState({
        ...state,
        viewState: {
          screen: 'configurator-exercise-variant-detail',
          exerciseId: payload.exerciseId,
          variantId: payload.variantId,
        },
      })
      render()
      void loadConfiguratorExerciseVariantCompatibilityScreenData(
        payload.exerciseId,
        payload.variantId,
      )
      return true
    }
    case 'open-configurator-exercise-variant-compatible-station': {
      const state = getState()
      const payload = (
        event as CustomEvent<{
          payload?: { gymId?: unknown; stationId?: unknown }
        }>
      ).detail?.payload
      const gymId =
        typeof payload?.gymId === 'string' ? payload.gymId.trim() : ''
      const stationId =
        typeof payload?.stationId === 'string' ? payload.stationId.trim() : ''
      if (
        state.viewState.screen !== 'configurator-exercise-variant-detail' ||
        !gymId ||
        !stationId
      ) {
        return true
      }
      setState({
        ...state,
        configuratorGymDetailScreen: {
          gymId,
          detail: null,
          stations: [],
          isLoading: true,
          errorMessage: null,
        },
        viewState: {
          screen: 'configurator-station-detail',
          gymId,
          stationId,
          returnExerciseId: state.viewState.exerciseId,
          returnVariantId: state.viewState.variantId ?? undefined,
        },
      })
      render()
      void loadConfiguratorGymDetailScreenData(gymId)
      void loadConfiguratorLoadProfilesScreenData()
      void loadConfiguratorStationCompatibilityScreenData(gymId, stationId)
      return true
    }
    case 'navigate-back-from-configurator-exercise-variant-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-exercise-variant-detail') {
        return true
      }
      setState({
        ...state,
        viewState: {
          screen: 'configurator-exercise-detail',
          exerciseId: state.viewState.exerciseId,
        },
      })
      render()
      return true
    }
    case 'start-configurator-gym-create': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-gyms') {
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'configurator-gym-detail', gymId: null },
      })
      render()
      return true
    }
    case 'open-configurator-gym-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-gyms') {
        return true
      }
      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { gymId?: unknown }
        | undefined
      const gymId =
        typeof payload?.gymId === 'string' ? payload.gymId.trim() : ''
      if (
        !(
          gymId &&
          state.configuratorGymsScreen?.gyms.some((gym) => gym.id === gymId)
        )
      ) {
        return true
      }
      setState({
        ...state,
        configuratorGymDetailScreen: {
          gymId,
          detail: null,
          stations: [],
          isLoading: true,
          errorMessage: null,
        },
        viewState: { screen: 'configurator-gym-detail', gymId },
      })
      render()
      void loadConfiguratorGymDetailScreenData(gymId)
      return true
    }
    case 'navigate-back-from-configurator-gym-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-gym-detail') {
        return true
      }
      setState({ ...state, viewState: { screen: 'configurator-gyms' } })
      render()
      return true
    }
    case 'start-configurator-station-create': {
      const state = getState()
      if (
        state.viewState.screen !== 'configurator-gym-detail' ||
        state.viewState.gymId === null
      ) {
        return true
      }
      setState({
        ...state,
        viewState: {
          screen: 'configurator-station-detail',
          gymId: state.viewState.gymId,
          stationId: null,
        },
      })
      render()
      void loadConfiguratorLoadProfilesScreenData()
      return true
    }
    case 'open-configurator-station-detail': {
      const state = getState()
      const payload = (
        event as CustomEvent<{ payload?: { stationId?: unknown } }>
      ).detail?.payload
      const stationId =
        typeof payload?.stationId === 'string' ? payload.stationId.trim() : ''
      if (
        state.viewState.screen !== 'configurator-gym-detail' ||
        state.viewState.gymId === null ||
        !stationId
      ) {
        return true
      }
      setState({
        ...state,
        viewState: {
          screen: 'configurator-station-detail',
          gymId: state.viewState.gymId,
          stationId,
        },
      })
      render()
      void loadConfiguratorLoadProfilesScreenData()
      void loadConfiguratorStationCompatibilityScreenData(
        state.viewState.gymId,
        stationId,
      )
      return true
    }
    case 'navigate-back-from-configurator-station-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-station-detail') {
        return true
      }
      if (state.viewState.returnExerciseId && state.viewState.returnVariantId) {
        setState({
          ...state,
          viewState: {
            screen: 'configurator-exercise-variant-detail',
            exerciseId: state.viewState.returnExerciseId,
            variantId: state.viewState.returnVariantId,
          },
        })
        render()
        void loadConfiguratorExerciseVariantCompatibilityScreenData(
          state.viewState.returnExerciseId,
          state.viewState.returnVariantId,
        )
        return true
      }
      setState({
        ...state,
        viewState: {
          screen: 'configurator-gym-detail',
          gymId: state.viewState.gymId,
        },
      })
      render()
      return true
    }
    case 'start-configurator-load-profile-create': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-load-profiles') {
        return true
      }

      setState({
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
      render()
      return true
    }
    case 'open-configurator-load-profile-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-load-profiles') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { loadProfileId?: unknown }
        | undefined
      const loadProfileId =
        typeof payload?.loadProfileId === 'string'
          ? payload.loadProfileId.trim()
          : ''
      if (loadProfileId.length === 0) {
        return true
      }

      const exists = Boolean(
        state.configuratorLoadProfilesScreen?.loadProfiles.some(
          (loadProfile) => loadProfile.id === loadProfileId,
        ),
      )
      if (!exists) {
        return true
      }

      setState({
        ...state,
        configuratorLoadProfileDetailScreen: {
          loadProfileId,
          detail: null,
          isLoading: true,
          errorMessage: null,
        },
        viewState: {
          screen: 'configurator-load-profile-detail',
          loadProfileId,
        },
      })
      render()
      void loadConfiguratorLoadProfileDetailScreenData(loadProfileId)
      return true
    }
    case 'navigate-back-from-configurator-load-profile-detail': {
      const state = getState()
      if (state.viewState.screen !== 'configurator-load-profile-detail') {
        return true
      }

      setState({
        ...state,
        viewState: { screen: 'configurator-load-profiles' },
      })
      render()
      return true
    }
    case 'navigate-settings': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'settings' },
      })
      render()
      return true
    }
    case 'navigate-history': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }

      if (
        state.viewState.screen === 'workout-detail' &&
        state.viewState.returnScreen === 'progress'
      ) {
        setState({
          ...state,
          viewState: { screen: 'progress' },
        })
        render()
        return true
      }

      const shouldLoadHistoryData = state.viewState.screen !== 'workout-detail'
      const restoreWorkoutId =
        state.viewState.screen === 'workout-detail'
          ? state.viewState.workoutId
          : state.historyScreen.restoreWorkoutId
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state

      setState({
        ...nextState,
        historyScreen: {
          ...nextState.historyScreen,
          restoreWorkoutId,
        },
        viewState: { screen: 'history' },
      })
      render()

      if (shouldLoadHistoryData) {
        void loadHistoryScreenData()
      }
      return true
    }
    case 'navigate-progress': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'progress' },
      })
      render()
      void loadProgressScreenData()
      return true
    }
    case 'navigate-exercises': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }

      const shouldLoadExercisesData =
        state.viewState.screen !== 'exercise-variant-detail'
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'exercises' },
      })
      render()
      if (shouldLoadExercisesData) {
        void loadExercisesScreenData()
      }
      return true
    }
    case 'navigate-gyms': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'gyms' },
      })
      render()
      void loadGymsScreenData()
      return true
    }
    case 'navigate-training-plans': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'training-plans' },
      })
      render()
      void loadTrainingPlansScreenData()
      return true
    }
    case 'open-training-plan-detail': {
      const state = getState()
      if (state.viewState.screen !== 'training-plans') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { trainingPlanId?: unknown; selectedGymId?: unknown }
        | undefined
      const trainingPlanId =
        typeof payload?.trainingPlanId === 'string'
          ? payload.trainingPlanId.trim()
          : ''
      const selectedGymId =
        typeof payload?.selectedGymId === 'string' &&
        payload.selectedGymId.trim().length > 0
          ? payload.selectedGymId.trim()
          : null
      if (trainingPlanId.length === 0) {
        return true
      }

      setState({
        ...state,
        viewState: {
          screen: 'training-plan-detail',
          trainingPlanId,
          selectedGymId,
          selectedVersionNumber: null,
        },
      })
      render()
      void loadTrainingPlanDetailScreenData(trainingPlanId, selectedGymId, null)
      return true
    }
    case 'open-training-plan-exercise-detail': {
      const state = getState()
      if (state.viewState.screen !== 'training-plan-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { trainingPlanExerciseId?: unknown }
        | undefined
      const trainingPlanExerciseId =
        typeof payload?.trainingPlanExerciseId === 'string'
          ? payload.trainingPlanExerciseId.trim()
          : ''
      if (trainingPlanExerciseId.length === 0) {
        return true
      }

      setState({
        ...state,
        viewState: {
          screen: 'training-plan-exercise-detail',
          trainingPlanId: state.viewState.trainingPlanId,
          trainingPlanExerciseId,
          selectedGymId: state.viewState.selectedGymId,
          selectedVersionNumber: state.viewState.selectedVersionNumber,
        },
      })
      render()
      return true
    }
    case 'select-training-plan-detail-gym': {
      const state = getState()
      if (state.viewState.screen !== 'training-plan-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { selectedGymId?: unknown }
        | undefined
      const selectedGymId =
        typeof payload?.selectedGymId === 'string' &&
        payload.selectedGymId.trim().length > 0
          ? payload.selectedGymId.trim()
          : null
      const trainingPlanId = state.viewState.trainingPlanId

      setState({
        ...state,
        viewState: {
          screen: 'training-plan-detail',
          trainingPlanId,
          selectedGymId,
          selectedVersionNumber: state.viewState.selectedVersionNumber,
        },
      })
      render()
      void loadTrainingPlanDetailScreenData(
        trainingPlanId,
        selectedGymId,
        state.viewState.selectedVersionNumber,
      )
      return true
    }
    case 'select-training-plan-detail-version': {
      const state = getState()
      if (state.viewState.screen !== 'training-plan-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { selectedVersionNumber?: unknown }
        | undefined
      const selectedVersionNumber = payload?.selectedVersionNumber
      if (
        typeof selectedVersionNumber !== 'number' ||
        !Number.isInteger(selectedVersionNumber) ||
        selectedVersionNumber <= 0
      ) {
        return true
      }

      const { trainingPlanId, selectedGymId } = state.viewState
      setState({
        ...state,
        viewState: {
          screen: 'training-plan-detail',
          trainingPlanId,
          selectedGymId,
          selectedVersionNumber,
        },
      })
      render()
      void loadTrainingPlanDetailScreenData(
        trainingPlanId,
        selectedGymId,
        selectedVersionNumber,
      )
      return true
    }
    case 'navigate-back-from-training-plan-detail': {
      const state = getState()
      if (state.viewState.screen !== 'training-plan-detail') {
        return true
      }

      setState({
        ...state,
        viewState: { screen: 'training-plans' },
      })
      render()
      return true
    }
    case 'navigate-back-from-training-plan-exercise-detail': {
      const state = getState()
      if (state.viewState.screen !== 'training-plan-exercise-detail') {
        return true
      }

      setState({
        ...state,
        viewState: {
          screen: 'training-plan-detail',
          trainingPlanId: state.viewState.trainingPlanId,
          selectedGymId: state.viewState.selectedGymId,
          selectedVersionNumber: state.viewState.selectedVersionNumber,
        },
      })
      render()
      return true
    }
    case 'open-training-plan-exercise-variant-detail': {
      const state = getState()
      if (state.viewState.screen !== 'training-plan-exercise-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { variantId?: unknown }
        | undefined
      const variantId =
        typeof payload?.variantId === 'string' ? payload.variantId.trim() : ''
      if (variantId.length === 0) {
        return true
      }

      const match = findTrainingPlanExerciseVariant(state, variantId)
      if (!match) {
        return true
      }

      setState({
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
      render()
      return true
    }
    case 'open-training-plan-exercise-station-detail': {
      const state = getState()
      if (
        state.viewState.screen !== 'training-plan-exercise-detail' ||
        !state.viewState.selectedGymId
      ) {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { stationId?: unknown }
        | undefined
      const stationId =
        typeof payload?.stationId === 'string' ? payload.stationId.trim() : ''
      if (stationId.length === 0) {
        return true
      }

      const match = findTrainingPlanExerciseDetail(state)
      const isCompatibleStation = Boolean(
        match?.exercise.variants.some((variant) =>
          variant.compatible_stations.some(
            (station) => station.station_id === stationId,
          ),
        ),
      )
      if (!isCompatibleStation) {
        return true
      }

      const gymId = state.viewState.selectedGymId
      setState({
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
      render()
      void loadStationDetailScreenData(gymId, stationId)
      return true
    }
    case 'open-gym-detail': {
      const state = getState()
      if (state.viewState.screen !== 'gyms') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { gymId?: unknown }
        | undefined
      const gymId =
        typeof payload?.gymId === 'string' ? payload.gymId.trim() : ''
      if (gymId.length === 0) {
        return true
      }

      setState({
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
      render()
      void loadGymDetailScreenData(gymId)
      return true
    }
    case 'switch-gym-detail-sheet': {
      const state = getState()
      if (state.viewState.screen !== 'gym-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { sheet?: unknown }
        | undefined
      const sheet =
        payload?.sheet === 'exercises'
          ? 'exercises'
          : payload?.sheet === 'stations'
            ? 'stations'
            : null
      if (!sheet) {
        return true
      }

      setState({
        ...state,
        gymDetailScreen: {
          ...state.gymDetailScreen,
          activeSheet: sheet,
          stationChooser: null,
        },
      })
      render()
      return true
    }
    case 'open-station-detail': {
      const state = getState()
      if (state.viewState.screen !== 'gym-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { stationId?: unknown }
        | undefined
      const stationId =
        typeof payload?.stationId === 'string' ? payload.stationId.trim() : ''
      if (stationId.length === 0) {
        return true
      }

      openStationDetail(state, state.viewState.gymId, stationId)
      return true
    }
    case 'open-gym-variant': {
      const state = getState()
      if (state.viewState.screen !== 'gym-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { variantId?: unknown }
        | undefined
      const variantId =
        typeof payload?.variantId === 'string' ? payload.variantId.trim() : ''
      if (variantId.length === 0) {
        return true
      }

      const match = findGymVariant(state, variantId)
      if (!match) {
        return true
      }

      const stationOptions = [...(match.variant.station_options ?? [])]
        .filter((option) => option.station_id.trim().length > 0)
        .sort((left, right) =>
          left.station_name.localeCompare(right.station_name),
        )
      if (
        stationOptions.length === 0 ||
        match.variant.station_availability === 'STATIONLESS'
      ) {
        setState({
          ...state,
          gymDetailScreen: {
            ...state.gymDetailScreen,
            stationChooser: null,
          },
          viewState: {
            screen: 'exercise-variant-detail',
            variantId,
            returnScreen: 'gym-detail',
            returnGymId: state.viewState.gymId,
            fallbackExerciseName: match.group.exercise_name,
            fallbackVariantName: match.variant.variant_name,
          },
        })
        render()
        return true
      }

      const [onlyStation] = stationOptions
      if (stationOptions.length === 1 && onlyStation) {
        openStationDetail(state, state.viewState.gymId, onlyStation.station_id)
        return true
      }

      setState({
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
      render()
      return true
    }
    case 'choose-gym-variant-station': {
      const state = getState()
      if (
        state.viewState.screen !== 'gym-detail' ||
        !state.gymDetailScreen.stationChooser
      ) {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { stationId?: unknown }
        | undefined
      const stationId =
        typeof payload?.stationId === 'string' ? payload.stationId.trim() : ''
      const isKnownStation =
        state.gymDetailScreen.stationChooser.stationOptions.some(
          (option) => option.station_id === stationId,
        )
      if (!isKnownStation) {
        return true
      }

      openStationDetail(state, state.viewState.gymId, stationId)
      return true
    }
    case 'dismiss-gym-station-chooser': {
      const state = getState()
      if (!state.gymDetailScreen.stationChooser) {
        return true
      }

      setState({
        ...state,
        gymDetailScreen: {
          ...state.gymDetailScreen,
          stationChooser: null,
        },
      })
      render()
      return true
    }
    case 'open-station-load-profile': {
      const state = getState()
      if (state.viewState.screen !== 'station-detail') {
        return true
      }

      setState({
        ...state,
        stationDetailScreen: {
          ...state.stationDetailScreen,
          loadProfilePopupOpen: true,
        },
      })
      render()
      return true
    }
    case 'dismiss-station-load-profile': {
      const state = getState()
      if (
        state.viewState.screen !== 'station-detail' ||
        !state.stationDetailScreen.loadProfilePopupOpen
      ) {
        return true
      }

      setState({
        ...state,
        stationDetailScreen: {
          ...state.stationDetailScreen,
          loadProfilePopupOpen: false,
        },
      })
      render()
      return true
    }
    case 'open-station-variant-detail': {
      const state = getState()
      if (state.viewState.screen !== 'station-detail') {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { variantId?: unknown }
        | undefined
      const variantId =
        typeof payload?.variantId === 'string' ? payload.variantId.trim() : ''
      if (variantId.length === 0) {
        return true
      }

      const match = findStationVariant(state, variantId)
      if (!match) {
        return true
      }

      setState({
        ...state,
        stationDetailScreen: {
          ...state.stationDetailScreen,
          loadProfilePopupOpen: false,
        },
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
      render()
      return true
    }
    case 'open-exercise-variant-detail': {
      const state = getState()
      const openedFromExercises = state.viewState.screen === 'exercises'
      const openedFromWorkoutDetail =
        state.viewState.screen === 'workout-detail'
      if (!(openedFromExercises || openedFromWorkoutDetail)) {
        return true
      }
      const workoutDetailSource =
        state.viewState.screen === 'workout-detail'
          ? {
              workoutId: state.viewState.workoutId,
              returnScreen: state.viewState.returnScreen,
            }
          : null

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { variantId?: unknown; scrollY?: unknown }
        | undefined
      const variantId =
        typeof payload?.variantId === 'string' ? payload.variantId.trim() : ''
      if (variantId.length === 0) {
        return true
      }

      const nextState = {
        ...state,
        exercisesScreen: openedFromExercises
          ? {
              ...state.exercisesScreen,
              restoreScrollY:
                typeof payload?.scrollY === 'number' &&
                Number.isFinite(payload.scrollY)
                  ? Math.max(0, payload.scrollY)
                  : 0,
            }
          : state.exercisesScreen,
        viewState: openedFromWorkoutDetail
          ? {
              screen: 'exercise-variant-detail' as const,
              variantId,
              returnScreen: 'workout-detail' as const,
              returnWorkoutId: workoutDetailSource?.workoutId,
              ...(workoutDetailSource?.returnScreen
                ? {
                    returnWorkoutSourceScreen: workoutDetailSource.returnScreen,
                  }
                : {}),
            }
          : {
              screen: 'exercise-variant-detail' as const,
              variantId,
              returnScreen: 'exercises' as const,
            },
      }
      setState(nextState)
      render()
      if (
        openedFromWorkoutDetail &&
        !nextState.exercisesScreen.hasLoaded &&
        !nextState.exercisesScreen.isLoading
      ) {
        void loadExercisesScreenData()
      }
      return true
    }
    case 'navigate-back-from-variant-detail': {
      const state = getState()
      if (state.viewState.screen !== 'exercise-variant-detail') {
        return true
      }
      if (
        state.viewState.returnScreen === 'training-plan-exercise-detail' &&
        typeof state.viewState.returnTrainingPlanId === 'string' &&
        typeof state.viewState.returnTrainingPlanExerciseId === 'string'
      ) {
        const trainingPlanId = state.viewState.returnTrainingPlanId.trim()
        const trainingPlanExerciseId =
          state.viewState.returnTrainingPlanExerciseId.trim()
        if (
          trainingPlanId.length === 0 ||
          trainingPlanExerciseId.length === 0
        ) {
          return true
        }
        setState({
          ...state,
          viewState: {
            screen: 'training-plan-exercise-detail',
            trainingPlanId,
            trainingPlanExerciseId,
            selectedGymId: state.viewState.returnSelectedGymId ?? null,
            selectedVersionNumber:
              state.viewState.returnSelectedVersionNumber ?? null,
          },
        })
        render()
        return true
      }
      if (
        state.viewState.returnScreen === 'station-detail' &&
        typeof state.viewState.returnGymId === 'string' &&
        typeof state.viewState.returnStationId === 'string'
      ) {
        const gymId = state.viewState.returnGymId.trim()
        const stationId = state.viewState.returnStationId.trim()
        if (gymId.length === 0 || stationId.length === 0) {
          return true
        }
        setState({
          ...state,
          stationDetailScreen: {
            ...state.stationDetailScreen,
            loadProfilePopupOpen: false,
          },
          viewState: { screen: 'station-detail', gymId, stationId },
        })
        render()
        return true
      }
      if (
        state.viewState.returnScreen === 'gym-detail' &&
        typeof state.viewState.returnGymId === 'string'
      ) {
        const gymId = state.viewState.returnGymId.trim()
        if (gymId.length === 0) {
          return true
        }
        setState({
          ...state,
          viewState: { screen: 'gym-detail', gymId },
        })
        render()
        return true
      }
      if (
        state.viewState.returnScreen === 'workout-detail' &&
        typeof state.viewState.returnWorkoutId === 'string'
      ) {
        const workoutId = state.viewState.returnWorkoutId.trim()
        if (workoutId.length === 0) {
          return true
        }
        setState({
          ...state,
          viewState: {
            screen: 'workout-detail',
            workoutId,
            ...(state.viewState.returnWorkoutSourceScreen
              ? { returnScreen: state.viewState.returnWorkoutSourceScreen }
              : {}),
          },
        })
        render()
        return true
      }
      setState({
        ...state,
        viewState: { screen: 'exercises' },
      })
      render()
      return true
    }
    case 'navigate-back-from-station-detail': {
      const state = getState()
      if (state.viewState.screen !== 'station-detail') {
        return true
      }

      if (
        state.viewState.returnScreen === 'training-plan-exercise-detail' &&
        typeof state.viewState.returnTrainingPlanId === 'string' &&
        typeof state.viewState.returnTrainingPlanExerciseId === 'string'
      ) {
        const trainingPlanId = state.viewState.returnTrainingPlanId.trim()
        const trainingPlanExerciseId =
          state.viewState.returnTrainingPlanExerciseId.trim()
        if (
          trainingPlanId.length === 0 ||
          trainingPlanExerciseId.length === 0
        ) {
          return true
        }

        setState({
          ...state,
          stationDetailScreen: {
            ...state.stationDetailScreen,
            loadProfilePopupOpen: false,
          },
          viewState: {
            screen: 'training-plan-exercise-detail',
            trainingPlanId,
            trainingPlanExerciseId,
            selectedGymId: state.viewState.returnSelectedGymId ?? null,
            selectedVersionNumber:
              state.viewState.returnSelectedVersionNumber ?? null,
          },
        })
        render()
        return true
      }

      setState({
        ...state,
        stationDetailScreen: {
          ...state.stationDetailScreen,
          loadProfilePopupOpen: false,
        },
        viewState: { screen: 'gym-detail', gymId: state.viewState.gymId },
      })
      render()
      return true
    }
    case 'exercises-restore-complete': {
      const state = getState()
      if (state.exercisesScreen.restoreScrollY === null) {
        return true
      }

      setState({
        ...state,
        exercisesScreen: {
          ...state.exercisesScreen,
          restoreScrollY: null,
        },
      })
      render()
      return true
    }
    case 'navigate-about': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'about' },
      })
      render()
      void loadAboutScreenMetadata()
      return true
    }
    case 'navigate-workout': {
      const state = getState()
      if (!canNavigateFromScreen(state)) {
        return true
      }
      const nextState = shouldClearProgressSelection(state)
        ? clearProgressSelection(state)
        : state
      setState({
        ...nextState,
        viewState: { screen: 'start' },
      })
      render()
      return true
    }
    case 'open-workout-detail': {
      const state = getState()
      if (
        state.viewState.screen !== 'history' &&
        state.viewState.screen !== 'progress'
      ) {
        return true
      }

      const customEvent = event as CustomEvent<{
        action: string
        payload?: unknown
      }>
      const payload = customEvent.detail?.payload as
        | { workoutId?: unknown }
        | undefined
      const workoutId =
        typeof payload?.workoutId === 'string' ? payload.workoutId.trim() : ''
      if (workoutId.length === 0) {
        return true
      }

      const openedFromHistory = state.viewState.screen === 'history'
      setState({
        ...state,
        progressScreen: openedFromHistory
          ? state.progressScreen
          : {
              ...state.progressScreen,
              selectedWorkoutId: workoutId,
            },
        historyScreen: openedFromHistory
          ? {
              ...state.historyScreen,
              restoreWorkoutId: workoutId,
            }
          : state.historyScreen,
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
      render()
      void loadWorkoutDetailScreenData(workoutId)
      return true
    }
    case 'history-restore-complete': {
      const state = getState()
      if (state.historyScreen.restoreWorkoutId === null) {
        return true
      }

      setState({
        ...state,
        historyScreen: {
          ...state.historyScreen,
          restoreWorkoutId: null,
        },
      })
      render()
      return true
    }
    default:
      return false
  }
}
