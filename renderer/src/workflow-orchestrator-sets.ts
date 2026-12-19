import type { ActiveWorkoutResponse } from './workout-contract'
import type { WorkoutPlan } from './workout-types'
import { normalizeExerciseActiveSet } from './workout-state'
import {
  applyActiveWorkoutResponse,
  countPersistedExercises,
} from './workout-contract-state'
import {
  activeWorkoutFromResponse,
  editableExercise,
  markExercisesBeforeCursorReadOnly,
  reportSyncPending,
  savingFinished,
  savingStarted,
  type WorkflowDependencies,
} from './workflow-orchestrator-context'

const unlockExercisesUpToCursor = (
  workoutPlan: WorkoutPlan,
  response: ActiveWorkoutResponse,
): void => {
  const cursorIndex = response.workout.current_exercise_position - 1
  workoutPlan.exercises.forEach((exercise, index) => {
    if (index < cursorIndex) {
      exercise.isReadOnly = true
    } else if (index === cursorIndex) {
      exercise.isReadOnly = false
    }
  })
}

const applyConfirmedSet = (
  context: WorkflowDependencies,
  fallbackPlan: WorkoutPlan,
  exerciseIndex: number,
  response: ActiveWorkoutResponse,
): void => {
  const nextPlan = applyActiveWorkoutResponse(
    context.getState().workoutPlan ?? fallbackPlan,
    response,
  )
  unlockExercisesUpToCursor(nextPlan, response)

  context.setState({
    ...context.getState(),
    workoutPlan: nextPlan,
    viewState: {
      screen: 'exercise',
      exerciseIndex,
    },
    activeWorkout: {
      id: response.workout.id,
      startedAt: response.workout.started_at,
      persistedExerciseCount: countPersistedExercises(response),
      lastSetCompletedAt: context.now(),
    },
    workoutSave: savingFinished(),
  })
}

const resetSecsDraft = (
  context: WorkflowDependencies,
  exerciseIndex: number,
): void => {
  const latestState = context.getState()
  const latestPlan = latestState.workoutPlan
  const latestExercise = latestPlan?.exercises[exerciseIndex]
  if (!(latestPlan && latestExercise)) {
    return
  }
  latestExercise.activeSet.reps = 0
  latestExercise.activeSetInput.reps = '0'
  context.setState({
    ...latestState,
    workoutPlan: {
      ...latestPlan,
      exercises: [...latestPlan.exercises],
    },
  })
}

export const persistActiveSet = async (
  context: WorkflowDependencies,
): Promise<void> => {
  const state = context.getState()
  const editable = editableExercise(state)
  if (!editable) {
    return
  }

  const { workoutPlan, exerciseIndex } = editable
  const currentExercise = workoutPlan.exercises[exerciseIndex]
  if (!currentExercise?.activeSetInput.reps.trim()) {
    return
  }

  normalizeExerciseActiveSet(
    currentExercise,
    state.startScreen.selectedWorkoutMode,
  )

  const activeWorkoutId = state.activeWorkout.id
  if (!activeWorkoutId) {
    return
  }

  const shouldResetSecsDraft = currentExercise.repetitionKind === 'SECS'

  context.setState({
    ...state,
    workoutSave: savingStarted(),
  })
  context.render()

  try {
    const response = await context.activeWorkoutApi.confirmActiveWorkoutSet(
      activeWorkoutId,
      exerciseIndex + 1,
      {
        set: {
          load_value: currentExercise.activeSet.loadValue,
          repetition_value: currentExercise.activeSet.reps,
        },
      },
    )
    applyConfirmedSet(context, workoutPlan, exerciseIndex, response)
    if (shouldResetSecsDraft) {
      resetSecsDraft(context, exerciseIndex)
    }

    context.pulseUiFeedback('completedSetPulseToken')
    return
  } catch {
    reportSyncPending(context)
  }

  context.render()
}

export const persistDeleteLatestSet = async (
  context: WorkflowDependencies,
): Promise<void> => {
  const state = context.getState()
  const editable = editableExercise(state)
  if (!editable) {
    return
  }

  const { workoutPlan, exerciseIndex } = editable
  const currentExercise = workoutPlan.exercises[exerciseIndex]
  if (!currentExercise || currentExercise.completedSets.length === 0) {
    return
  }

  const activeWorkoutId = state.activeWorkout.id
  if (!activeWorkoutId) {
    return
  }

  context.setState({
    ...state,
    workoutSave: savingStarted(),
  })
  context.render()

  try {
    const response =
      await context.activeWorkoutApi.deleteLatestActiveWorkoutSet(
        activeWorkoutId,
        exerciseIndex + 1,
      )
    const nextPlan = applyActiveWorkoutResponse(
      context.getState().workoutPlan ?? workoutPlan,
      response,
    )
    markExercisesBeforeCursorReadOnly(nextPlan, response)

    context.setState({
      ...context.getState(),
      workoutPlan: nextPlan,
      viewState: {
        screen: 'exercise',
        exerciseIndex,
      },
      activeWorkout: activeWorkoutFromResponse(context, response),
      workoutSave: savingFinished(),
    })
  } catch {
    reportSyncPending(context)
  }

  context.render()
}
