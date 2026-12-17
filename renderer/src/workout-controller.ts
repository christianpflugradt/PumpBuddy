import type { AppState, SessionUser } from './workout-types'
import {
  createActiveWorkoutApi,
  createFetchJson,
  type ActiveWorkoutApi,
  type FetchJson,
} from './workout-api'
import { createStravaShareController } from './strava-share-controller'
import { createStravaMappingApi, createStravaSettingsApi } from './strava-api'
import { createStravaStartCheck } from './strava-start-check'
import { createWorkflowOrchestrator } from './workflow-orchestrator'
import { pbAppRootTag } from './pb-app-root'
import { pbExerciseScreenTag } from './pb-exercise-screen'
import { createSecsTimerController } from './workout-controller-secs-timer'
import { createScreenDataController } from './workout-controller-screen-data'
import { handleSettingsAction } from './workout-controller-settings'
import {
  closeConfirmDialog,
  createOpenConfirmDialog,
  pulseUiFeedback,
  type AppContext,
  type AppStore,
  type UiActionDetail,
  type UiActionHandler,
} from './workout-controller-context'
import { createInitialAppState } from './workout-controller-initial-state'
import { createConfiguratorExitGuard } from './workout-controller-configurator-draft'
import { handleNavigationAction } from './workout-controller-side-menu'
import { configuratorPlanActionHandlers } from './workout-controller-configurator-plans'
import { configuratorGymActionHandlers } from './workout-controller-configurator-gyms'
import { configuratorExerciseActionHandlers } from './workout-controller-configurator-exercises'
import {
  handleStartScreenInput,
  startScreenActionHandlers,
} from './workout-controller-start-screen'
import {
  handleExerciseInput,
  setEditingActionHandlers,
} from './workout-controller-set-editing'
import { workoutFlowActionHandlers } from './workout-controller-workout-flow'

const minEditableMaxLoadKg = 100
const maxEditableMaxLoadKg = 999

const actionHandlers = new Map<string, UiActionHandler>(
  Object.entries({
    ...configuratorPlanActionHandlers,
    ...configuratorGymActionHandlers,
    ...configuratorExerciseActionHandlers,
    ...startScreenActionHandlers,
    ...setEditingActionHandlers,
    ...workoutFlowActionHandlers,
  }),
)

const setRootState = (app: HTMLElement, state: AppState): void => {
  const root = (
    app.matches(pbAppRootTag) ? app : app.querySelector(pbAppRootTag)
  ) as (HTMLElement & { state?: AppState }) | null
  if (root) {
    root.state = state
  }
}

type AppServices = {
  fetchJson: FetchJson
  activeWorkoutApi: ActiveWorkoutApi
  now: () => string
}

const createAppContext = (
  app: HTMLElement,
  initialState: AppState,
  services: AppServices,
): AppContext => {
  const { fetchJson, activeWorkoutApi, now } = services
  let state = initialState
  const getState = (): AppState => state
  const setState = (next: AppState): void => {
    state = next
  }
  const secsTimer = createSecsTimerController({
    getState,
    onTick: () => {
      app
        .querySelector<HTMLElement & { refreshSecsValue?: () => void }>(
          pbExerciseScreenTag,
        )
        ?.refreshSecsValue?.()
    },
  })
  const render = (): void => {
    setRootState(app, state)
    secsTimer.sync()
  }
  const store: AppStore = { getState, setState, render }
  const openConfirmDialog = createOpenConfirmDialog(store)
  const dialogAndFeedback = {
    openConfirmDialog,
    closeConfirmDialog: () => closeConfirmDialog(store),
    pulseUiFeedback: (key: keyof AppState['uiFeedback']) =>
      pulseUiFeedback(store, key),
  }
  const stravaShare = createStravaShareController({
    ...store,
    fetchJson,
    activeWorkoutApi,
  })
  const orchestrator = createWorkflowOrchestrator({
    ...store,
    ...dialogAndFeedback,
    fetchJson,
    activeWorkoutApi,
    now,
    watchPendingShare: (workoutId) => {
      void stravaShare.watchPendingShare(workoutId)
    },
    checkStravaCoverage: createStravaStartCheck(
      createStravaSettingsApi(),
      createStravaMappingApi(),
    ),
  })
  return {
    ...store,
    ...dialogAndFeedback,
    app,
    screenData: createScreenDataController({ ...store, fetchJson }),
    secsTimer,
    orchestrator,
    stravaShare,
  }
}

const listenToUiActions = (context: AppContext): void => {
  const { app } = context
  const guardConfiguratorExit = createConfiguratorExitGuard(
    context,
    (detail) => {
      app.dispatchEvent(new CustomEvent('pb-ui-action', { detail }))
    },
  )

  app.addEventListener('pb-ui-action', (event: Event) => {
    const detail = (event as CustomEvent<UiActionDetail | undefined>).detail
    const action = detail?.action
    if (!(detail && action) || guardConfiguratorExit(detail)) {
      return
    }

    const handledBySettings = handleSettingsAction(event, action, {
      ...context,
      minEditableMaxLoadKg,
      maxEditableMaxLoadKg,
    })
    if (handledBySettings || handleNavigationAction(context, event, action)) {
      return
    }

    actionHandlers.get(action)?.(context, detail, action)
  })
}

const listenToUiInputs = (context: AppContext): void => {
  context.app.addEventListener('pb-ui-input', (event: Event) => {
    const detail = (
      event as CustomEvent<{ action: string; value?: string } | undefined>
    ).detail
    const action = detail?.action
    if (!action) {
      return
    }

    const value = detail.value ?? ''
    if (context.getState().viewState.screen === 'start') {
      handleStartScreenInput(context, action, value)
      return
    }
    handleExerciseInput(context, action, value)
  })
}

export const createApp = (
  app: HTMLElement,
  fetchJson: FetchJson = createFetchJson(),
  activeWorkoutApi: ActiveWorkoutApi = createActiveWorkoutApi(),
  now: () => string = () => new Date().toISOString(),
  sessionUser: SessionUser | null = null,
): void => {
  const context = createAppContext(app, createInitialAppState(sessionUser), {
    fetchJson,
    activeWorkoutApi,
    now,
  })
  listenToUiActions(context)
  listenToUiInputs(context)
  context.render()
  void context.orchestrator.bootstrapStartScreen()
}
