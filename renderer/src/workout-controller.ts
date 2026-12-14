import type {
  AppState,
  ConfiguratorDraftSource,
  SessionUser,
} from './workout-types'
import {
  createLoadProfile,
  createConfiguratorStation,
  createExercise,
  createConfiguratorExerciseVariant,
  assessTrainingPlanSave,
  createTrainingPlan,
  createGym,
  createActiveWorkoutApi,
  createFetchJson,
  deleteLoadProfile,
  deleteGym,
  deleteConfiguratorStation,
  deleteExercise,
  deleteConfiguratorExerciseVariant,
  type ActiveWorkoutApi,
  type FetchJson,
  RequestError,
  updateLoadProfile,
  updateGym,
  updateConfiguratorStation,
  reconcileConfiguratorStationCompatibilities,
  reconcileConfiguratorExerciseVariantCompatibilities,
  updateExercise,
  updateConfiguratorExerciseVariant,
  updateTrainingPlan,
} from './workout-api'
import { createStravaShareController } from './strava-share-controller'
import { createStravaMappingApi, createStravaSettingsApi } from './strava-api'
import { createStravaStartCheck } from './strava-start-check'
import { shareOnStravaAction } from './strava-share-status'
import {
  canReopenFallbackOptionSelection,
  canPostponeExercise,
  canReopenPreviousExercise,
  createInitialStartScreenState,
  formatLoadInputValue,
  hasPendingUnilateralRightSide,
  setExerciseReadOnly,
  stepWithinProfileLoadsForInputMode,
  shouldConfirmForwardNavigation,
  withFallbackOptionSelectionReopened,
} from './workout-state'
import { createWorkflowOrchestrator } from './workflow-orchestrator'
import { pbAppRootTag } from './pb-app-root'
import { peekStravaOutcome } from './strava-outcome'
import { pbExerciseScreenTag } from './pb-exercise-screen'
import {
  createSecsTimerController,
  parseSecsInputValue,
} from './workout-controller-secs-timer'
import { createScreenDataController } from './workout-controller-screen-data'
import { handleSettingsAction } from './workout-controller-settings'
import { handleScreenNavigationAction } from './workout-controller-navigation'
import {
  resolveSideMenuMiddleScreen,
  type SideMenuMiddleScreen,
} from './side-menu-preferences'
import {
  mergeSessionUser,
  parseSessionUserResponse,
  serializeAuthIncrementSideMenuMiddleClickRequest,
} from './openapi-contract'

const uiFeedbackResetDelayMs = 220
const forwardNavigationConfirmationMessage =
  'Move to the next exercise? This draft set will not be saved.'
const finishWorkoutConfirmationMessage =
  'Finish this workout? This draft set will not be saved.'
const minEditableReps = 1
const maxEditableReps = 99
const minEditableMaxLoadKg = 100
const maxEditableMaxLoadKg = 999

const clampEditableReps = (value: number): number =>
  Math.max(minEditableReps, Math.min(maxEditableReps, Math.floor(value)))

const dispatchLogout = (): void => {
  if (
    typeof window === 'undefined' ||
    typeof window.dispatchEvent !== 'function'
  ) {
    return
  }

  window.dispatchEvent(new CustomEvent('pb-logout'))
}

const sideMenuScreenByAction: Record<
  SideMenuMiddleScreen,
  AppState['viewState']['screen']
> = {
  progress: 'progress',
  history: 'history',
  exercises: 'exercises',
  'training-plans': 'training-plans',
  gyms: 'gyms',
}

const isSideMenuEvent = (event: Event): boolean => {
  const path =
    typeof event.composedPath === 'function' ? event.composedPath() : []
  return path.some(
    (target) => target instanceof Element && target.matches('pb-side-menu'),
  )
}

const setRootState = (app: HTMLElement, state: AppState): void => {
  const root = (
    app.matches(pbAppRootTag) ? app : app.querySelector(pbAppRootTag)
  ) as (HTMLElement & { state?: AppState }) | null
  if (root) {
    root.state = state
  }
}

