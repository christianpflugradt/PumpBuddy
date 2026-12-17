import type { AppState } from './workout-types'
import {
  createConfiguratorExerciseVariant,
  createExercise,
  deleteConfiguratorExerciseVariant,
  deleteExercise,
  reconcileConfiguratorExerciseVariantCompatibilities,
  updateConfiguratorExerciseVariant,
  updateExercise,
} from './workout-api'
import {
  isStringArray,
  requestAndRespond,
  type AppContext,
  type SaveRespond,
  type UiActionHandler,
} from './workout-controller-context'

type ExercisesScreen = NonNullable<AppState['configuratorExercisesScreen']>
type ExerciseSummary = ExercisesScreen['exercises'][number]
type Variant = NonNullable<
  AppState['configuratorExerciseDetailScreen']
>['variants'][number]

const emptyExercisesScreen: ExercisesScreen = {
  exercises: [],
  isLoading: false,
  errorMessage: null,
  hasLoaded: false,
}

const withExercises = (
  state: AppState,
  updateExercises: (exercises: ExerciseSummary[]) => ExerciseSummary[],
): ExercisesScreen => ({
  ...(state.configuratorExercisesScreen ?? emptyExercisesScreen),
  exercises: updateExercises(
    state.configuratorExercisesScreen?.exercises ?? [],
  ),
})

type SaveExercisePayload = {
  mode: 'create' | 'edit'
  exerciseId?: unknown
  request: object
}

const parseSaveExercisePayload = (payload: {
  mode?: unknown
  exerciseId?: unknown
  request?: unknown
}): SaveExercisePayload | null => {
  if (
    (payload.mode !== 'create' && payload.mode !== 'edit') ||
    !payload.request ||
    typeof payload.request !== 'object'
  ) {
    return null
  }
  return payload as SaveExercisePayload
}

const requestExerciseSave = (payload: SaveExercisePayload) =>
  payload.mode === 'create'
    ? createExercise(payload.request as never)
    : updateExercise(String(payload.exerciseId ?? ''), payload.request as never)

const showSavedExercise = (
  context: AppContext,
  payload: SaveExercisePayload,
  summary: ExerciseSummary,
  respond: SaveRespond,
): void => {
  const isCreate = payload.mode === 'create'
  const state = context.getState()
  context.setState({
    ...state,
    configuratorExercisesScreen: withExercises(state, (exercises) =>
      isCreate
        ? [...exercises, summary]
        : exercises.map((exercise) =>
            exercise.id === summary.id ? summary : exercise,
          ),
    ),
    viewState: isCreate
      ? { screen: 'configurator-exercise-detail', exerciseId: summary.id }
      : { screen: 'configurator-exercises' },
  })
  context.render()
  respond({ ok: true })
  void (isCreate
    ? context.screenData.loadConfiguratorExerciseDetailScreenData(summary.id)
    : context.screenData.loadConfiguratorExercisesScreenData())
}

const saveExerciseAction: UiActionHandler = (context, rawDetail) => {
  if (context.getState().viewState.screen !== 'configurator-exercise-detail') {
    return
  }
  const detail = rawDetail as {
    payload?: { mode?: unknown; exerciseId?: unknown; request?: unknown }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const payload = detail.payload && parseSaveExercisePayload(detail.payload)
  if (!(respond && payload)) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to save Exercise right now.',
    request: () => requestExerciseSave(payload),
    onSuccess: (summary) =>
      showSavedExercise(context, payload, summary, respond),
  })
}

const deleteExerciseAction: UiActionHandler = (context, rawDetail) => {
  if (context.getState().viewState.screen !== 'configurator-exercise-detail') {
    return
  }
  const detail = rawDetail as {
    payload?: { exerciseId?: unknown }
    respond?: SaveRespond
  }
  const exerciseId =
    typeof detail.payload?.exerciseId === 'string'
      ? detail.payload.exerciseId.trim()
      : ''
  const respond = detail.respond
  if (!(respond && exerciseId)) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to delete Exercise right now.',
    request: () => deleteExercise(exerciseId),
    onSuccess: () => {
      const state = context.getState()
      context.setState({
        ...state,
        configuratorExercisesScreen: withExercises(state, (exercises) =>
          exercises.filter((exercise) => exercise.id !== exerciseId),
        ),
        viewState: { screen: 'configurator-exercises' },
      })
      context.render()
      respond({ ok: true })
      void context.screenData.loadConfiguratorExercisesScreenData()
    },
  })
}

type VariantChange = {
  exerciseId: string
  adjustVariantCount: ((variantCount: number) => number) | null
  updateVariants: (variants: Variant[]) => Variant[]
}

