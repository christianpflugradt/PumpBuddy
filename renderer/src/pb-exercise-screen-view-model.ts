import type { WorkoutPlan } from './workout-types'
import {
  type CurrentSetPhase,
  resolveCurrentSetPhase,
} from './current-set-phase'
import { countCompletedExerciseLogicalSets } from './logical-set-count'
import {
  canPostponeExercise,
  canReopenFallbackOptionSelection,
  hasPendingUnilateralRightSide,
} from './workout-state'
import type { ExerciseScreenState } from './pb-exercise-screen'
import {
  elapsedSecondsSince,
  formatSecondsToMinutesSeconds,
} from './pb-exercise-screen-time-format'

type ExerciseStep = WorkoutPlan['exercises'][number]
type FallbackOption = ExerciseStep['fallbackOptions'][number]
type Guidance = {
  rep_min: number | null
  rep_max: number | null
  target_sets: number | null
}

export type ExerciseStepViewModel = {
  isLastStep: boolean
  isReadMode: boolean
  controlsDisabled: boolean
  postponeDisabled: boolean
  previousExerciseDisabled: boolean
  completeSetDisabled: boolean
  forwardNavigationDisabled: boolean
  jumpToCurrentExerciseDisabled: boolean
  canCancelWorkout: boolean
  setListFeedbackClass: string
  inputFeedbackClasses: { load: string; reps: string }
  selectedFallbackOption: FallbackOption | null
  isConfiguredGymMode: boolean
  requiresFallbackConfirmation: boolean
  canReturnToFallbackSelection: boolean
  planAndPositionLine: string
  repetitionKind: 'REPS' | 'SECS'
  isSecsTimerRunning: boolean
  currentSetPhase: CurrentSetPhase
  isStationlessSelection: boolean
  repsFieldGuidance: string | null
  secsFieldGuidance: string | null
  completeSetButtonClass: string
  loadLabel: string
  elapsedSeconds: number | null
}

const resolveSelectedFallbackOption = (
  exerciseStep: ExerciseStep,
): FallbackOption | null =>
  exerciseStep.fallbackOptions.find(
    (option) =>
      option.id === exerciseStep.selectedTrainingPlanExerciseVariantId &&
      option.station_id === exerciseStep.selectedStationId,
  ) ??
  exerciseStep.fallbackOptions.find(
    (option) =>
      option.id === exerciseStep.selectedTrainingPlanExerciseVariantId,
  ) ??
  null

const resolvePlanAndPositionLine = (
  state: ExerciseScreenState,
  isConfiguredGymMode: boolean,
): string => {
  const { plan, exerciseIndex, startScreen } = state
  const selectedGym =
    startScreen.gyms.find((gym) => gym.id === startScreen.selectedGymId) ?? null
  const selectedGymName = isConfiguredGymMode
    ? (selectedGym?.name ?? 'Configured Gym')
    : null
  const workoutContextLine = selectedGymName
    ? `${plan.name} at ${selectedGymName}`
    : plan.name
  return `${workoutContextLine} · ${exerciseIndex + 1}/${plan.exercises.length}`
}

const isStationless = (exerciseStep: ExerciseStep): boolean =>
  exerciseStep.selectedTrainingPlanExerciseVariantId !== null &&
  exerciseStep.selectedStationId === null

const resolveNoLoadPriorGuidance = (
  exerciseStep: ExerciseStep,
  selectedFallbackOption: FallbackOption | null,
): string | null => {
  const hasStationlessFallbackLinkage =
    isStationless(exerciseStep) && selectedFallbackOption?.station_id === null
  const suggestedReps = exerciseStep.suggestedSet.reps
  if (
    !hasStationlessFallbackLinkage ||
    typeof suggestedReps !== 'number' ||
    suggestedReps <= 0
  ) {
    return null
  }
  return exerciseStep.repetitionKind === 'SECS'
    ? `try >=${formatSecondsToMinutesSeconds(suggestedReps)}`
    : `try >=${suggestedReps}`
}

const resolveFieldGuidance = (
  exerciseStep: ExerciseStep,
  selectedFallbackOption: FallbackOption | null,
  effectiveGuidance: Guidance,
): { repsFieldGuidance: string | null; secsFieldGuidance: string | null } => {
  const noLoadPriorGuidance = resolveNoLoadPriorGuidance(
    exerciseStep,
    selectedFallbackOption,
  )
  if ((exerciseStep.repetitionKind ?? 'REPS') === 'SECS') {
    return { repsFieldGuidance: null, secsFieldGuidance: noLoadPriorGuidance }
  }
  const repRangeGuidance =
    typeof exerciseStep.activeSet.loadValue === 'number' &&
    typeof effectiveGuidance.rep_min === 'number' &&
    typeof effectiveGuidance.rep_max === 'number'
      ? `try ${effectiveGuidance.rep_min}-${effectiveGuidance.rep_max}`
      : null
  return {
    repsFieldGuidance: repRangeGuidance ?? noLoadPriorGuidance,
    secsFieldGuidance: null,
  }
}