export const createApp = (
  app: HTMLElement,
  fetchJson: FetchJson = createFetchJson(),
  activeWorkoutApi: ActiveWorkoutApi = createActiveWorkoutApi(),
  now: () => string = () => new Date().toISOString(),
  sessionUser: SessionUser | null = null,
): void => {
  let state: AppState = {
    sessionUser,
    configuratorLoadProfilesScreen: {
      loadProfiles: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
    },
    configuratorLoadProfileDetailScreen: {
      loadProfileId: null,
      detail: null,
      isLoading: false,
      errorMessage: null,
    },
    configuratorGymsScreen: {
      gyms: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
    },
    configuratorExercisesScreen: {
      exercises: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
    },
    configuratorTrainingPlansScreen: {
      trainingPlans: [],
      exercises: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
    },
    configuratorGymDetailScreen: {
      gymId: null,
      detail: null,
      stations: [],
      isLoading: false,
      errorMessage: null,
    },
    configuratorStationCompatibilityScreen: {
      gymId: null,
      stationId: null,
      detail: null,
      isLoading: false,
      errorMessage: null,
    },
    aboutScreen: {
      metadata: null,
      errorMessage: null,
    },
    historyScreen: {
      workouts: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
      restoreWorkoutId: null,
    },
    progressScreen: {
      workouts: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
      selectedWorkoutId: null,
    },
    exercisesScreen: {
      groups: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
      restoreScrollY: null,
    },
    gymsScreen: {
      gyms: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
    },
    trainingPlansScreen: {
      trainingPlans: [],
      isLoading: false,
      errorMessage: null,
      hasLoaded: false,
      selectedTrainingPlanId: null,
      selectedGymId: null,
    },
    trainingPlanDetailScreen: {
      trainingPlanId: null,
      selectedGymId: null,
      selectedVersionNumber: null,
      detail: null,
      isLoading: false,
      errorMessage: null,
    },
    gymDetailScreen: {
      gymId: null,
      detail: null,
      activeSheet: 'stations',
      isLoading: false,
      errorMessage: null,
      stationChooser: null,
    },
    stationDetailScreen: {
      gymId: null,
      stationId: null,
      detail: null,
      isLoading: false,
      errorMessage: null,
      loadProfilePopupOpen: false,
    },
    workoutDetailScreen: {
      workoutId: null,
      detail: null,
      isLoading: false,
      errorMessage: null,
    },
    startScreen: createInitialStartScreenState(),
    workoutPlan: null,
    viewState:
      peekStravaOutcome() === null
        ? { screen: 'start' }
        : { screen: 'settings' },
    completion: {
      startedAt: null,
      completedAt: null,
      averageDurationMinutes: null,
    },
    confirmDialog: {
      message: null,
      confirmActionLabel: null,
      onConfirm: null,
    },
    configuratorDraft: {
      source: null,
      isDirty: false,
    },
    configuratorExitGuard: null,
    activeWorkout: {
      id: null,
      startedAt: null,
      persistedExerciseCount: 0,
      lastSetCompletedAt: null,
    },
    workoutSave: {
      isSaving: false,
      errorMessage: null,
    },
    uiFeedback: {
      completedSetPulseToken: 0,
      loadTickToken: 0,
      repsTickToken: 0,
    },
  }

  const getState = (): AppState => state
  const setState = (next: AppState): void => {
    state = next
  }

  let secsTimerController: ReturnType<typeof createSecsTimerController> | null =
    null

  const render = (): void => {
    setRootState(app, state)
    secsTimerController?.sync()
  }

  const persistSideMenuMiddleClickCount = (
    screen: SideMenuMiddleScreen,
  ): void => {
    if (!state.sessionUser) {
      return
    }

    void (async () => {
      try {
        const response = await fetch('/auth/session/side-menu-middle-clicks', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify(
            serializeAuthIncrementSideMenuMiddleClickRequest(screen),
          ),
        })

        if (!response.ok) {
          return
        }

        const nextSessionUser = parseSessionUserResponse(await response.json())
        const currentSessionUser = state.sessionUser
        if (!currentSessionUser) {
          return
        }

        state = {
          ...state,
          sessionUser: mergeSessionUser(currentSessionUser, nextSessionUser),
        }
        render()
      } catch (error) {
        console.warn('Unable to persist side-menu preference.', error)
      }
    })()
  }

  secsTimerController = createSecsTimerController({
    getState,
    onTick: () => {
      app
        .querySelector<HTMLElement & { refreshSecsValue?: () => void }>(
          pbExerciseScreenTag,
        )
        ?.refreshSecsValue?.()
    },
  })

  let pendingConfiguratorExit: { detail: unknown } | null = null

  const isActiveConfiguratorDraftSource = (
    source: ConfiguratorDraftSource,
  ): boolean =>
    source === 'configurator-training-plan-create'
      ? state.viewState.screen === 'configurator-training-plans'
      : state.viewState.screen === source

  const exitsConfiguratorDraft = (
    source: ConfiguratorDraftSource,
    action: string,
  ): boolean => {
    const commonExitActions = [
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
    ]
    if (
      commonExitActions.includes(action) &&
      [
        'configurator-load-profile-detail',
        'configurator-exercise-detail',
        'configurator-exercise-variant-detail',
        'configurator-gym-detail',
        'configurator-station-detail',
        'configurator-training-plan-create',
      ].includes(source)
    ) {
      return true
    }

    return (
      (source === 'configurator-load-profile-detail' &&
        action === 'navigate-back-from-configurator-load-profile-detail') ||
      (source === 'configurator-exercise-detail' &&
        [
          'navigate-back-from-configurator-exercise-detail',
          'start-configurator-exercise-variant-create',
          'open-configurator-exercise-variant-detail',
        ].includes(action)) ||
      (source === 'configurator-exercise-variant-detail' &&
        [
          'navigate-back-from-configurator-exercise-variant-detail',
          'open-configurator-exercise-variant-compatible-station',
        ].includes(action)) ||
      (source === 'configurator-gym-detail' &&
        [
          'navigate-back-from-configurator-gym-detail',
          'start-configurator-station-create',
          'open-configurator-station-detail',
        ].includes(action)) ||
      (source === 'configurator-station-detail' &&
        action === 'navigate-back-from-configurator-station-detail') ||
      (source === 'configurator-training-plan-detail' &&
        action === 'navigate-back-from-configurator-training-plan-detail') ||
      (source === 'configurator-training-plan-create' &&
        action === 'navigate-back-from-configurator-training-plan-create')
    )
  }

  const screenDataController = createScreenDataController({
    getState,
    setState,
    render,
    fetchJson,
  })
  const loadConfiguratorLoadProfilesScreenData =
    screenDataController.loadConfiguratorLoadProfilesScreenData
  const loadConfiguratorOverviewScreenData =
    screenDataController.loadConfiguratorOverviewScreenData
  const loadConfiguratorGymsScreenData =
    screenDataController.loadConfiguratorGymsScreenData
  const loadConfiguratorExercisesScreenData =
    screenDataController.loadConfiguratorExercisesScreenData
  const loadConfiguratorTrainingPlansScreenData =
    screenDataController.loadConfiguratorTrainingPlansScreenData
  const loadConfiguratorExerciseDetailScreenData =
    screenDataController.loadConfiguratorExerciseDetailScreenData
  const loadConfiguratorGymDetailScreenData =
    screenDataController.loadConfiguratorGymDetailScreenData
  const loadConfiguratorStationCompatibilityScreenData =
    screenDataController.loadConfiguratorStationCompatibilityScreenData
  const loadConfiguratorExerciseVariantCompatibilityScreenData =
    screenDataController.loadConfiguratorExerciseVariantCompatibilityScreenData
  const loadConfiguratorLoadProfileDetailScreenData =
    screenDataController.loadConfiguratorLoadProfileDetailScreenData
  const loadWorkoutDetailScreenData =
    screenDataController.loadWorkoutDetailScreenData

  const getRequestErrorMessage = (error: unknown, fallback: string): string => {
    if (error instanceof RequestError) {
      return error.body?.message ?? error.message
    }
    if (error instanceof Error && error.message.trim().length > 0) {
      return error.message
    }
    return fallback
  }

  const stopSecsTimerOnCurrentExercise = (): void => {
    secsTimerController?.stopOnCurrentExercise()
  }

  const hasRunningSecsTimerOnCurrentExercise = (): boolean =>
    secsTimerController?.hasRunningOnCurrentExercise() ?? false

  const hasZeroSecsOnCurrentExercise = (): boolean =>
    secsTimerController?.hasZeroOnCurrentExercise() ?? false

  const pulseUiFeedback = (key: keyof AppState['uiFeedback']): void => {
    const nextToken = state.uiFeedback[key] + 1
    state = {
      ...state,
      uiFeedback: {
        ...state.uiFeedback,
        [key]: nextToken,
      },
    }
    render()

    window.setTimeout(() => {
      if (state.uiFeedback[key] !== nextToken) {
        return
      }

      state = {
        ...state,
        uiFeedback: {
          ...state.uiFeedback,
          [key]: 0,
        },
      }
      render()
    }, uiFeedbackResetDelayMs)
  }

  const closeConfirmDialog = (): void => {
    if (!(state.confirmDialog.message || state.confirmDialog.onConfirm)) {
      return
    }

    state = {
      ...state,
      confirmDialog: {
        message: null,
        confirmActionLabel: null,
        onConfirm: null,
      },
    }
  }

  const openConfirmDialog = (
    message: string,
    confirmActionLabel: string,
    onConfirm: () => void | Promise<void>,
    dismissActionLabel?: string,
  ): void => {
    state = {
      ...state,
      confirmDialog: {
        message,
        confirmActionLabel,
        ...(dismissActionLabel === undefined ? {} : { dismissActionLabel }),
        onConfirm,
      },
    }
    render()
  }

  const stravaShare = createStravaShareController({
    getState,
    setState,
    render,
    fetchJson,
    activeWorkoutApi,
  })

  const orchestrator = createWorkflowOrchestrator({
    getState,
    setState,
    render,
    fetchJson,
    activeWorkoutApi,
    now,
    openConfirmDialog,
    closeConfirmDialog,
    pulseUiFeedback,
    watchPendingShare: (workoutId) => {
      void stravaShare.watchPendingShare(workoutId)
    },
    checkStravaCoverage: createStravaStartCheck(
      createStravaSettingsApi(),
      createStravaMappingApi(),
    ),
  })

  const loadAboutScreenMetadata = screenDataController.loadAboutScreenMetadata
  const loadHistoryScreenData = screenDataController.loadHistoryScreenData
  const loadProgressScreenData = screenDataController.loadProgressScreenData
  const loadExercisesScreenData = screenDataController.loadExercisesScreenData
  const loadGymsScreenData = screenDataController.loadGymsScreenData
  const loadGymDetailScreenData = screenDataController.loadGymDetailScreenData
  const loadStationDetailScreenData =
    screenDataController.loadStationDetailScreenData
  const loadTrainingPlansScreenData =
    screenDataController.loadTrainingPlansScreenData
  const loadTrainingPlanDetailScreenData =
    screenDataController.loadTrainingPlanDetailScreenData

  const navigateToNextExercise = (): void => {
    if (
      state.viewState.screen !== 'exercise' ||
      !state.workoutPlan ||
      state.workoutSave.isSaving
    ) {
      return
    }

    const current = state.workoutPlan.exercises[state.viewState.exerciseIndex]
    if (current?.repetitionKind === 'SECS') {
      current.isSecsTimerRunning = false
    }

    const nextExerciseIndex = state.viewState.exerciseIndex + 1
    state = {
      ...state,
      workoutPlan: setExerciseReadOnly(
        state.workoutPlan,
        state.viewState.exerciseIndex,
        true,
      ),
      viewState: {
        screen: 'exercise',
        exerciseIndex: Math.min(
          nextExerciseIndex,
          state.workoutPlan.exercises.length - 1,
        ),
      },
    }
    render()
  }

  const requestNextExerciseNavigation = (): void => {
    if (
      state.viewState.screen !== 'exercise' ||
      !state.workoutPlan ||
      state.workoutSave.isSaving
    ) {
      return
    }

    if (hasRunningSecsTimerOnCurrentExercise()) {
      return
    }

    const exerciseStep =
      state.workoutPlan.exercises[state.viewState.exerciseIndex]
    if (!exerciseStep) {
      return
    }

    if (hasPendingUnilateralRightSide(exerciseStep)) {
      return
    }

    if (shouldConfirmForwardNavigation(exerciseStep)) {
      openConfirmDialog(
        forwardNavigationConfirmationMessage,
        'Skip Exercise',
        async () => {
          const persisted = await orchestrator.persistSkipTransition('next')
          if (persisted) {
            navigateToNextExercise()
          }
        },
      )
      return
    }

    closeConfirmDialog()
    void orchestrator.persistNextExerciseTransition()
  }

  const requestFinishWorkout = (): void => {
    if (
      state.viewState.screen !== 'exercise' ||
      !state.workoutPlan ||
      state.workoutSave.isSaving
    ) {
      return
    }

    if (hasRunningSecsTimerOnCurrentExercise()) {
      return
    }

    const currentExercisePosition = state.viewState.exerciseIndex + 1
    if (currentExercisePosition !== state.workoutPlan.exercises.length) {
      return
    }

    const exerciseStep =
      state.workoutPlan.exercises[state.viewState.exerciseIndex]
    if (!exerciseStep) {
      return
    }

    if (hasPendingUnilateralRightSide(exerciseStep)) {
      return
    }

    if (shouldConfirmForwardNavigation(exerciseStep)) {
      openConfirmDialog(
        finishWorkoutConfirmationMessage,
        'Finish Workout',
        async () => {
          const persisted = await orchestrator.persistSkipTransition('finish')
          if (persisted) {
            await orchestrator.finishWorkout()
          }
        },
      )
      return
    }

    void orchestrator.finishWorkout()
  }

  app.addEventListener('pb-ui-action', (event: Event) => {
    const customEvent = event as CustomEvent<{
      action: string
      payload?: unknown
    }>
    const action = customEvent.detail?.action

    if (!action) {
      return
    }

    if (action === 'configurator-draft-state-changed') {
      const draft = customEvent.detail?.payload as
        | {
            source?: unknown
            isDirty?: unknown
          }
        | undefined
      if (
        typeof draft?.source !== 'string' ||
        typeof draft.isDirty !== 'boolean' ||
        !isActiveConfiguratorDraftSource(
          draft.source as ConfiguratorDraftSource,
        )
      ) {
        return
      }
      state = {
        ...state,
        configuratorDraft: {
          source: draft.source as ConfiguratorDraftSource,
          isDirty: draft.isDirty,
        },
      }
      return
    }

    if (action === 'continue-configurator-draft-editing') {
      if (state.configuratorExitGuard) {
        pendingConfiguratorExit = null
        state = { ...state, configuratorExitGuard: null }
        render()
      }
      return
    }

    if (action === 'discard-configurator-draft') {
      const pending = pendingConfiguratorExit
      pendingConfiguratorExit = null
      state = {
        ...state,
        configuratorDraft: { source: null, isDirty: false },
        configuratorExitGuard: null,
      }
      render()
      if (pending) {
        app.dispatchEvent(
          new CustomEvent('pb-ui-action', { detail: pending.detail }),
        )
      }
      return
    }

    const draft = state.configuratorDraft
    if (
      !state.configuratorExitGuard &&
      draft.isDirty &&
      draft.source &&
      isActiveConfiguratorDraftSource(draft.source) &&
      exitsConfiguratorDraft(draft.source, action)
    ) {
      pendingConfiguratorExit = { detail: customEvent.detail }
      state = { ...state, configuratorExitGuard: { source: draft.source } }
      render()
      return
    }

    if (state.configuratorExitGuard) {
      return
    }

    if (
      handleSettingsAction(event, action, {
        getState,
        setState,
        render,
        minEditableMaxLoadKg,
        maxEditableMaxLoadKg,
      })
    ) {
      return
    }

    const screenBeforeNavigation = state.viewState.screen
    const middleSideMenuScreen = isSideMenuEvent(event)
      ? resolveSideMenuMiddleScreen(action)
      : null
    const handledScreenNavigation = handleScreenNavigationAction(
      event,
      action,
      {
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
      },
    )
    if (handledScreenNavigation) {
      if (
        middleSideMenuScreen &&
        screenBeforeNavigation !==
          sideMenuScreenByAction[middleSideMenuScreen] &&
        state.viewState.screen === sideMenuScreenByAction[middleSideMenuScreen]
      ) {
        persistSideMenuMiddleClickCount(middleSideMenuScreen)
      }

      return
    }

    switch (action) {
      case 'assess-configurator-training-plan-save': {
        if (state.viewState.screen !== 'configurator-training-plan-detail') {
          return
        }
        const detail = customEvent.detail as {
          payload?: { trainingPlanId?: unknown; request?: unknown }
          respond?: (result: {
            ok: boolean
            createsNewVersion?: boolean
            errorMessage?: string
          }) => void
        }
        if (
          !detail.respond ||
          typeof detail.payload?.trainingPlanId !== 'string' ||
          !detail.payload?.request ||
          typeof detail.payload.request !== 'object'
        ) {
          return
        }
        const { trainingPlanId, request } = detail.payload
        void (async () => {
          try {
            const impact = await assessTrainingPlanSave(
              trainingPlanId,
              request as never,
            )
            detail.respond?.({
              ok: true,
              createsNewVersion: impact.creates_new_version,
            })
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to assess training plan changes right now.',
              ),
            })
          }
        })()
        return
      }
      case 'save-configurator-training-plan': {
        if (
          state.viewState.screen !== 'configurator-training-plans' &&
          state.viewState.screen !== 'configurator-training-plan-detail'
        ) {
          return
        }
        const detail = customEvent.detail as {
          payload?: { request?: unknown }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        if (
          !(detail.respond && detail.payload?.request) ||
          typeof detail.payload.request !== 'object'
        ) {
          return
        }
        const { request } = detail.payload
        void (async () => {
          try {
            const existingId =
              state.viewState.screen === 'configurator-training-plan-detail'
                ? state.viewState.trainingPlanId
                : null
            const saved = existingId
              ? await updateTrainingPlan(existingId, request as never)
              : await createTrainingPlan(request as never)
            state = {
              ...state,
              viewState: {
                screen: 'configurator-training-plan-detail',
                trainingPlanId: saved.training_plan_id,
              },
            }
            render()
            detail.respond?.({ ok: true })
            void loadTrainingPlanDetailScreenData(
              saved.training_plan_id,
              null,
              saved.version_number,
            )
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to create training plan right now.',
              ),
            })
          }
        })()
        return
      }
      case 'logout':
        stopSecsTimerOnCurrentExercise()
        closeConfirmDialog()
        dispatchLogout()
        return
      case 'save-configurator-load-profile': {
        if (state.viewState.screen !== 'configurator-load-profile-detail') {
          return
        }

        const detail = customEvent.detail as {
          payload?: {
            mode?: unknown
            loadProfileId?: unknown
            request?: unknown
          }
          respond?:
            | ((result: { ok: boolean; errorMessage?: string }) => void)
            | undefined
        }
        const respond = detail.respond
        const payload = detail.payload
        if (
          !(respond && payload) ||
          (payload.mode !== 'create' && payload.mode !== 'edit') ||
          !payload.request ||
          typeof payload.request !== 'object'
        ) {
          return
        }

        void (async () => {
          try {
            const summary =
              payload.mode === 'create'
                ? await createLoadProfile(payload.request as never)
                : await updateLoadProfile(
                    String(payload.loadProfileId ?? ''),
                    payload.request as never,
                  )

            state = {
              ...state,
              configuratorLoadProfilesScreen: {
                ...(state.configuratorLoadProfilesScreen ?? {
                  loadProfiles: [],
                  isLoading: false,
                  errorMessage: null,
                  hasLoaded: false,
                }),
                loadProfiles:
                  payload.mode === 'create'
                    ? [
                        ...(state.configuratorLoadProfilesScreen
                          ?.loadProfiles ?? []),
                        summary,
                      ]
                    : (
                        state.configuratorLoadProfilesScreen?.loadProfiles ?? []
                      ).map((entry) =>
                        entry.id === summary.id ? summary : entry,
                      ),
              },
              viewState: { screen: 'configurator-load-profiles' },
            }
            render()
            respond({ ok: true })
            void loadConfiguratorLoadProfilesScreenData()
          } catch (error) {
            respond({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to save load profile right now.',
              ),
            })
          }
        })()
        return
      }
      case 'delete-configurator-load-profile': {
        if (state.viewState.screen !== 'configurator-load-profile-detail') {
          return
        }

        const detail = customEvent.detail as {
          payload?: { loadProfileId?: unknown }
          respond?:
            | ((result: { ok: boolean; errorMessage?: string }) => void)
            | undefined
        }
        const respond = detail.respond
        const loadProfileId =
          typeof detail.payload?.loadProfileId === 'string'
            ? detail.payload.loadProfileId
            : ''
        if (!respond || loadProfileId.trim().length === 0) {
          return
        }

        void (async () => {
          try {
            await deleteLoadProfile(loadProfileId)
            state = {
              ...state,
              configuratorLoadProfilesScreen: {
                ...(state.configuratorLoadProfilesScreen ?? {
                  loadProfiles: [],
                  isLoading: false,
                  errorMessage: null,
                  hasLoaded: false,
                }),
                loadProfiles: (
                  state.configuratorLoadProfilesScreen?.loadProfiles ?? []
                ).filter((entry) => entry.id !== loadProfileId),
              },
              viewState: { screen: 'configurator-load-profiles' },
            }
            render()
            respond({ ok: true })
            void loadConfiguratorLoadProfilesScreenData()
          } catch (error) {
            respond({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to delete load profile right now.',
              ),
            })
          }
        })()
        return
      }
      case 'save-configurator-gym': {
        if (state.viewState.screen !== 'configurator-gym-detail') {
          return
        }
        const detail = customEvent.detail as {
          payload?: { mode?: unknown; gymId?: unknown; request?: unknown }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const payload = detail.payload
        if (
          !(detail.respond && payload) ||
          (payload.mode !== 'create' && payload.mode !== 'edit') ||
          !payload.request ||
          typeof payload.request !== 'object'
        ) {
          return
        }
        void (async () => {
          try {
            const summary =
              payload.mode === 'create'
                ? await createGym(payload.request as never)
                : await updateGym(
                    String(payload.gymId ?? ''),
                    payload.request as never,
                  )
            state = {
              ...state,
              configuratorGymsScreen: {
                ...(state.configuratorGymsScreen ?? {
                  gyms: [],
                  isLoading: false,
                  errorMessage: null,
                  hasLoaded: false,
                }),
                gyms:
                  payload.mode === 'create'
                    ? [...(state.configuratorGymsScreen?.gyms ?? []), summary]
                    : (state.configuratorGymsScreen?.gyms ?? []).map((gym) =>
                        gym.id === summary.id ? summary : gym,
                      ),
              },
              viewState:
                payload.mode === 'create'
                  ? { screen: 'configurator-gym-detail', gymId: summary.id }
                  : { screen: 'configurator-gyms' },
            }
            render()
            detail.respond?.({ ok: true })
            void (payload.mode === 'create'
              ? loadConfiguratorGymDetailScreenData(summary.id)
              : loadConfiguratorGymsScreenData())
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to save Gym right now.',
              ),
            })
          }
        })()
        return
      }
      case 'delete-configurator-gym': {
        if (state.viewState.screen !== 'configurator-gym-detail') {
          return
        }
        const detail = customEvent.detail as {
          payload?: { gymId?: unknown }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const gymId =
          typeof detail.payload?.gymId === 'string' ? detail.payload.gymId : ''
        if (!(detail.respond && gymId.trim())) {
          return
        }
        void (async () => {
          try {
            await deleteGym(gymId)
            state = {
              ...state,
              configuratorGymsScreen: {
                ...(state.configuratorGymsScreen ?? {
                  gyms: [],
                  isLoading: false,
                  errorMessage: null,
                  hasLoaded: false,
                }),
                gyms: (state.configuratorGymsScreen?.gyms ?? []).filter(
                  (gym) => gym.id !== gymId,
                ),
              },
              viewState: { screen: 'configurator-gyms' },
            }
            render()
            detail.respond?.({ ok: true })
            void loadConfiguratorGymsScreenData()
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to delete Gym right now.',
              ),
            })
          }
        })()
        return
      }
      case 'save-configurator-exercise': {
        if (state.viewState.screen !== 'configurator-exercise-detail') {
          return
        }
        const detail = customEvent.detail as {
          payload?: { mode?: unknown; exerciseId?: unknown; request?: unknown }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const payload = detail.payload
        const respond = detail.respond
        if (
          !(respond && payload) ||
          (payload.mode !== 'create' && payload.mode !== 'edit') ||
          !payload.request ||
          typeof payload.request !== 'object'
        ) {
          return
        }
        void (async () => {
          try {
            const summary =
              payload.mode === 'create'
                ? await createExercise(payload.request as never)
                : await updateExercise(
                    String(payload.exerciseId ?? ''),
                    payload.request as never,
                  )
            state = {
              ...state,
              configuratorExercisesScreen: {
                ...(state.configuratorExercisesScreen ?? {
                  exercises: [],
                  isLoading: false,
                  errorMessage: null,
                  hasLoaded: false,
                }),
                exercises:
                  payload.mode === 'create'
                    ? [
                        ...(state.configuratorExercisesScreen?.exercises ?? []),
                        summary,
                      ]
                    : (state.configuratorExercisesScreen?.exercises ?? []).map(
                        (exercise) =>
                          exercise.id === summary.id ? summary : exercise,
                      ),
              },
              viewState:
                payload.mode === 'create'
                  ? {
                      screen: 'configurator-exercise-detail',
                      exerciseId: summary.id,
                    }
                  : { screen: 'configurator-exercises' },
            }
            render()
            respond({ ok: true })
            void (payload.mode === 'create'
              ? loadConfiguratorExerciseDetailScreenData(summary.id)
              : loadConfiguratorExercisesScreenData())
          } catch (error) {
            respond({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to save Exercise right now.',
              ),
            })
          }
        })()
        return
      }
      case 'delete-configurator-exercise': {
        if (state.viewState.screen !== 'configurator-exercise-detail') {
          return
        }
        const detail = customEvent.detail as {
          payload?: { exerciseId?: unknown }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const exerciseId =
          typeof detail.payload?.exerciseId === 'string'
            ? detail.payload.exerciseId.trim()
            : ''
        const respond = detail.respond
        if (!(respond && exerciseId)) {
          return
        }
        void (async () => {
          try {
            await deleteExercise(exerciseId)
            state = {
              ...state,
              configuratorExercisesScreen: {
                ...(state.configuratorExercisesScreen ?? {
                  exercises: [],
                  isLoading: false,
                  errorMessage: null,
                  hasLoaded: false,
                }),
                exercises: (
                  state.configuratorExercisesScreen?.exercises ?? []
                ).filter((exercise) => exercise.id !== exerciseId),
              },
              viewState: { screen: 'configurator-exercises' },
            }
            render()
            respond({ ok: true })
            void loadConfiguratorExercisesScreenData()
          } catch (error) {
            respond({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to delete Exercise right now.',
              ),
            })
          }
        })()
        return
      }
      case 'save-configurator-station': {
        const detail = customEvent.detail as {
          payload?: {
            gymId?: string
            stationId?: string | null
            request?: object
          }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const payload = detail.payload
        const gymId = payload?.gymId
        if (
          !(detail.respond && gymId && payload?.request) ||
          state.viewState.screen !== 'configurator-station-detail'
        ) {
          return
        }
        void (async () => {
          try {
            const station = payload.stationId
              ? await updateConfiguratorStation(
                  gymId,
                  payload.stationId,
                  payload.request as never,
                )
              : await createConfiguratorStation(gymId, payload.request as never)
            state = {
              ...state,
              configuratorGymDetailScreen: state.configuratorGymDetailScreen
                ? {
                    ...state.configuratorGymDetailScreen,
                    stations: payload.stationId
                      ? state.configuratorGymDetailScreen.stations?.map(
                          (entry) =>
                            entry.id === station.id ? station : entry,
                        )
                      : [
                          ...(state.configuratorGymDetailScreen.stations ?? []),
                          station,
                        ],
                  }
                : state.configuratorGymDetailScreen,
              viewState: { screen: 'configurator-gym-detail', gymId },
            }
            render()
            detail.respond?.({ ok: true })
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to save Station right now.',
              ),
            })
          }
        })()
        return
      }
      case 'save-configurator-station-compatibilities': {
        const detail = customEvent.detail as {
          payload?: {
            gymId?: string
            stationId?: string
            exerciseVariantIds?: unknown
          }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const gymId = detail.payload?.gymId
        const stationId = detail.payload?.stationId
        const exerciseVariantIds = detail.payload?.exerciseVariantIds
        if (
          !(
            detail.respond &&
            gymId &&
            stationId &&
            Array.isArray(exerciseVariantIds) &&
            exerciseVariantIds.every((id) => typeof id === 'string')
          ) ||
          state.viewState.screen !== 'configurator-station-detail'
        ) {
          return
        }
        void (async () => {
          try {
            const compatibility =
              await reconcileConfiguratorStationCompatibilities(
                gymId,
                stationId,
                { exercise_variant_ids: exerciseVariantIds },
              )
            state = {
              ...state,
              configuratorStationCompatibilityScreen: {
                gymId,
                stationId,
                detail: compatibility,
                isLoading: false,
                errorMessage: null,
              },
            }
            render()
            detail.respond?.({ ok: true })
            void loadConfiguratorStationCompatibilityScreenData(
              gymId,
              stationId,
            )
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to save compatible Exercise Variants right now.',
              ),
            })
          }
        })()
        return
      }
      case 'save-configurator-exercise-variant': {
        if (state.viewState.screen !== 'configurator-exercise-variant-detail') {
          return
        }
        const detail = customEvent.detail as {
          payload?: {
            exerciseId?: string
            variantId?: string | null
            request?: object
          }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const payload = detail.payload
        if (!(detail.respond && payload?.exerciseId && payload.request)) {
          return
        }
        const exerciseId = payload.exerciseId
        void (async () => {
          try {
            const variant = payload.variantId
              ? await updateConfiguratorExerciseVariant(
                  exerciseId,
                  payload.variantId,
                  payload.request as never,
                )
              : await createConfiguratorExerciseVariant(
                  exerciseId,
                  payload.request as never,
                )
            const current = state.configuratorExerciseDetailScreen
            state = {
              ...state,
              configuratorExercisesScreen: state.configuratorExercisesScreen
                ? {
                    ...state.configuratorExercisesScreen,
                    exercises: state.configuratorExercisesScreen.exercises.map(
                      (exercise) =>
                        exercise.id === exerciseId && !payload.variantId
                          ? {
                              ...exercise,
                              variant_count: exercise.variant_count + 1,
                            }
                          : exercise,
                    ),
                  }
                : state.configuratorExercisesScreen,
              configuratorExerciseDetailScreen: current
                ? {
                    ...current,
                    variants: payload.variantId
                      ? current.variants.map((entry) =>
                          entry.id === variant.id ? variant : entry,
                        )
                      : [...current.variants, variant],
                  }
                : current,
              viewState: { screen: 'configurator-exercise-detail', exerciseId },
            }
            render()
            detail.respond?.({ ok: true })
            void loadConfiguratorExerciseDetailScreenData(exerciseId)
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to save Variant right now.',
              ),
            })
          }
        })()
        return
      }
      case 'save-configurator-exercise-variant-compatibilities': {
        const detail = customEvent.detail as {
          payload?: {
            exerciseId?: string
            variantId?: string
            stationIds?: unknown
          }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const exerciseId = detail.payload?.exerciseId?.trim()
        const variantId = detail.payload?.variantId?.trim()
        const stationIds = detail.payload?.stationIds
        if (
          !(
            detail.respond &&
            exerciseId &&
            variantId &&
            Array.isArray(stationIds) &&
            stationIds.every((id) => typeof id === 'string')
          ) ||
          state.viewState.screen !== 'configurator-exercise-variant-detail'
        ) {
          return
        }
        void (async () => {
          try {
            const compatibility =
              await reconcileConfiguratorExerciseVariantCompatibilities(
                exerciseId,
                variantId,
                { station_ids: new Set(stationIds) },
              )
            state = {
              ...state,
              configuratorExerciseVariantCompatibilityScreen: {
                exerciseId,
                variantId,
                detail: compatibility,
                isLoading: false,
                errorMessage: null,
              },
            }
            render()
            detail.respond?.({ ok: true })
            void loadConfiguratorExerciseVariantCompatibilityScreenData(
              exerciseId,
              variantId,
            )
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to save compatible Stations right now.',
              ),
            })
          }
        })()
        return
      }
      case 'delete-configurator-exercise-variant': {
        if (state.viewState.screen !== 'configurator-exercise-variant-detail') {
          return
        }
        const detail = customEvent.detail as {
          payload?: { exerciseId?: string; variantId?: string }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const exerciseId = detail.payload?.exerciseId
        const variantId = detail.payload?.variantId
        if (!(detail.respond && exerciseId && variantId)) {
          return
        }
        void (async () => {
          try {
            await deleteConfiguratorExerciseVariant(exerciseId, variantId)
            const current = state.configuratorExerciseDetailScreen
            state = {
              ...state,
              configuratorExercisesScreen: state.configuratorExercisesScreen
                ? {
                    ...state.configuratorExercisesScreen,
                    exercises: state.configuratorExercisesScreen.exercises.map(
                      (exercise) =>
                        exercise.id === exerciseId
                          ? {
                              ...exercise,
                              variant_count: Math.max(
                                0,
                                exercise.variant_count - 1,
                              ),
                            }
                          : exercise,
                    ),
                  }
                : state.configuratorExercisesScreen,
              configuratorExerciseDetailScreen: current
                ? {
                    ...current,
                    variants: current.variants.filter(
                      (entry) => entry.id !== variantId,
                    ),
                  }
                : current,
              viewState: { screen: 'configurator-exercise-detail', exerciseId },
            }
            render()
            detail.respond?.({ ok: true })
            void loadConfiguratorExerciseDetailScreenData(exerciseId)
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to delete Variant right now.',
              ),
            })
          }
        })()
        return
      }
      case 'delete-configurator-station': {
        const detail = customEvent.detail as {
          payload?: { gymId?: string; stationId?: string }
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }
        const payload = detail.payload
        const gymId = payload?.gymId
        const stationId = payload?.stationId
        if (
          !(detail.respond && gymId && stationId) ||
          state.viewState.screen !== 'configurator-station-detail'
        ) {
          return
        }
        void (async () => {
          try {
            await deleteConfiguratorStation(gymId, stationId)
            state = {
              ...state,
              configuratorGymDetailScreen: state.configuratorGymDetailScreen
                ? {
                    ...state.configuratorGymDetailScreen,
                    stations:
                      state.configuratorGymDetailScreen.stations?.filter(
                        (entry) => entry.id !== stationId,
                      ),
                  }
                : state.configuratorGymDetailScreen,
              viewState: { screen: 'configurator-gym-detail', gymId },
            }
            render()
            detail.respond?.({ ok: true })
          } catch (error) {
            detail.respond?.({
              ok: false,
              errorMessage: getRequestErrorMessage(
                error,
                'Unable to delete Station right now.',
              ),
            })
          }
        })()
        return
      }
      case 'start-workout':
        void orchestrator.startWorkout()
        return
      case 'start-workout-anyway':
        if (state.viewState.screen !== 'start') {
          return
        }
        void orchestrator.startWorkout({ skipStravaCheck: true })
        return
      case 'dismiss-start-blocked-modal':
        if (state.viewState.screen !== 'start') {
          return
        }
        state = {
          ...state,
          startScreen: {
            ...state.startScreen,
            blockedStartModal: null,
          },
        }
        render()
        return
      case shareOnStravaAction: {
        const payload = (
          customEvent.detail as { payload?: { workoutId?: unknown } }
        ).payload
        const workoutId =
          typeof payload?.workoutId === 'string' ? payload.workoutId.trim() : ''
        if (workoutId.length > 0) {
          void stravaShare.shareWorkout(workoutId)
        }
        return
      }
      case 'return-to-start':
        if (state.viewState.screen !== 'completion') {
          return
        }
        stopSecsTimerOnCurrentExercise()
        void orchestrator.bootstrapStartScreen()
        return
      case 'confirm-dialog-dismiss':
        if (!state.workoutSave.isSaving) {
          closeConfirmDialog()
          render()
        }
        return
      case 'confirm-dialog-confirm':
        if (state.workoutSave.isSaving) {
          return
        }
        if (state.confirmDialog.onConfirm) {
          const onConfirm = state.confirmDialog.onConfirm
          closeConfirmDialog()
          render()
          void onConfirm()
        }
        return
      case 'postpone-exercise':
        if (
          state.confirmDialog.message ||
          state.viewState.screen !== 'exercise' ||
          !state.workoutPlan ||
          !state.activeWorkout.id ||
          state.workoutSave.isSaving ||
          !canPostponeExercise(state.workoutPlan, state.viewState.exerciseIndex)
        ) {
          return
        }
        openConfirmDialog(
          'Move this exercise after the next one?',
          'Move',
          orchestrator.persistPostponeExercise,
          'Cancel',
        )
        return
      case 'next-set':
        if (
          state.confirmDialog.message ||
          hasRunningSecsTimerOnCurrentExercise() ||
          hasZeroSecsOnCurrentExercise()
        ) {
          return
        }
        void orchestrator.persistActiveSet()
        return
      case 'delete-latest-set':
        if (
          state.confirmDialog.message ||
          state.viewState.screen !== 'exercise' ||
          !state.workoutPlan ||
          state.workoutSave.isSaving ||
          hasRunningSecsTimerOnCurrentExercise()
        ) {
          return
        }
        {
          const current =
            state.workoutPlan.exercises[state.viewState.exerciseIndex]
          if (
            !current ||
            current.isReadOnly ||
            current.completedSets.length === 0
          ) {
            return
          }
        }
        openConfirmDialog(
          'Delete the latest completed set?',
          'Delete Set',
          orchestrator.persistDeleteLatestSet,
        )
        return
      case 'decrement-load':
      case 'increment-load':
      case 'decrement-reps':
      case 'increment-reps':
        if (
          state.confirmDialog.message ||
          state.viewState.screen !== 'exercise' ||
          !state.workoutPlan ||
          state.workoutSave.isSaving
        ) {
          return
        }
        {
          const current =
            state.workoutPlan.exercises[state.viewState.exerciseIndex]
          if (!current) {
            return
          }
          const isStationlessSelectedOption =
            current.selectedTrainingPlanExerciseVariantId !== null &&
            current.selectedStationId === null
          if (
            (action === 'decrement-load' || action === 'increment-load') &&
            (current.isReadOnly || isStationlessSelectedOption)
          ) {
            return
          }
          if (
            (action === 'decrement-reps' || action === 'increment-reps') &&
            current.isReadOnly
          ) {
            return
          }

          if (action === 'decrement-load' || action === 'increment-load') {
            const currentLoadValue = current.activeSet.loadValue
            if (currentLoadValue === null) {
              return
            }

            current.activeSet.loadValue =
              state.startScreen.selectedWorkoutMode === 'configured-gym'
                ? (stepWithinProfileLoadsForInputMode(
                    current.selectedStationProfileLoadsKg,
                    currentLoadValue,
                    current.loadInputMode,
                    action === 'decrement-load' ? 'decrease' : 'increase',
                  ) ?? currentLoadValue)
                : action === 'decrement-load'
                  ? Math.max(0, currentLoadValue - 1)
                  : currentLoadValue + 1
            current.activeSetInput.loadValue = formatLoadInputValue(
              current.activeSet.loadValue,
            )
            pulseUiFeedback('loadTickToken')
            render()
            return
          }

          if (action === 'decrement-reps') {
            if (current.repetitionKind === 'SECS') {
              current.isSecsTimerRunning = false
              current.activeSet.reps = 0
              current.activeSetInput.reps = '0'
              render()
              return
            }

            current.activeSet.reps = clampEditableReps(
              current.activeSet.reps - 1,
            )
            current.activeSetInput.reps = String(current.activeSet.reps)
            pulseUiFeedback('repsTickToken')
            render()
            return
          }

          if (action === 'increment-reps') {
            if (current.repetitionKind === 'SECS') {
              current.isSecsTimerRunning = !current.isSecsTimerRunning
              render()
              return
            }

            current.activeSet.reps = clampEditableReps(
              current.activeSet.reps + 1,
            )
            current.activeSetInput.reps = String(current.activeSet.reps)
            pulseUiFeedback('repsTickToken')
            render()
            return
          }
        }
        return
      case 'previous-exercise':
        if (
          state.viewState.screen === 'exercise' &&
          state.viewState.exerciseIndex > 0 &&
          !state.workoutSave.isSaving &&
          !hasRunningSecsTimerOnCurrentExercise()
        ) {
          if (
            state.workoutPlan &&
            canReopenPreviousExercise(
              state.workoutPlan,
              state.viewState.exerciseIndex,
            )
          ) {
            void orchestrator.persistPreviousExerciseTransition()
            return
          }

          const current =
            state.workoutPlan?.exercises[state.viewState.exerciseIndex]
          if (current?.repetitionKind === 'SECS') {
            current.isSecsTimerRunning = false
          }

          state = {
            ...state,
            viewState: {
              screen: 'exercise',
              exerciseIndex: state.viewState.exerciseIndex - 1,
            },
          }
          render()
        }
        return
      case 'next-exercise':
        if (state.confirmDialog.message) {
          return
        }
        if (hasRunningSecsTimerOnCurrentExercise()) {
          return
        }
        requestNextExerciseNavigation()
        return
      case 'jump-to-current-exercise':
        if (
          state.viewState.screen === 'exercise' &&
          state.workoutPlan &&
          !state.workoutSave.isSaving
        ) {
          const currentExerciseIndex = state.workoutPlan.exercises.findIndex(
            (exercise) => !exercise.isReadOnly,
          )
          if (currentExerciseIndex >= 0) {
            state = {
              ...state,
              viewState: {
                screen: 'exercise',
                exerciseIndex: currentExerciseIndex,
              },
            }
            render()
          }
        }
        return
      case 'finish-workout':
        if (state.confirmDialog.message) {
          return
        }
        if (hasRunningSecsTimerOnCurrentExercise()) {
          return
        }
        requestFinishWorkout()
        return
      case 'cancel-workout':
        stopSecsTimerOnCurrentExercise()
        openConfirmDialog(
          'Cancel this workout? Your unfinished workout data will be deleted.',
          'Cancel Workout',
          orchestrator.cancelWorkout,
        )
        return
      case 'confirm-fallback-option':
        if (state.viewState.screen === 'exercise' && state.workoutPlan) {
          const current =
            state.workoutPlan.exercises[state.viewState.exerciseIndex]
          const selectedOptionKey =
            !current || current.selectedTrainingPlanExerciseVariantId === null
              ? null
              : `${current.selectedTrainingPlanExerciseVariantId}::${current.selectedStationId ?? ''}`
          void orchestrator.persistFallbackSelection(selectedOptionKey)
        }
        return
      case 'return-to-fallback-selection':
        if (
          state.viewState.screen !== 'exercise' ||
          !state.workoutPlan ||
          state.workoutSave.isSaving
        ) {
          return
        }
        {
          const current =
            state.workoutPlan.exercises[state.viewState.exerciseIndex]
          if (
            !current ||
            current.isReadOnly ||
            !canReopenFallbackOptionSelection(current)
          ) {
            return
          }
        }
        stopSecsTimerOnCurrentExercise()
        state = {
          ...state,
          workoutPlan: withFallbackOptionSelectionReopened(
            state.workoutPlan,
            state.viewState.exerciseIndex,
          ),
        }
        render()
        return
      case 'auth-submit':
        return
      default:
        return
    }
  })

  app.addEventListener('pb-ui-input', (event: Event) => {
    const customEvent = event as CustomEvent<{
      action: string
      value?: string
    }>
    const action = customEvent.detail?.action
    const value = customEvent.detail?.value ?? ''

    if (!action) {
      return
    }

    if (state.viewState.screen === 'start') {
      if (action === 'select-training-plan') {
        state = {
          ...state,
          startScreen: {
            ...state.startScreen,
            selectedTrainingPlanId: value,
            errorMessage: null,
            blockedStartModal: null,
          },
        }
        render()
        return
      }

      if (action === 'select-gym') {
        state = {
          ...state,
          startScreen: {
            ...state.startScreen,
            selectedGymId: value,
            errorMessage: null,
            blockedStartModal: null,
          },
        }
        render()
        return
      }

      if (
        action === 'select-workout-mode' &&
        (value === 'configured-gym' || value === 'free-mode')
      ) {
        state = {
          ...state,
          startScreen: {
            ...state.startScreen,
            selectedWorkoutMode: value,
            errorMessage: null,
            blockedStartModal: null,
          },
        }
        render()
        return
      }
    }

    if (state.viewState.screen === 'exercise' && state.workoutPlan) {
      const current = state.workoutPlan.exercises[state.viewState.exerciseIndex]
      if (!current || current.isReadOnly) {
        return
      }

      if (action === 'switch-fallback-option') {
        current.isSecsTimerRunning = false
        orchestrator.selectFallbackOption(value || null)
        return
      }

      if (action === 'load-input') {
        if (current.repetitionKind === 'SECS') {
          current.isSecsTimerRunning = false
        }
        const trimmedValue = value.trim()
        current.activeSetInput.loadValue = trimmedValue
        const parsedLoadValue = Number.parseFloat(trimmedValue)
        if (Number.isFinite(parsedLoadValue)) {
          current.activeSet.loadValue = parsedLoadValue
        }
        render()
        return
      }

      if (action === 'reps-input') {
        if (current.repetitionKind !== 'REPS') {
          return
        }
        const parsedReps = Number.parseInt(value.trim(), 10)
        const nextReps = Number.isFinite(parsedReps)
          ? clampEditableReps(parsedReps)
          : minEditableReps
        current.activeSet.reps = nextReps
        current.activeSetInput.reps = String(nextReps)
        render()
        return
      }

      if (action === 'secs-input') {
        if (current.repetitionKind !== 'SECS') {
          return
        }

        const nextTotal = parseSecsInputValue(value)

        current.isSecsTimerRunning = false
        current.activeSet.reps = nextTotal
        current.activeSetInput.reps = String(nextTotal)
        render()
      }
    }
  })

  render()
  void orchestrator.bootstrapStartScreen()
}
