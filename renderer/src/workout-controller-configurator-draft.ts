import type { AppState, ConfiguratorDraftSource } from './workout-types'
import type { AppStore, UiActionDetail } from './workout-controller-context'

const commonExitActions = new Set([
  'navigate-configurator-overview',
  'navigate-configurator-load-profiles',
  'navigate-configurator-gyms',
  'navigate-configurator-exercises',
  'navigate-configurator-training-plans',
  'navigate-workout',
  'navigate-settings',
  'navigate-history',
  'navigate-progress',
  'navigate-exercises',
  'navigate-gyms',
  'navigate-training-plans',
  'navigate-about',
])

const sourcesLeftByCommonExitActions = new Set<ConfiguratorDraftSource>([
  'configurator-load-profile-detail',
  'configurator-exercise-detail',
  'configurator-exercise-variant-detail',
  'configurator-gym-detail',
  'configurator-station-detail',
  'configurator-training-plan-create',
])

const exitActionsBySource: Record<ConfiguratorDraftSource, string[]> = {
  'configurator-load-profile-detail': [
    'navigate-back-from-configurator-load-profile-detail',
  ],
  'configurator-exercise-detail': [
    'navigate-back-from-configurator-exercise-detail',
    'start-configurator-exercise-variant-create',
    'open-configurator-exercise-variant-detail',
  ],
  'configurator-exercise-variant-detail': [
    'navigate-back-from-configurator-exercise-variant-detail',
    'open-configurator-exercise-variant-compatible-station',
  ],
  'configurator-gym-detail': [
    'navigate-back-from-configurator-gym-detail',
    'start-configurator-station-create',
    'open-configurator-station-detail',
  ],
  'configurator-station-detail': [
    'navigate-back-from-configurator-station-detail',
  ],
  'configurator-training-plan-detail': [
    'navigate-back-from-configurator-training-plan-detail',
  ],
  'configurator-training-plan-create': [
    'navigate-back-from-configurator-training-plan-create',
  ],
}

const isActiveConfiguratorDraftSource = (
  state: AppState,
  source: ConfiguratorDraftSource,
): boolean =>
  source === 'configurator-training-plan-create'
    ? state.viewState.screen === 'configurator-training-plans'
    : state.viewState.screen === source

const exitsConfiguratorDraft = (
  source: ConfiguratorDraftSource,
  action: string,
): boolean =>
  (commonExitActions.has(action) &&
    sourcesLeftByCommonExitActions.has(source)) ||
  exitActionsBySource[source].includes(action)

const updateConfiguratorDraft = (store: AppStore, payload: unknown): void => {
  const draft = payload as { source?: unknown; isDirty?: unknown } | undefined
  const state = store.getState()
  if (
    typeof draft?.source !== 'string' ||
    typeof draft.isDirty !== 'boolean' ||
    !isActiveConfiguratorDraftSource(
      state,
      draft.source as ConfiguratorDraftSource,
    )
  ) {
    return
  }
  store.setState({
    ...state,
    configuratorDraft: {
      source: draft.source as ConfiguratorDraftSource,
      isDirty: draft.isDirty,
    },
  })
}

const shouldGuardConfiguratorExit = (
  state: AppState,
  action: string,
): state is AppState & {
  configuratorDraft: { source: ConfiguratorDraftSource }
} => {
  const draft = state.configuratorDraft
  return (
    !state.configuratorExitGuard &&
    draft.isDirty &&
    draft.source !== null &&
    isActiveConfiguratorDraftSource(state, draft.source) &&
    exitsConfiguratorDraft(draft.source, action)
  )
}

/**
 * Holds actions that would leave a dirty configurator draft until the user
 * continues editing or discards the draft, then replays the held action.
 */
export const createConfiguratorExitGuard = (
  store: AppStore,
  replay: (detail: unknown) => void,
): ((detail: UiActionDetail) => boolean) => {
  let pendingExit: { detail: unknown } | null = null

  const continueEditing = (): void => {
    if (store.getState().configuratorExitGuard) {
      pendingExit = null
      store.setState({ ...store.getState(), configuratorExitGuard: null })
      store.render()
    }
  }

  const discardDraft = (): void => {
    const pending = pendingExit
    pendingExit = null
    store.setState({
      ...store.getState(),
      configuratorDraft: { source: null, isDirty: false },
      configuratorExitGuard: null,
    })
    store.render()
    if (pending) {
      replay(pending.detail)
    }
  }

  return (detail) => {
    const { action } = detail
    if (action === 'configurator-draft-state-changed') {
      updateConfiguratorDraft(store, detail.payload)
      return true
    }
    if (action === 'continue-configurator-draft-editing') {
      continueEditing()
      return true
    }
    if (action === 'discard-configurator-draft') {
      discardDraft()
      return true
    }

    const state = store.getState()
    if (shouldGuardConfiguratorExit(state, action)) {
      pendingExit = { detail }
      store.setState({
        ...state,
        configuratorExitGuard: { source: state.configuratorDraft.source },
      })
      store.render()
      return true
    }

    return Boolean(state.configuratorExitGuard)
  }
}
