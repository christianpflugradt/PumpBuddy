import type { WorkoutPlan } from './workout-types'
import type { WorkflowDependencies } from './workflow-orchestrator-context'
import {
  bootstrapStartScreen,
  startWorkout,
} from './workflow-orchestrator-start'
import {
  cancelWorkout,
  completeWorkout,
  finishWorkout,
} from './workflow-orchestrator-end'
import {
  persistActiveSet,
  persistDeleteLatestSet,
} from './workflow-orchestrator-sets'
import {
  persistNextExerciseTransition,
  persistPostponeExercise,
  persistPreviousExerciseTransition,
  persistSkipTransition,
} from './workflow-orchestrator-cursor'
import {
  persistFallbackSelection,
  selectFallbackOption,
} from './workflow-orchestrator-fallback'

export const createWorkflowOrchestrator = (
  dependencies: WorkflowDependencies,
): {
  bootstrapStartScreen: () => Promise<void>
  startWorkout: (options?: { skipStravaCheck?: boolean }) => Promise<void>
  cancelWorkout: () => Promise<void>
  completeWorkout: (planToPersist: WorkoutPlan) => Promise<void>
  finishWorkout: () => Promise<void>
  persistActiveSet: () => Promise<void>
  persistNextExerciseTransition: () => Promise<boolean>
  persistPreviousExerciseTransition: () => Promise<boolean>
  persistPostponeExercise: () => Promise<void>
  persistDeleteLatestSet: () => Promise<void>
  persistSkipTransition: (mode: 'next' | 'finish') => Promise<boolean>
  selectFallbackOption: (selectedOptionId: string | null) => void
  persistFallbackSelection: (selectedOptionId: string | null) => Promise<void>
} => ({
  bootstrapStartScreen: () => bootstrapStartScreen(dependencies),
  startWorkout: (options) => startWorkout(dependencies, options),
  cancelWorkout: () => cancelWorkout(dependencies),
  completeWorkout: (planToPersist) =>
    completeWorkout(dependencies, planToPersist),
  finishWorkout: () => finishWorkout(dependencies),
  persistActiveSet: () => persistActiveSet(dependencies),
  persistNextExerciseTransition: () =>
    persistNextExerciseTransition(dependencies),
  persistPreviousExerciseTransition: () =>
    persistPreviousExerciseTransition(dependencies),
  persistPostponeExercise: () => persistPostponeExercise(dependencies),
  persistDeleteLatestSet: () => persistDeleteLatestSet(dependencies),
  persistSkipTransition: (mode) => persistSkipTransition(dependencies, mode),
  selectFallbackOption: (selectedOptionId) =>
    selectFallbackOption(dependencies, selectedOptionId),
  persistFallbackSelection: (selectedOptionId) =>
    persistFallbackSelection(dependencies, selectedOptionId),
})
