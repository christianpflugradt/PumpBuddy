import type { WorkoutProgressStatus } from './workout-contract'
import type { WorkoutPlan } from './workout-types'
import { countCompletedExerciseLogicalSets } from './logical-set-count'
import { sumWorkoutPlanVolumeKg } from './workout-volume'

export type CompletionProgressCategory =
  | 'higher'
  | 'stable'
  | 'lower'
  | 'unavailable'
export type CompletionStatKey = 'exercises' | 'sets' | 'reps' | 'kg-moved'
type CompletionStat = {
  key: CompletionStatKey
  value: string
  label: string
}

export type CompletionInput = {
  startedAt: string | null
  completedAt: string | null
  averageDurationMinutes?: number | null
  workoutProgress?: number | null
  workoutProgressStatus?: WorkoutProgressStatus
}

export type CompletionSummary = {
  planName: string
  category: CompletionProgressCategory
  message: string
  durationMinutes: number
  durationDeltaText: string | null
  stats: CompletionStat[]
}

const completionProgressMessages = {
  lower: [
    "A lighter session today. That's part of the process.",
    'Not every session needs to push the limit.',
    'Some days are lighter. The work still counts.',
    'Every workout has its place.',
    'A little less today. Plenty more ahead.',
    'Another session done. Keep moving forward.',
  ],
  stable: [
    'Right on track. Solid work today.',
    'Consistency looks good on you.',
    'Steady work adds up. Keep going.',
    'Another solid session in the books.',
    "You've found your rhythm. Keep it going.",
    "Showing up and staying consistent. That's how it's done.",
    "Keep doing what you're doing.",
    "Steady today. Ready for what's next.",
  ],
  higher: [
    'You stepped it up today. Great work!',
    'You raised the bar today. Well done!',
    "That's progress. Enjoy it!",
    "A little more today. That's how progress builds.",
    'You brought a little extra today. Nicely done!',
    'Progress looks good on you.',
    'Another step forward. Keep building!',
    "Now that's a step up. Great work!",
  ],
} as const

const unavailableProgressMessage =
  'Not enough similar data yet for a comparison.'

const selectCompletionProgressMessage = (
  category: CompletionProgressCategory,
  random: () => number = Math.random,
): string => {
  if (category === 'unavailable') {
    return unavailableProgressMessage
  }

  const messages = completionProgressMessages[category]
  const selectedIndex = Math.floor(random() * messages.length)
  return messages[selectedIndex] ?? messages.at(-1) ?? messages[0]
}

const resolveProgressCategory = (
  completion: Pick<
    CompletionInput,
    'workoutProgress' | 'workoutProgressStatus'
  >,
): CompletionProgressCategory => {
  const progress = completion.workoutProgress ?? null
  if (completion.workoutProgressStatus !== 'AVAILABLE' || progress === null) {
    return 'unavailable'
  }

  if (progress < 0.95) {
    return 'lower'
  }

  if (progress <= 1.03) {
    return 'stable'
  }

  return 'higher'
}

const computeDurationMinutes = (
  startedAt: string | null,
  completedAt: string | null,
): number => {
  if (!(startedAt && completedAt)) {
    return 0
  }

  const startedAtMs = Date.parse(startedAt)
  const completedAtMs = Date.parse(completedAt)
  if (
    Number.isNaN(startedAtMs) ||
    Number.isNaN(completedAtMs) ||
    completedAtMs <= startedAtMs
  ) {
    return 0
  }

  return Math.max(1, Math.floor((completedAtMs - startedAtMs) / 60_000))
}

const formatDurationDeltaText = (
  actualDurationMinutes: number,
  averageDurationMinutes: number | null | undefined,
): string | null => {
  const average = averageDurationMinutes ?? 0
  if (average <= 0) {
    return null
  }

  const deviationMinutes = actualDurationMinutes - average
  if (Math.abs(deviationMinutes) < 5) {
    return null
  }

  const absDeviation = Math.abs(Math.round(deviationMinutes))
  return deviationMinutes < 0
    ? `${absDeviation} min shorter than usual`
    : `${absDeviation} min longer than usual`
}

const formatWholeNumber = (value: number): string =>
  new Intl.NumberFormat('en-US').format(value)

const computeCompletionStats = (plan: WorkoutPlan): CompletionStat[] => {
  const repsCompletedSets = plan.exercises
    .filter((exercise) => exercise.repetitionKind !== 'SECS')
    .flatMap((exercise) => exercise.completedSets)
  const exercisesCount = plan.exercises.length
  const setCount = plan.exercises.reduce(
    (sum, exercise) =>
      sum +
      countCompletedExerciseLogicalSets(
        exercise.completedSets,
        exercise.setTrackingMode,
      ),
    0,
  )
  const repsCount = repsCompletedSets.reduce((sum, set) => sum + set.reps, 0)
  const kgMoved = Math.round(sumWorkoutPlanVolumeKg(plan))

  return [
    {
      key: 'exercises',
      value: formatWholeNumber(exercisesCount),
      label: 'exercises',
    },
    { key: 'sets', value: formatWholeNumber(setCount), label: 'sets' },
    { key: 'reps', value: formatWholeNumber(repsCount), label: 'reps' },
    { key: 'kg-moved', value: formatWholeNumber(kgMoved), label: 'kg moved' },
  ]
}

export const deriveCompletionSummary = (
  plan: WorkoutPlan,
  completion: CompletionInput,
  random: () => number = Math.random,
): CompletionSummary => {
  const category = resolveProgressCategory(completion)
  const durationMinutes = computeDurationMinutes(
    completion.startedAt,
    completion.completedAt,
  )
  return {
    planName: plan.name,
    category,
    message: selectCompletionProgressMessage(category, random),
    durationMinutes,
    durationDeltaText: formatDurationDeltaText(
      durationMinutes,
      completion.averageDurationMinutes,
    ),
    stats: computeCompletionStats(plan),
  }
}
