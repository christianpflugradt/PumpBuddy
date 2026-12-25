import type { AppState, WorkoutPlan } from './workout-types'
import type { AppContext, UiActionHandler } from './workout-controller-context'
import {
  canPostponeExercise,
  canReopenFallbackOptionSelection,
  canReopenPreviousExercise,
  findTargetSetsShortfall,
  hasPendingUnilateralRightSide,
  setExerciseReadOnly,
  shouldConfirmForwardNavigation,
  withFallbackOptionSelectionReopened,
} from './workout-state'
import { shareOnStravaAction } from './strava-share-status'

type ExerciseStep = WorkoutPlan['exercises'][number]

type ExerciseScreenState = AppState & {
  viewState: Extract<AppState['viewState'], { screen: 'exercise' }>
  workoutPlan: WorkoutPlan
}

const forwardNavigationConfirmationMessage =
  'Move to the next exercise? This draft set will not be saved.'
const finishWorkoutConfirmationMessage =
  'Finish this workout? This draft set will not be saved.'

const targetSetsShortfallMessage = (
  { completedSets, targetSets }: { completedSets: number; targetSets: number },
  question: string,
): string =>
  `You've completed ${completedSets} of ${targetSets} target sets. ${question}`

const isIdleExerciseScreen = (state: AppState): state is ExerciseScreenState =>
  state.viewState.screen === 'exercise' &&
  state.workoutPlan !== null &&
  !state.workoutSave.isSaving

const currentExercise = (
  state: ExerciseScreenState,
): ExerciseStep | undefined =>
  state.workoutPlan.exercises[state.viewState.exerciseIndex]

const dispatchLogout = (): void => {
  if (
    typeof window === 'undefined' ||
    typeof window.dispatchEvent !== 'function'
  ) {
    return
  }

  window.dispatchEvent(new CustomEvent('pb-logout'))
}

const navigateToNextExercise = (context: AppContext): void => {
  const state = context.getState()
  if (!isIdleExerciseScreen(state)) {
    return
  }

  const current = currentExercise(state)
  if (current?.repetitionKind === 'SECS') {
    current.isSecsTimerRunning = false
  }

  const nextExerciseIndex = state.viewState.exerciseIndex + 1
  context.setState({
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
  })
  context.render()
}

const findForwardableExercise = (
  context: AppContext,
  requireLastExercise: boolean,
): ExerciseStep | null => {
  const state = context.getState()
  if (
    !isIdleExerciseScreen(state) ||
    context.secsTimer.hasRunningOnCurrentExercise()
  ) {
    return null
  }
  if (
    requireLastExercise &&
    state.viewState.exerciseIndex + 1 !== state.workoutPlan.exercises.length
  ) {
    return null
  }
  const exerciseStep = currentExercise(state)
  if (!exerciseStep || hasPendingUnilateralRightSide(exerciseStep)) {
    return null
  }
  return exerciseStep
}

const requestNextExerciseNavigation = (context: AppContext): void => {
  const exerciseStep = findForwardableExercise(context, false)
  if (!exerciseStep) {
    return
  }

  const { orchestrator } = context
  if (shouldConfirmForwardNavigation(exerciseStep)) {
    context.openConfirmDialog(
      forwardNavigationConfirmationMessage,
      'Skip Exercise',
      async () => {
        const persisted = await orchestrator.persistSkipTransition('next')
        if (persisted) {
          navigateToNextExercise(context)
        }
      },
    )
    return
  }

  const shortfall = findTargetSetsShortfall(exerciseStep)
  if (shortfall) {
    context.openConfirmDialog(
      targetSetsShortfallMessage(
        shortfall,
        'Move to the next exercise anyway?',
      ),
      'Next Exercise',
      async () => {
        await orchestrator.persistNextExerciseTransition()
      },
      'Continue Exercise',
    )
    return
  }

  context.closeConfirmDialog()
  void orchestrator.persistNextExerciseTransition()
}

const requestFinishWorkout = (context: AppContext): void => {
  const exerciseStep = findForwardableExercise(context, true)
  if (!exerciseStep) {
    return
  }

  const { orchestrator } = context
  if (shouldConfirmForwardNavigation(exerciseStep)) {
    context.openConfirmDialog(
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

  const shortfall = findTargetSetsShortfall(exerciseStep)
  if (shortfall) {
    context.openConfirmDialog(
      targetSetsShortfallMessage(shortfall, 'Finish the workout anyway?'),
      'Finish Workout',
      async () => {
        await orchestrator.finishWorkout()
      },
      'Continue Exercise',
    )
    return
  }

  void orchestrator.finishWorkout()
}

const isBlockedByDialogOrTimer = (context: AppContext): boolean =>
  Boolean(context.getState().confirmDialog.message) ||
  context.secsTimer.hasRunningOnCurrentExercise()

const previousExerciseAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (
    state.viewState.screen !== 'exercise' ||
    state.viewState.exerciseIndex <= 0 ||
    state.workoutSave.isSaving ||
    context.secsTimer.hasRunningOnCurrentExercise()
  ) {
    return
  }
  if (
    state.workoutPlan &&
    canReopenPreviousExercise(state.workoutPlan, state.viewState.exerciseIndex)
  ) {
    void context.orchestrator.persistPreviousExerciseTransition()
    return
  }

  const current = state.workoutPlan?.exercises[state.viewState.exerciseIndex]
  if (current?.repetitionKind === 'SECS') {
    current.isSecsTimerRunning = false
  }

  context.setState({
    ...state,
    viewState: {
      screen: 'exercise',
      exerciseIndex: state.viewState.exerciseIndex - 1,
    },
  })
  context.render()
}

const jumpToCurrentExerciseAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (!isIdleExerciseScreen(state)) {
    return
  }
  const currentExerciseIndex = state.workoutPlan.exercises.findIndex(
    (exercise) => !exercise.isReadOnly,
  )
  if (currentExerciseIndex >= 0) {
    context.setState({
      ...state,
      viewState: { screen: 'exercise', exerciseIndex: currentExerciseIndex },
    })
    context.render()
  }
}

const postponeExerciseAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (
    state.confirmDialog.message ||
    !isIdleExerciseScreen(state) ||
    !state.activeWorkout.id ||
    !canPostponeExercise(state.workoutPlan, state.viewState.exerciseIndex)
  ) {
    return
  }
  context.openConfirmDialog(
    'Move this exercise after the next one?',
    'Move',
    context.orchestrator.persistPostponeExercise,
    'Cancel',
    'Postpone exercise',
  )
}

const nextSetAction: UiActionHandler = (context) => {
  if (
    isBlockedByDialogOrTimer(context) ||
    context.secsTimer.hasZeroOnCurrentExercise()
  ) {
    return
  }
  void context.orchestrator.persistActiveSet()
}

const deleteLatestSetAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (
    state.confirmDialog.message ||
    !isIdleExerciseScreen(state) ||
    context.secsTimer.hasRunningOnCurrentExercise()
  ) {
    return
  }
  const current = currentExercise(state)
  if (!current || current.isReadOnly || current.completedSets.length === 0) {
    return
  }
  context.openConfirmDialog(
    'Delete the latest completed set?',
    'Delete Set',
    context.orchestrator.persistDeleteLatestSet,
  )
}

const selectedFallbackOptionKey = (
  current: ExerciseStep | undefined,
): string | null =>
  !current || current.selectedTrainingPlanExerciseVariantId === null
    ? null
    : `${current.selectedTrainingPlanExerciseVariantId}::${current.selectedStationId ?? ''}`

const confirmFallbackOptionAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (state.viewState.screen === 'exercise' && state.workoutPlan) {
    const current = state.workoutPlan.exercises[state.viewState.exerciseIndex]
    void context.orchestrator.persistFallbackSelection(
      selectedFallbackOptionKey(current),
    )
  }
}

const returnToFallbackSelectionAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (!isIdleExerciseScreen(state)) {
    return
  }
  const current = currentExercise(state)
  if (
    !current ||
    current.isReadOnly ||
    !canReopenFallbackOptionSelection(current)
  ) {
    return
  }
  context.secsTimer.stopOnCurrentExercise()
  context.setState({
    ...state,
    workoutPlan: withFallbackOptionSelectionReopened(
      state.workoutPlan,
      state.viewState.exerciseIndex,
    ),
  })
  context.render()
}

const confirmDialogConfirmAction: UiActionHandler = (context) => {
  const state = context.getState()
  if (state.workoutSave.isSaving || !state.confirmDialog.onConfirm) {
    return
  }
  const onConfirm = state.confirmDialog.onConfirm
  context.closeConfirmDialog()
  context.render()
  void onConfirm()
}

export const workoutFlowActionHandlers: Record<string, UiActionHandler> = {
  logout: (context) => {
    context.secsTimer.stopOnCurrentExercise()
    context.closeConfirmDialog()
    dispatchLogout()
  },
  [shareOnStravaAction]: (context, detail) => {
    const payload = detail.payload as { workoutId?: unknown } | undefined
    const workoutId =
      typeof payload?.workoutId === 'string' ? payload.workoutId.trim() : ''
    if (workoutId.length > 0) {
      void context.stravaShare.shareWorkout(workoutId)
    }
  },
  'return-to-start': (context) => {
    if (context.getState().viewState.screen !== 'completion') {
      return
    }
    context.secsTimer.stopOnCurrentExercise()
    void context.orchestrator.bootstrapStartScreen()
  },
  'confirm-dialog-dismiss': (context) => {
    if (!context.getState().workoutSave.isSaving) {
      context.closeConfirmDialog()
      context.render()
    }
  },
  'confirm-dialog-confirm': confirmDialogConfirmAction,
  'postpone-exercise': postponeExerciseAction,
  'next-set': nextSetAction,
  'delete-latest-set': deleteLatestSetAction,
  'previous-exercise': previousExerciseAction,
  'next-exercise': (context) => {
    if (!isBlockedByDialogOrTimer(context)) {
      requestNextExerciseNavigation(context)
    }
  },
  'jump-to-current-exercise': jumpToCurrentExerciseAction,
  'finish-workout': (context) => {
    if (!isBlockedByDialogOrTimer(context)) {
      requestFinishWorkout(context)
    }
  },
  'cancel-workout': (context) => {
    context.secsTimer.stopOnCurrentExercise()
    context.openConfirmDialog(
      'Cancel this workout? Your unfinished workout data will be deleted.',
      'Cancel Workout',
      context.orchestrator.cancelWorkout,
    )
  },
  'confirm-fallback-option': confirmFallbackOptionAction,
  'return-to-fallback-selection': returnToFallbackSelectionAction,
}
