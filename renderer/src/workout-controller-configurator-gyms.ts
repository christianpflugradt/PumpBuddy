import type { AppState } from './workout-types'
import {
  createConfiguratorStation,
  createGym,
  deleteConfiguratorStation,
  deleteGym,
  reconcileConfiguratorStationCompatibilities,
  updateConfiguratorStation,
  updateGym,
} from './workout-api'
import {
  isStringArray,
  requestAndRespond,
  type AppContext,
  type SaveRespond,
  type UiActionHandler,
} from './workout-controller-context'

type GymsScreen = NonNullable<AppState['configuratorGymsScreen']>
type GymSummary = GymsScreen['gyms'][number]
type Station = NonNullable<
  NonNullable<AppState['configuratorGymDetailScreen']>['stations']
>[number]

const emptyGymsScreen: GymsScreen = {
  gyms: [],
  isLoading: false,
  errorMessage: null,
  hasLoaded: false,
}

const withGyms = (
  state: AppState,
  updateGyms: (gyms: GymSummary[]) => GymSummary[],
): GymsScreen => ({
  ...(state.configuratorGymsScreen ?? emptyGymsScreen),
  gyms: updateGyms(state.configuratorGymsScreen?.gyms ?? []),
})

type SaveGymPayload = {
  mode: 'create' | 'edit'
  gymId?: unknown
  request: object
}

const parseSaveGymPayload = (payload: {
  mode?: unknown
  gymId?: unknown
  request?: unknown
}): SaveGymPayload | null => {
  if (
    (payload.mode !== 'create' && payload.mode !== 'edit') ||
    !payload.request ||
    typeof payload.request !== 'object'
  ) {
    return null
  }
  return payload as SaveGymPayload
}

const requestGymSave = (payload: SaveGymPayload) =>
  payload.mode === 'create'
    ? createGym(payload.request as never)
    : updateGym(String(payload.gymId ?? ''), payload.request as never)

const showSavedGym = (
  context: AppContext,
  payload: SaveGymPayload,
  summary: GymSummary,
  respond: SaveRespond,
): void => {
  const isCreate = payload.mode === 'create'
  const state = context.getState()
  context.setState({
    ...state,
    configuratorGymsScreen: withGyms(state, (gyms) =>
      isCreate
        ? [...gyms, summary]
        : gyms.map((gym) => (gym.id === summary.id ? summary : gym)),
    ),
    viewState: isCreate
      ? { screen: 'configurator-gym-detail', gymId: summary.id }
      : { screen: 'configurator-gyms' },
  })
  context.render()
  respond({ ok: true })
  void (isCreate
    ? context.screenData.loadConfiguratorGymDetailScreenData(summary.id)
    : context.screenData.loadConfiguratorGymsScreenData())
}

const saveGymAction: UiActionHandler = (context, rawDetail) => {
  if (context.getState().viewState.screen !== 'configurator-gym-detail') {
    return
  }
  const detail = rawDetail as {
    payload?: { mode?: unknown; gymId?: unknown; request?: unknown }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const payload = detail.payload && parseSaveGymPayload(detail.payload)
  if (!(respond && payload)) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to save Gym right now.',
    request: () => requestGymSave(payload),
    onSuccess: (summary) => showSavedGym(context, payload, summary, respond),
  })
}

const deleteGymAction: UiActionHandler = (context, rawDetail) => {
  if (context.getState().viewState.screen !== 'configurator-gym-detail') {
    return
  }
  const detail = rawDetail as {
    payload?: { gymId?: unknown }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const gymId =
    typeof detail.payload?.gymId === 'string' ? detail.payload.gymId : ''
  if (!(respond && gymId.trim())) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to delete Gym right now.',
    request: () => deleteGym(gymId),
    onSuccess: () => {
      const state = context.getState()
      context.setState({
        ...state,
        configuratorGymsScreen: withGyms(state, (gyms) =>
          gyms.filter((gym) => gym.id !== gymId),
        ),
        viewState: { screen: 'configurator-gyms' },
      })
      context.render()
      respond({ ok: true })
      void context.screenData.loadConfiguratorGymsScreenData()
    },
  })
}

