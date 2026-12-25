import type { AppState } from './workout-types'
import { RequestError } from './workout-api'
import type { ScreenDataLoaders } from './workout-controller-screen-data'
import type { createSecsTimerController } from './workout-controller-secs-timer'
import type { createWorkflowOrchestrator } from './workflow-orchestrator'
import type { createStravaShareController } from './strava-share-controller'

const uiFeedbackResetDelayMs = 220

export type AppStore = {
  getState: () => AppState
  setState: (next: AppState) => void
  render: () => void
}

export type OpenConfirmDialog = (
  message: string,
  confirmActionLabel: string,
  onConfirm: () => void | Promise<void>,
  dismissActionLabel?: string,
  title?: string,
) => void

export type AppContext = AppStore & {
  app: HTMLElement
  screenData: ScreenDataLoaders
  secsTimer: ReturnType<typeof createSecsTimerController>
  orchestrator: ReturnType<typeof createWorkflowOrchestrator>
  stravaShare: ReturnType<typeof createStravaShareController>
  openConfirmDialog: OpenConfirmDialog
  closeConfirmDialog: () => void
  pulseUiFeedback: (key: keyof AppState['uiFeedback']) => void
}

export type UiActionDetail = {
  action: string
  payload?: unknown
  respond?: unknown
}

export type UiActionHandler = (
  context: AppContext,
  detail: UiActionDetail,
  action: string,
) => void

export type SaveRespond = (result: {
  ok: boolean
  errorMessage?: string
}) => void

const getRequestErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof RequestError) {
    return error.body?.message ?? error.message
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message
  }
  return fallback
}

export const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string')

export const requestAndRespond = <Result>(options: {
  respond: SaveRespond
  failureMessage: string
  request: () => Promise<Result>
  onSuccess: (result: Result) => void
}): void => {
  const { respond, failureMessage, request, onSuccess } = options
  void (async () => {
    try {
      onSuccess(await request())
    } catch (error) {
      respond({
        ok: false,
        errorMessage: getRequestErrorMessage(error, failureMessage),
      })
    }
  })()
}

export const pulseUiFeedback = (
  store: AppStore,
  key: keyof AppState['uiFeedback'],
): void => {
  const { getState, setState, render } = store
  const nextToken = getState().uiFeedback[key] + 1
  setState({
    ...getState(),
    uiFeedback: { ...getState().uiFeedback, [key]: nextToken },
  })
  render()

  window.setTimeout(() => {
    if (getState().uiFeedback[key] !== nextToken) {
      return
    }

    setState({
      ...getState(),
      uiFeedback: { ...getState().uiFeedback, [key]: 0 },
    })
    render()
  }, uiFeedbackResetDelayMs)
}

export const closeConfirmDialog = (store: AppStore): void => {
  const state = store.getState()
  if (!(state.confirmDialog.message || state.confirmDialog.onConfirm)) {
    return
  }

  store.setState({
    ...state,
    confirmDialog: {
      message: null,
      confirmActionLabel: null,
      onConfirm: null,
    },
  })
}

export const createOpenConfirmDialog =
  (store: AppStore): OpenConfirmDialog =>
  (message, confirmActionLabel, onConfirm, dismissActionLabel, title) => {
    store.setState({
      ...store.getState(),
      confirmDialog: {
        message,
        confirmActionLabel,
        ...(dismissActionLabel === undefined ? {} : { dismissActionLabel }),
        ...(title === undefined ? {} : { title }),
        onConfirm,
      },
    })
    store.render()
  }
