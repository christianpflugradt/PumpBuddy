import type { AppState } from './workout-types'
import {
  assessTrainingPlanSave,
  createLoadProfile,
  createTrainingPlan,
  deleteLoadProfile,
  updateLoadProfile,
  updateTrainingPlan,
} from './workout-api'
import {
  requestAndRespond,
  type AppContext,
  type SaveRespond,
  type UiActionHandler,
} from './workout-controller-context'

type LoadProfilesScreen = NonNullable<
  AppState['configuratorLoadProfilesScreen']
>
type LoadProfileSummary = LoadProfilesScreen['loadProfiles'][number]

const emptyLoadProfilesScreen: LoadProfilesScreen = {
  loadProfiles: [],
  isLoading: false,
  errorMessage: null,
  hasLoaded: false,
}

const assessTrainingPlanSaveAction: UiActionHandler = (context, rawDetail) => {
  if (
    context.getState().viewState.screen !== 'configurator-training-plan-detail'
  ) {
    return
  }
  const detail = rawDetail as {
    payload?: { trainingPlanId?: unknown; request?: unknown }
    respond?: (result: {
      ok: boolean
      createsNewVersion?: boolean
      errorMessage?: string
    }) => void
  }
  const respond = detail.respond
  if (
    !respond ||
    typeof detail.payload?.trainingPlanId !== 'string' ||
    !detail.payload?.request ||
    typeof detail.payload.request !== 'object'
  ) {
    return
  }
  const { trainingPlanId, request } = detail.payload
  requestAndRespond({
    respond,
    failureMessage: 'Unable to assess training plan changes right now.',
    request: () => assessTrainingPlanSave(trainingPlanId, request as never),
    onSuccess: (impact) => {
      respond({ ok: true, createsNewVersion: impact.creates_new_version })
    },
  })
}

const requestTrainingPlanSave = (context: AppContext, request: object) => {
  const viewState = context.getState().viewState
  const existingId =
    viewState.screen === 'configurator-training-plan-detail'
      ? viewState.trainingPlanId
      : null
  return existingId
    ? updateTrainingPlan(existingId, request as never)
    : createTrainingPlan(request as never)
}

const showSavedTrainingPlan = (
  context: AppContext,
  saved: Awaited<ReturnType<typeof createTrainingPlan>>,
  respond: SaveRespond,
): void => {
  context.setState({
    ...context.getState(),
    viewState: {
      screen: 'configurator-training-plan-detail',
      trainingPlanId: saved.training_plan_id,
    },
  })
  context.render()
  respond({ ok: true })
  void context.screenData.loadTrainingPlanDetailScreenData(
    saved.training_plan_id,
    null,
    saved.version_number,
  )
}

const saveTrainingPlanAction: UiActionHandler = (context, rawDetail) => {
  const screen = context.getState().viewState.screen
  if (
    screen !== 'configurator-training-plans' &&
    screen !== 'configurator-training-plan-detail'
  ) {
    return
  }
  const detail = rawDetail as {
    payload?: { request?: unknown }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const request = detail.payload?.request
  if (!(respond && request) || typeof request !== 'object') {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to create training plan right now.',
    request: () => requestTrainingPlanSave(context, request),
    onSuccess: (saved) => showSavedTrainingPlan(context, saved, respond),
  })
}

const showLoadProfiles = (
  context: AppContext,
  updateLoadProfiles: (
    loadProfiles: LoadProfileSummary[],
  ) => LoadProfileSummary[],
): void => {
  const state = context.getState()
  const screen = state.configuratorLoadProfilesScreen ?? emptyLoadProfilesScreen
  context.setState({
    ...state,
    configuratorLoadProfilesScreen: {
      ...screen,
      loadProfiles: updateLoadProfiles(
        state.configuratorLoadProfilesScreen?.loadProfiles ?? [],
      ),
    },
    viewState: { screen: 'configurator-load-profiles' },
  })
  context.render()
}

type SaveLoadProfilePayload = {
  mode: 'create' | 'edit'
  loadProfileId?: unknown
  request: object
}

const parseSaveLoadProfilePayload = (payload: {
  mode?: unknown
  loadProfileId?: unknown
  request?: unknown
}): SaveLoadProfilePayload | null => {
  if (
    (payload.mode !== 'create' && payload.mode !== 'edit') ||
    !payload.request ||
    typeof payload.request !== 'object'
  ) {
    return null
  }
  return payload as SaveLoadProfilePayload
}

const requestLoadProfileSave = (payload: SaveLoadProfilePayload) =>
  payload.mode === 'create'
    ? createLoadProfile(payload.request as never)
    : updateLoadProfile(
        String(payload.loadProfileId ?? ''),
        payload.request as never,
      )

const showSavedLoadProfile = (
  context: AppContext,
  payload: SaveLoadProfilePayload,
  summary: LoadProfileSummary,
  respond: SaveRespond,
): void => {
  showLoadProfiles(context, (loadProfiles) =>
    payload.mode === 'create'
      ? [...loadProfiles, summary]
      : loadProfiles.map((entry) =>
          entry.id === summary.id ? summary : entry,
        ),
  )
  respond({ ok: true })
  void context.screenData.loadConfiguratorLoadProfilesScreenData()
}

const saveLoadProfileAction: UiActionHandler = (context, rawDetail) => {
  if (
    context.getState().viewState.screen !== 'configurator-load-profile-detail'
  ) {
    return
  }
  const detail = rawDetail as {
    payload?: { mode?: unknown; loadProfileId?: unknown; request?: unknown }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const payload = detail.payload && parseSaveLoadProfilePayload(detail.payload)
  if (!(respond && payload)) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to save load profile right now.',
    request: () => requestLoadProfileSave(payload),
    onSuccess: (summary) =>
      showSavedLoadProfile(context, payload, summary, respond),
  })
}

const deleteLoadProfileAction: UiActionHandler = (context, rawDetail) => {
  if (
    context.getState().viewState.screen !== 'configurator-load-profile-detail'
  ) {
    return
  }
  const detail = rawDetail as {
    payload?: { loadProfileId?: unknown }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const loadProfileId =
    typeof detail.payload?.loadProfileId === 'string'
      ? detail.payload.loadProfileId
      : ''
  if (!respond || loadProfileId.trim().length === 0) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to delete load profile right now.',
    request: () => deleteLoadProfile(loadProfileId),
    onSuccess: () => {
      showLoadProfiles(context, (loadProfiles) =>
        loadProfiles.filter((entry) => entry.id !== loadProfileId),
      )
      respond({ ok: true })
      void context.screenData.loadConfiguratorLoadProfilesScreenData()
    },
  })
}

export const configuratorPlanActionHandlers: Record<string, UiActionHandler> = {
  'assess-configurator-training-plan-save': assessTrainingPlanSaveAction,
  'save-configurator-training-plan': saveTrainingPlanAction,
  'save-configurator-load-profile': saveLoadProfileAction,
  'delete-configurator-load-profile': deleteLoadProfileAction,
}