const resolveCompleteSetButtonClass = (
  exerciseStep: ExerciseStep,
  currentSetPhase: CurrentSetPhase,
  effectiveGuidance: Guidance,
): string => {
  const targetSets =
    typeof effectiveGuidance.target_sets === 'number' &&
    effectiveGuidance.target_sets >= 1
      ? effectiveGuidance.target_sets
      : null
  const isSetCompletionAction =
    currentSetPhase.actionLabel === 'Complete Set' ||
    currentSetPhase.actionLabel === 'Complete Left Side'
  const shouldOutlineCompleteSet =
    isSetCompletionAction &&
    targetSets !== null &&
    countCompletedExerciseLogicalSets(
      exerciseStep.completedSets,
      exerciseStep.setTrackingMode,
    ) >= targetSets
  return shouldOutlineCompleteSet
    ? 'nav-button nav-button-primary action-button action-button-primary action-button-primary-outlined'
    : 'nav-button nav-button-primary action-button action-button-primary'
}

const resolveActionAvailability = (
  state: ExerciseScreenState,
  exerciseStep: ExerciseStep,
): Pick<
  ExerciseStepViewModel,
  | 'postponeDisabled'
  | 'previousExerciseDisabled'
  | 'completeSetDisabled'
  | 'forwardNavigationDisabled'
  | 'jumpToCurrentExerciseDisabled'
  | 'canCancelWorkout'
> => {
  const { plan, exerciseIndex, activeWorkout, workoutSave } = state
  const isSaving = workoutSave.isSaving
  const isReadMode = exerciseStep.isReadOnly
  const isSecs = (exerciseStep.repetitionKind ?? 'REPS') === 'SECS'
  const hasRunningSecsLockout =
    isSecs && (exerciseStep.isSecsTimerRunning ?? false)
  const hasZeroSecsLockout =
    isSecs && Math.max(0, exerciseStep.activeSet.reps) === 0
  const currentExerciseIndex = plan.exercises.findIndex(
    (exercise) => !exercise.isReadOnly,
  )
  return {
    postponeDisabled:
      isSaving ||
      activeWorkout.id === null ||
      !canPostponeExercise(plan, exerciseIndex),
    previousExerciseDisabled:
      exerciseIndex === 0 || isSaving || hasRunningSecsLockout,
    completeSetDisabled:
      isSaving || isReadMode || hasRunningSecsLockout || hasZeroSecsLockout,
    forwardNavigationDisabled:
      isSaving ||
      hasRunningSecsLockout ||
      hasPendingUnilateralRightSide(exerciseStep),
    jumpToCurrentExerciseDisabled:
      isSaving ||
      currentExerciseIndex < 0 ||
      currentExerciseIndex === exerciseIndex,
    canCancelWorkout: activeWorkout.id !== null && !isSaving && !isReadMode,
  }
}

export const buildExerciseStepViewModel = (
  state: ExerciseScreenState,
  exerciseStep: ExerciseStep,
): ExerciseStepViewModel => {
  const { plan, exerciseIndex, startScreen, activeWorkout, uiFeedback } = state
  const isReadMode = exerciseStep.isReadOnly
  const selectedFallbackOption = resolveSelectedFallbackOption(exerciseStep)
  const isConfiguredGymMode =
    startScreen.selectedWorkoutMode === 'configured-gym'
  const currentSetPhase = resolveCurrentSetPhase({
    completedSetsCount: exerciseStep.completedSets.length,
    setTrackingMode: exerciseStep.setTrackingMode,
    currentSetIndex: exerciseStep.currentSetIndex,
    currentSetSide: exerciseStep.currentSetSide,
  })
  const effectiveGuidance = exerciseStep.effectiveGuidance ?? {
    rep_min: selectedFallbackOption?.rep_min ?? null,
    rep_max: selectedFallbackOption?.rep_max ?? null,
    target_sets: selectedFallbackOption?.target_sets ?? null,
  }

  return {
    ...resolveActionAvailability(state, exerciseStep),
    ...resolveFieldGuidance(
      exerciseStep,
      selectedFallbackOption,
      effectiveGuidance,
    ),
    isLastStep: exerciseIndex === plan.exercises.length - 1,
    isReadMode,
    controlsDisabled: state.workoutSave.isSaving,
    setListFeedbackClass:
      uiFeedback.completedSetPulseToken > 0
        ? ' set-list-feedback-complete'
        : '',
    inputFeedbackClasses: {
      load: uiFeedback.loadTickToken > 0 ? ' input-feedback-tick' : '',
      reps: uiFeedback.repsTickToken > 0 ? ' input-feedback-tick' : '',
    },
    selectedFallbackOption,
    isConfiguredGymMode,
    requiresFallbackConfirmation:
      isConfiguredGymMode &&
      exerciseStep.fallbackOptions.length > 1 &&
      !exerciseStep.isFallbackOptionConfirmed,
    canReturnToFallbackSelection:
      isConfiguredGymMode &&
      !isReadMode &&
      canReopenFallbackOptionSelection(exerciseStep),
    planAndPositionLine: resolvePlanAndPositionLine(state, isConfiguredGymMode),
    repetitionKind: exerciseStep.repetitionKind ?? 'REPS',
    isSecsTimerRunning: exerciseStep.isSecsTimerRunning ?? false,
    currentSetPhase,
    isStationlessSelection: isStationless(exerciseStep),
    completeSetButtonClass: resolveCompleteSetButtonClass(
      exerciseStep,
      currentSetPhase,
      effectiveGuidance,
    ),
    loadLabel:
      exerciseStep.loadInputMode === 'PER_SIDE' ? 'Load per Side' : 'Load',
    elapsedSeconds: activeWorkout.lastSetCompletedAt
      ? elapsedSecondsSince(activeWorkout.lastSetCompletedAt)
      : null,
  }
}
