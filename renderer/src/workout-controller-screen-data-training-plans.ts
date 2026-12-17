import {
  loadTrainingPlanDetail,
  loadTrainingPlanSummaries,
} from './workout-api'
import {
  commitScreenState,
  createRequestTokens,
  type RequestTokens,
  runScreenLoad,
  type ScreenDataContext,
} from './workout-controller-screen-data-loading'
import type { AppState } from './workout-types'

type TrainingPlanSelection = {
  trainingPlanId: string
  selectedGymId: string | null
  selectedVersionNumber: number | null
}

const normalizeOptionalId = (id?: string | null): string | null => {
  const normalizedId = id?.trim() ?? ''
  return normalizedId.length > 0 ? normalizedId : null
}

const normalizeVersionNumber = (
  versionNumber?: number | null,
): number | null =>
  Number.isInteger(versionNumber) && (versionNumber ?? 0) > 0
    ? (versionNumber ?? null)
    : null

const isSelectionShown = (
  state: AppState,
  selection: TrainingPlanSelection,
): boolean => {
  const shown = state.trainingPlanDetailScreen
  return (
    shown.trainingPlanId === selection.trainingPlanId &&
    shown.selectedGymId === selection.selectedGymId &&
    shown.selectedVersionNumber === selection.selectedVersionNumber
  )
}

const loadTrainingPlansScreen = (context: ScreenDataContext): Promise<void> => {
  const state = context.getState()
  if (state.trainingPlansScreen.isLoading) {
    return Promise.resolve()
  }

  commitScreenState(context, {
    ...state,
    trainingPlansScreen: {
      ...state.trainingPlansScreen,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    load: () => loadTrainingPlanSummaries(context.fetchJson),
    applySuccess: (trainingPlans) => {
      const nextState = context.getState()
      return {
        ...nextState,
        trainingPlansScreen: {
          ...nextState.trainingPlansScreen,
          trainingPlans,
          isLoading: false,
          errorMessage: null,
          hasLoaded: true,
        },
      }
    },
    applyFailure: () => {
      const nextState = context.getState()
      return {
        ...nextState,
        trainingPlansScreen: {
          ...nextState.trainingPlansScreen,
          isLoading: false,
          errorMessage: 'Unable to load training plans right now.',
          hasLoaded: false,
        },
      }
    },
  })
}

const showTrainingPlanDetail = (
  context: ScreenDataContext,
  selection: TrainingPlanSelection,
  result: Pick<
    AppState['trainingPlanDetailScreen'],
    'detail' | 'isLoading' | 'errorMessage'
  >,
): AppState | null => {
  const nextState = context.getState()
  if (!isSelectionShown(nextState, selection)) {
    return null
  }
  return {
    ...nextState,
    trainingPlanDetailScreen: { ...selection, ...result },
  }
}

const loadTrainingPlanDetailScreen = (
  context: ScreenDataContext,
  tokens: RequestTokens,
  request: {
    trainingPlanId: string
    selectedGymId: string | null | undefined
    selectedVersionNumber: number | null | undefined
  },
): Promise<void> => {
  const trainingPlanId = request.trainingPlanId.trim()
  if (!trainingPlanId) {
    return Promise.resolve()
  }

  const selection: TrainingPlanSelection = {
    trainingPlanId,
    selectedGymId: normalizeOptionalId(request.selectedGymId),
    selectedVersionNumber: normalizeVersionNumber(
      request.selectedVersionNumber,
    ),
  }
  const isStale = tokens.issue()
  const state = context.getState()
  commitScreenState(context, {
    ...state,
    trainingPlansScreen: {
      ...state.trainingPlansScreen,
      selectedTrainingPlanId: trainingPlanId,
      selectedGymId: selection.selectedGymId,
    },
    trainingPlanDetailScreen: {
      ...selection,
      detail: null,
      isLoading: true,
      errorMessage: null,
    },
  })

  return runScreenLoad(context, {
    isStale,
    load: () =>
      loadTrainingPlanDetail(
        context.fetchJson,
        trainingPlanId,
        selection.selectedGymId,
        selection.selectedVersionNumber,
      ),
    applySuccess: (detail) =>
      showTrainingPlanDetail(context, selection, {
        detail,
        isLoading: false,
        errorMessage: null,
      }),
    applyFailure: () =>
      showTrainingPlanDetail(context, selection, {
        detail: null,
        isLoading: false,
        errorMessage: 'Unable to load training plan detail right now.',
      }),
  })
}

export const createTrainingPlanScreenLoaders = (context: ScreenDataContext) => {
  const trainingPlanDetailTokens = createRequestTokens()

  return {
    loadTrainingPlansScreenData: () => loadTrainingPlansScreen(context),
    loadTrainingPlanDetailScreenData: (
      trainingPlanId: string,
      selectedGymId?: string | null,
      selectedVersionNumber?: number | null,
    ) =>
      loadTrainingPlanDetailScreen(context, trainingPlanDetailTokens, {
        trainingPlanId,
        selectedGymId,
        selectedVersionNumber,
      }),
  }
}
