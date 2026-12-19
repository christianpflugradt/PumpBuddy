import type { WorkoutPlan } from './workout-types'
import type { AppContext, UiActionHandler } from './workout-controller-context'
import {
  formatLoadInputValue,
  stepWithinProfileLoadsForInputMode,
} from './workout-state'
import { parseSecsInputValue } from './workout-controller-secs-timer'
import { toDraftSetInput } from './workout-plan-core'

type ExerciseStep = WorkoutPlan['exercises'][number]

const minEditableReps = 1
const maxEditableReps = 99

const clampEditableReps = (value: number): number =>
  Math.max(minEditableReps, Math.min(maxEditableReps, Math.floor(value)))

const findSteppableExercise = (context: AppContext): ExerciseStep | null => {
  const state = context.getState()
  if (
    state.confirmDialog.message ||
    state.viewState.screen !== 'exercise' ||
    !state.workoutPlan ||
    state.workoutSave.isSaving
  ) {
    return null
  }
  const current = state.workoutPlan.exercises[state.viewState.exerciseIndex]
  return current && !current.isReadOnly ? current : null
}

const stepFreeModeLoad = (loadValue: number, decrease: boolean): number =>
  decrease ? Math.max(0, loadValue - 1) : loadValue + 1

const stepLoad = (context: AppContext, decrease: boolean): void => {
  const current = findSteppableExercise(context)
  if (!current) {
    return
  }
  const isStationlessSelectedOption =
    current.selectedTrainingPlanExerciseVariantId !== null &&
    current.selectedStationId === null
  const currentLoadValue = current.activeSet.loadValue
  if (isStationlessSelectedOption || currentLoadValue === null) {
    return
  }

  current.activeSet.loadValue =
    context.getState().startScreen.selectedWorkoutMode === 'configured-gym'
      ? (stepWithinProfileLoadsForInputMode(
          current.selectedStationProfileLoadsKg,
          currentLoadValue,
          current.loadInputMode,
          decrease ? 'decrease' : 'increase',
        ) ?? currentLoadValue)
      : stepFreeModeLoad(currentLoadValue, decrease)
  current.activeSetInput.loadValue = formatLoadInputValue(
    current.activeSet.loadValue,
  )
  context.pulseUiFeedback('loadTickToken')
  context.render()
}

const stepReps = (context: AppContext, current: ExerciseStep, step: number) => {
  current.activeSet.reps = clampEditableReps(current.activeSet.reps + step)
  current.activeSetInput.reps = String(current.activeSet.reps)
  context.pulseUiFeedback('repsTickToken')
  context.render()
}

const decrementRepsAction: UiActionHandler = (context) => {
  const current = findSteppableExercise(context)
  if (!current) {
    return
  }
  if (current.repetitionKind === 'SECS') {
    current.isSecsTimerRunning = false
    current.activeSet.reps = 0
    current.activeSetInput.reps = '0'
    context.render()
    return
  }
  stepReps(context, current, -1)
}

const incrementRepsAction: UiActionHandler = (context) => {
  const current = findSteppableExercise(context)
  if (!current) {
    return
  }
  if (current.repetitionKind === 'SECS') {
    current.isSecsTimerRunning = !current.isSecsTimerRunning
    context.render()
    return
  }
  stepReps(context, current, 1)
}

const applySetAlternative: UiActionHandler = (context) => {
  const current = findSteppableExercise(context)
  const alternative = current?.setSuggestion?.alternative
  if (!current || !alternative || current.isSecsTimerRunning) {
    return
  }
  current.activeSet = {
    loadValue: alternative.suggested_load_input_kg,
    reps: alternative.repetition_value ?? 0,
  }
  current.activeSetInput = toDraftSetInput(current.activeSet, false)
  context.render()
}

export const setEditingActionHandlers: Record<string, UiActionHandler> = {
  'decrement-load': (context) => stepLoad(context, true),
  'increment-load': (context) => stepLoad(context, false),
  'decrement-reps': decrementRepsAction,
  'increment-reps': incrementRepsAction,
  'apply-set-alternative': applySetAlternative,
}

const applyLoadInput = (current: ExerciseStep, value: string): void => {
  if (current.repetitionKind === 'SECS') {
    current.isSecsTimerRunning = false
  }
  const trimmedValue = value.trim()
  current.activeSetInput.loadValue = trimmedValue
  const parsedLoadValue = Number.parseFloat(trimmedValue)
  if (Number.isFinite(parsedLoadValue)) {
    current.activeSet.loadValue = parsedLoadValue
  }
}

const applyRepsInput = (current: ExerciseStep, value: string): boolean => {
  if (current.repetitionKind !== 'REPS') {
    return false
  }
  const parsedReps = Number.parseInt(value.trim(), 10)
  const nextReps = Number.isFinite(parsedReps)
    ? clampEditableReps(parsedReps)
    : minEditableReps
  current.activeSet.reps = nextReps
  current.activeSetInput.reps = String(nextReps)
  return true
}

const applySecsInput = (current: ExerciseStep, value: string): boolean => {
  if (current.repetitionKind !== 'SECS') {
    return false
  }
  const nextTotal = parseSecsInputValue(value)
  current.isSecsTimerRunning = false
  current.activeSet.reps = nextTotal
  current.activeSetInput.reps = String(nextTotal)
  return true
}

const applyExerciseInput = (
  context: AppContext,
  current: ExerciseStep,
  action: string,
  value: string,
): boolean => {
  switch (action) {
    case 'switch-fallback-option':
      current.isSecsTimerRunning = false
      context.orchestrator.selectFallbackOption(value || null)
      return false
    case 'load-input':
      applyLoadInput(current, value)
      return true
    case 'reps-input':
      return applyRepsInput(current, value)
    case 'secs-input':
      return applySecsInput(current, value)
    default:
      return false
  }
}

export const handleExerciseInput = (
  context: AppContext,
  action: string,
  value: string,
): void => {
  const state = context.getState()
  if (state.viewState.screen !== 'exercise' || !state.workoutPlan) {
    return
  }
  const current = state.workoutPlan.exercises[state.viewState.exerciseIndex]
  if (!current || current.isReadOnly) {
    return
  }
  if (applyExerciseInput(context, current, action, value)) {
    context.render()
  }
}
