import type { ActiveWorkoutResponse } from './workout-contract'
import type { AppState, WorkoutPlan } from './workout-types'
import {
  canPostponeExercise,
  canReopenPreviousExercise,
  hasPendingUnilateralRightSide,
  shouldConfirmForwardNavigation,
  withExerciseMarkedSkipped,
} from './workout-state'
import { applyActiveWorkoutResponse } from './workout-contract-state'
import {
  activeWorkoutFromResponse,
  editableExercise,
  markExercisesBeforeCursorReadOnly,
  reportSyncPending,
  savingFinished,
  savingStarted,
  type WorkflowDependencies,
} from './workflow-orchestrator-context'

const persistCursorTransition = async (
  context: WorkflowDependencies,
  state: AppState,
  workoutPlan: WorkoutPlan,
  activeWorkoutId: string,
  send: (activeWorkoutId: string) => Promise<ActiveWorkoutResponse>,
): Promise<boolean> => {
  context.setState({
    ...state,
    workoutSave: savingStarted(),
  })
  context.render()

  try {
    const response = await send(activeWorkoutId)

    const nextPlan = applyActiveWorkoutResponse(workoutPlan, response)
    markExercisesBeforeCursorReadOnly(nextPlan, response)

    context.setState({
      ...context.getState(),
      workoutPlan: nextPlan,
      viewState: {
        screen: 'exercise',
        exerciseIndex: response.workout.current_exercise_position - 1,
      },
      activeWorkout: activeWorkoutFromResponse(context, response),
      workoutSave: savingFinished(),
    })
    context.render()
    return true
  } catch {
    reportSyncPending(context)
    context.render()
    return false
  }
}

export const persistNextExerciseTransition = (
  context: WorkflowDependencies,
): Promise<boolean> => {
  const state = context.getState()
  const editable = editableExercise(state)
  if (!editable) {
    return Promise.resolve(false)
  }

  const { workoutPlan, exerciseIndex } = editable
  const currentExercise = workoutPlan.exercises[exerciseIndex]
  if (
    !currentExercise ||
    currentExercise.completedSets.length === 0 ||
    hasPendingUnilateralRightSide(currentExercise) ||
    !state.activeWorkout.id
  ) {
    return Promise.resolve(false)
  }

  const nextCursorPosition = Math.min(
    exerciseIndex + 2,
    workoutPlan.exercises.length,
  )

  return persistCursorTransition(
    context,
    state,
    workoutPlan,
    state.activeWorkout.id,
    (activeWorkoutId) =>
      context.activeWorkoutApi.updateActiveWorkout(activeWorkoutId, {
        current_exercise_position: nextCursorPosition,
      }),
  )
}

export const persistPreviousExerciseTransition = (
  context: WorkflowDependencies,
): Promise<boolean> => {
  const state = context.getState()
  const editable = editableExercise(state)
  if (!editable) {
    return Promise.resolve(false)
  }

  const { workoutPlan, exerciseIndex } = editable
  if (
    !(
      state.activeWorkout.id &&
      canReopenPreviousExercise(workoutPlan, exerciseIndex)
    )
  ) {
    return Promise.resolve(false)
  }

  return persistCursorTransition(
    context,
    state,
    workoutPlan,
    state.activeWorkout.id,
    (activeWorkoutId) =>
      context.activeWorkoutApi.reopenActiveWorkoutExercise(activeWorkoutId, {
        current_exercise_position: exerciseIndex,
      }),
  )
}

export const persistPostponeExercise = async (
  context: WorkflowDependencies,
): Promise<void> => {
  const state = context.getState()
  const editable = editableExercise(state)
  if (
    !(
      editable &&
      state.activeWorkout.id &&
      canPostponeExercise(editable.workoutPlan, editable.exerciseIndex)
    )
  ) {
    return
  }

  const currentExercisePosition = editable.exerciseIndex + 1
  await persistCursorTransition(
    context,
    state,
    editable.workoutPlan,
    state.activeWorkout.id,
    (workoutId) =>
      context.activeWorkoutApi.postponeActiveWorkoutExercise(workoutId, {
        current_exercise_position: currentExercisePosition,
      }),
  )
}

const skipCursorPosition = (
  mode: 'next' | 'finish',
  currentExercisePosition: number,
  exerciseCount: number,
): number =>
  mode === 'next'
    ? Math.min(currentExercisePosition + 1, exerciseCount)
    : currentExercisePosition

export const persistSkipTransition = async (
  context: WorkflowDependencies,
  mode: 'next' | 'finish',
): Promise<boolean> => {
  const state = context.getState()
  const editable = editableExercise(state)
  if (!editable) {
    return false
  }

  const { workoutPlan, exerciseIndex } = editable
  const currentExercisePosition = exerciseIndex + 1
  const currentExercise = workoutPlan.exercises[exerciseIndex]
  if (!(currentExercise && shouldConfirmForwardNavigation(currentExercise))) {
    return false
  }

  const skippedAt = context.now()
  const skippedPlan = withExerciseMarkedSkipped(
    workoutPlan,
    exerciseIndex,
    skippedAt,
  )
  if (!state.activeWorkout.id) {
    return false
  }

  context.setState({
    ...state,
    workoutPlan: skippedPlan,
    workoutSave: savingStarted(),
  })
  context.render()

  try {
    const response = await context.activeWorkoutApi.skipActiveWorkoutExercise(
      state.activeWorkout.id,
      currentExercisePosition,
      {
        skipped_at: skippedAt,
        current_exercise_position: skipCursorPosition(
          mode,
          currentExercisePosition,
          workoutPlan.exercises.length,
        ),
      },
    )

    context.setState({
      ...context.getState(),
      workoutPlan: applyActiveWorkoutResponse(skippedPlan, response),
      activeWorkout: activeWorkoutFromResponse(context, response),
      workoutSave: savingFinished(),
    })
    context.render()
    return true
  } catch {
    reportSyncPending(context, { workoutPlan })
    context.render()
    return false
  }
}
