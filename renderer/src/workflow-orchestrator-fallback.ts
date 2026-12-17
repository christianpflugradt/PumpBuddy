import type { AppState, ExerciseStep } from './workout-types'
import {
  withFallbackOptionSelected,
  withFallbackOptionSelectionConfirmed,
} from './workout-state'
import { applyActiveWorkoutResponse } from './workout-contract-state'
import {
  activeWorkoutFromResponse,
  editableExercise,
  reportSyncPending,
  savingFinished,
  savingStarted,
  type WorkflowDependencies,
} from './workflow-orchestrator-context'

const editableConfiguredGymExercise = (
  state: AppState,
): ReturnType<typeof editableExercise> =>
  state.startScreen.selectedWorkoutMode === 'free-mode'
    ? null
    : editableExercise(state)

const hasSameOptionSelection = (
  current: ExerciseStep,
  next: ExerciseStep,
): boolean =>
  current.selectedTrainingPlanExerciseVariantId ===
    next.selectedTrainingPlanExerciseVariantId &&
  current.selectedVariantId === next.selectedVariantId &&
  current.selectedStationId === next.selectedStationId &&
  current.isFallbackOptionConfirmed === next.isFallbackOptionConfirmed

export const selectFallbackOption = (
  context: WorkflowDependencies,
  selectedOptionId: string | null,
): void => {
  const state = context.getState()
  const editable = editableConfiguredGymExercise(state)
  if (!editable) {
    return
  }

  const { workoutPlan, exerciseIndex } = editable
  const currentExercise = workoutPlan.exercises[exerciseIndex]
  if (!currentExercise || currentExercise.completedSets.length > 0) {
    return
  }

  const nextPlan = withFallbackOptionSelected(
    workoutPlan,
    exerciseIndex,
    selectedOptionId,
  )
  const nextExercise = nextPlan.exercises[exerciseIndex]
  if (!nextExercise || hasSameOptionSelection(currentExercise, nextExercise)) {
    return
  }

  context.setState({
    ...state,
    workoutPlan: nextPlan,
  })
  context.render()
}

export const persistFallbackSelection = async (
  context: WorkflowDependencies,
  selectedOptionId: string | null,
): Promise<void> => {
  const state = context.getState()
  const editable = editableConfiguredGymExercise(state)
  if (!editable) {
    return
  }

  const { workoutPlan, exerciseIndex } = editable
  const confirmedPlan = withFallbackOptionSelectionConfirmed(
    withFallbackOptionSelected(workoutPlan, exerciseIndex, selectedOptionId),
    exerciseIndex,
  )
  const currentExercise = workoutPlan.exercises[exerciseIndex]
  const nextExercise = confirmedPlan.exercises[exerciseIndex]

  if (
    !(currentExercise && nextExercise) ||
    currentExercise.completedSets.length > 0 ||
    hasSameOptionSelection(currentExercise, nextExercise)
  ) {
    return
  }

  const activeWorkoutId = state.activeWorkout.id
  const trainingPlanExerciseVariantId =
    nextExercise.selectedTrainingPlanExerciseVariantId
  if (!(activeWorkoutId && trainingPlanExerciseVariantId)) {
    return
  }

  context.setState({
    ...state,
    workoutPlan: confirmedPlan,
    workoutSave: savingStarted(),
  })
  context.render()

  try {
    const response =
      await context.activeWorkoutApi.selectActiveWorkoutExerciseOption(
        activeWorkoutId,
        exerciseIndex + 1,
        {
          training_plan_exercise_variant_id: trainingPlanExerciseVariantId,
          selected_station_id: nextExercise.selectedStationId,
        },
      )

    context.setState({
      ...context.getState(),
      workoutPlan: applyActiveWorkoutResponse(confirmedPlan, response),
      activeWorkout: activeWorkoutFromResponse(context, response),
      workoutSave: savingFinished(),
    })
  } catch {
    reportSyncPending(context, { workoutPlan })
  }

  context.render()
}