const showGymWithStations = (
  context: AppContext,
  gymId: string,
  updateStations: (stations: Station[] | undefined) => Station[] | undefined,
): void => {
  const state = context.getState()
  const gymDetail = state.configuratorGymDetailScreen
  context.setState({
    ...state,
    configuratorGymDetailScreen: gymDetail
      ? { ...gymDetail, stations: updateStations(gymDetail.stations) }
      : gymDetail,
    viewState: { screen: 'configurator-gym-detail', gymId },
  })
  context.render()
}

const saveStationAction: UiActionHandler = (context, rawDetail) => {
  const detail = rawDetail as {
    payload?: { gymId?: string; stationId?: string | null; request?: object }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const payload = detail.payload
  const gymId = payload?.gymId
  const request = payload?.request
  if (
    !(respond && gymId && request) ||
    context.getState().viewState.screen !== 'configurator-station-detail'
  ) {
    return
  }
  const stationId = payload?.stationId
  requestAndRespond({
    respond,
    failureMessage: 'Unable to save Station right now.',
    request: () =>
      stationId
        ? updateConfiguratorStation(gymId, stationId, request as never)
        : createConfiguratorStation(gymId, request as never),
    onSuccess: (station) => {
      showGymWithStations(context, gymId, (stations) =>
        stationId
          ? stations?.map((entry) =>
              entry.id === station.id ? station : entry,
            )
          : [...(stations ?? []), station],
      )
      respond({ ok: true })
    },
  })
}

const deleteStationAction: UiActionHandler = (context, rawDetail) => {
  const detail = rawDetail as {
    payload?: { gymId?: string; stationId?: string }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const gymId = detail.payload?.gymId
  const stationId = detail.payload?.stationId
  if (
    !(respond && gymId && stationId) ||
    context.getState().viewState.screen !== 'configurator-station-detail'
  ) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to delete Station right now.',
    request: () => deleteConfiguratorStation(gymId, stationId),
    onSuccess: () => {
      showGymWithStations(context, gymId, (stations) =>
        stations?.filter((entry) => entry.id !== stationId),
      )
      respond({ ok: true })
    },
  })
}

const saveStationCompatibilitiesAction: UiActionHandler = (
  context,
  rawDetail,
) => {
  const detail = rawDetail as {
    payload?: {
      gymId?: string
      stationId?: string
      exerciseVariantIds?: unknown
    }
    respond?: SaveRespond
  }
  const respond = detail.respond
  const gymId = detail.payload?.gymId
  const stationId = detail.payload?.stationId
  const exerciseVariantIds = detail.payload?.exerciseVariantIds
  if (
    !(respond && gymId && stationId && isStringArray(exerciseVariantIds)) ||
    context.getState().viewState.screen !== 'configurator-station-detail'
  ) {
    return
  }
  requestAndRespond({
    respond,
    failureMessage: 'Unable to save compatible Exercise Variants right now.',
    request: () =>
      reconcileConfiguratorStationCompatibilities(gymId, stationId, {
        exercise_variant_ids: new Set(exerciseVariantIds),
      }),
    onSuccess: (compatibility) => {
      context.setState({
        ...context.getState(),
        configuratorStationCompatibilityScreen: {
          gymId,
          stationId,
          detail: compatibility,
          isLoading: false,
          errorMessage: null,
        },
      })
      context.render()
      respond({ ok: true })
      void context.screenData.loadConfiguratorStationCompatibilityScreenData(
        gymId,
        stationId,
      )
    },
  })
}

export const configuratorGymActionHandlers: Record<string, UiActionHandler> = {
  'save-configurator-gym': saveGymAction,
  'delete-configurator-gym': deleteGymAction,
  'save-configurator-station': saveStationAction,
  'delete-configurator-station': deleteStationAction,
  'save-configurator-station-compatibilities': saveStationCompatibilitiesAction,
}