const showExerciseWithVariants = (
  context: AppContext,
  change: VariantChange,
): void => {
  const { exerciseId, adjustVariantCount, updateVariants } = change
  const state = context.getState()
  const exercisesScreen = state.configuratorExercisesScreen
  const exerciseDetail = state.configuratorExerciseDetailScreen
  context.setState({
    ...state,
    configuratorExercisesScreen: exercisesScreen
      ? {
          ...exercisesScreen,
          exercises: exercisesScreen.exercises.map((exercise) =>
            exercise.id === exerciseId && adjustVariantCount
              ? {
                  ...exercise,
                  variant_count: adjustVariantCount(exercise.variant_count),
                }
              : exercise,
          ),
        }
      : exercisesScreen,
    configuratorExerciseDetailScreen: exerciseDetail
      ? { ...exerciseDetail, variants: updateVariants(exerciseDetail.variants) }
      : exerciseDetail,
    viewState: { screen: 'configurator-exercise-detail', exerciseId },
  })
  context.render()
}

const saveVariantAction: UiActionHandler = (context, rawDetail) => {
  if (
    context.getState().viewState.screen !==
    'configurator-exercise-variant-detail'
  ) {
    return
  }
  const detail = rawDetail as {
    payload?: {
      exerciseId?: string
      variantId?: string | null
      request?: object
    }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const exerciseId = detail.payload?.exerciseId
  const request = detail.payload?.request
  if (!(respond && exerciseId && request)) {
    return
  }
  const variantId = detail.payload?.variantId
  requestAndRespond({
    respond,
    failureMessage: 'Unable to save Variant right now.',
    request: () =>
      variantId
        ? updateConfiguratorExerciseVariant(
            exerciseId,
            variantId,
            request as never,
          )
        : createConfiguratorExerciseVariant(exerciseId, request as never),
    onSuccess: (variant) => {
      showExerciseWithVariants(context, {
        exerciseId,
        adjustVariantCount: variantId ? null : (count) => count + 1,
        updateVariants: (variants) =>
          variantId
            ? variants.map((entry) =>
                entry.id === variant.id ? variant : entry,
              )
            : [...variants, variant],
      })
      respond({ ok: true })
      void context.screenData.loadConfiguratorExerciseDetailScreenData(
        exerciseId,
      )
    },
  })
}

const deleteVariantAction: UiActionHandler = (context, rawDetail) => {
  if (
    context.getState().viewState.screen !==
    'configurator-exercise-variant-detail'
  ) {
    return
  }
  const detail = rawDetail as {
    payload?: { exerciseId?: string; variantId?: string }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const exerciseId = detail.payload?.exerciseId
  const variantId = detail.payload?.variantId
  if (!(respond && exerciseId && variantId)) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to delete Variant right now.',
    request: () => deleteConfiguratorExerciseVariant(exerciseId, variantId),
    onSuccess: () => {
      showExerciseWithVariants(context, {
        exerciseId,
        adjustVariantCount: (count) => Math.max(0, count - 1),
        updateVariants: (variants) =>
          variants.filter((entry) => entry.id !== variantId),
      })
      respond({ ok: true })
      void context.screenData.loadConfiguratorExerciseDetailScreenData(
        exerciseId,
      )
    },
  })
}

const saveVariantCompatibilitiesAction: UiActionHandler = (
  context,
  rawDetail,
) => {
  const detail = rawDetail as {
    payload?: { exerciseId?: string; variantId?: string; stationIds?: unknown }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const exerciseId = detail.payload?.exerciseId?.trim()
  const variantId = detail.payload?.variantId?.trim()
  const stationIds = detail.payload?.stationIds
  if (
    !(respond && exerciseId && variantId && isStringArray(stationIds)) ||
    context.getState().viewState.screen !==
      'configurator-exercise-variant-detail'
  ) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to save compatible Stations right now.',
    request: () =>
      reconcileConfiguratorExerciseVariantCompatibilities(
        exerciseId,
        variantId,
        {
          station_ids: new Set(stationIds),
        },
      ),
    onSuccess: (compatibility) => {
      context.setState({
        ...context.getState(),
        configuratorExerciseVariantCompatibilityScreen: {
          exerciseId,
          variantId,
          detail: compatibility,
          isLoading: false,
          errorMessage: null,
        },
      })
      context.render()
      respond({ ok: true })
      void context.screenData.loadConfiguratorExerciseVariantCompatibilityScreenData(
        exerciseId,
        variantId,
      )
    },
  })
}

export const configuratorExerciseActionHandlers: Record<
  string,
  UiActionHandler
> = {
  'save-configurator-exercise': saveExerciseAction,
  'delete-configurator-exercise': deleteExerciseAction,
  'save-configurator-exercise-variant': saveVariantAction,
  'delete-configurator-exercise-variant': deleteVariantAction,
  'save-configurator-exercise-variant-compatibilities':
    saveVariantCompatibilitiesAction,
}
