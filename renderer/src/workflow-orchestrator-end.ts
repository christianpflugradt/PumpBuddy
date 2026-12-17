import { currentUtcOffsetMinutes } from './strava-share-controller'
import type { AppState, WorkoutPlan } from './workout-types'
import { hasPendingUnilateralRightSide } from './workout-state'
import {
  editableExercise,
  reportSyncPending,
  savingFinished,
  savingStarted,
  type WorkflowDependencies,
} from './workflow-orchestrator-context'
import { loadStartScreenSelections } from './workflow-orchestrator-start'

type CompletionSummary = Awaited<
  ReturnType<WorkflowDependencies['activeWorkoutApi']['completeActiveWorkout']>
>

export const cancelWorkout = async (
  context: WorkflowDependencies,
): Promise<void> => {
  const state = context.getState()
  if (
    state.viewState.screen !== 'exercise' ||
    !state.workoutPlan ||
    state.workoutSave.isSaving ||
    !state.activeWorkout.id
  ) {
    return
  }

  const activeWorkoutId = state.activeWorkout.id
  context.closeConfirmDialog()

  context.setState({
    ...context.getState(),
    workoutSave: savingStarted(),
  })
  context.render()

  try {
    await context.activeWorkoutApi.cancelActiveWorkout(activeWorkoutId)
    await loadStartScreenSelections(context)
  } catch {
    const current = context.getState()
    context.setState({
      ...current,
      workoutSave: {
        isSaving: false,
        errorMessage:
          'Connection issue. Your workout is still active and no progress was deleted. Keep this page open and retry when your network returns.',
      },
    })
  }

  context.render()
}

const completionFromSummary = (
  completionSummary: CompletionSummary,
  timing: { startedAt: string; completedAt: string; workoutId: string },
): AppState['completion'] => ({
  ...timing,
  averageDurationMinutes: completionSummary?.average_duration_minutes ?? null,
  workoutProgress: completionSummary?.workout_progress ?? null,
  workoutProgressStatus:
    completionSummary?.workout_progress_status ?? 'NOT_ENOUGH_DATA',
  stravaShare: completionSummary?.strava_share ?? null,
})

export const completeWorkout = async (
  context: WorkflowDependencies,
  planToPersist: WorkoutPlan,
): Promise<void> => {
  const state = context.getState()
  if (state.viewState.screen !== 'exercise' || state.workoutSave.isSaving) {
    return
  }

  const startedAt: string = state.activeWorkout.startedAt ?? context.now()
  const workoutId = state.activeWorkout.id
  if (!workoutId) {
    return
  }
  const completedAt = context.now()

  context.setState({
    ...state,
    workoutSave: savingStarted(),
  })
  context.render()

  try {
    const completionSummary =
      await context.activeWorkoutApi.completeActiveWorkout(workoutId, {
        completed_at: completedAt,
        utc_offset_minutes: currentUtcOffsetMinutes(),
      })

    context.setState({
      ...context.getState(),
      workoutPlan: planToPersist,
      viewState: { screen: 'completion' },
      completion: completionFromSummary(completionSummary, {
        startedAt,
        completedAt,
        workoutId,
      }),
      activeWorkout: {
        id: null,
        startedAt,
        persistedExerciseCount: 0,
        lastSetCompletedAt: null,
      },
      workoutSave: savingFinished(),
    })
    if (completionSummary?.strava_share?.status === 'PENDING') {
      context.watchPendingShare?.(workoutId)
    }
  } catch {
    reportSyncPending(context)
  }

  context.render()
}

export const finishWorkout = async (
  context: WorkflowDependencies,
): Promise<void> => {
  const editable = editableExercise(context.getState())
  if (!editable) {
    return
  }

  const currentExercise = editable.workoutPlan.exercises[editable.exerciseIndex]
  if (!currentExercise || hasPendingUnilateralRightSide(currentExercise)) {
    return
  }

  context.closeConfirmDialog()
  await completeWorkout(context, editable.workoutPlan)
}
