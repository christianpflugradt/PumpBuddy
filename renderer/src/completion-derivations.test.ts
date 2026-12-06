import { describe, expect, it } from 'vitest'
import { deriveCompletionSummary } from './completion-derivations'
import type { CompletionInput } from './completion-derivations'
import type { WorkoutPlan } from './workout-types'

const plan = { id: 'p', name: 'Push', exercises: [] } as unknown as WorkoutPlan

const completion = (
  overrides: Partial<CompletionInput> = {},
): CompletionInput => ({
  startedAt: '2026-01-01T10:00:00Z',
  completedAt: '2026-01-01T11:00:00Z',
  averageDurationMinutes: null,
  workoutProgress: 1,
  workoutProgressStatus: 'AVAILABLE',
  ...overrides,
})

const summaryOf = (overrides: Partial<CompletionInput> = {}) =>
  deriveCompletionSummary(plan, completion(overrides), () => 0)

describe('completion-derivations', () => {
  // @verifies REQ-0761
  it('resolves the progress category at its boundaries', () => {
    const category = (workoutProgress: number | null) =>
      summaryOf({ workoutProgress }).category

    expect(category(0.949)).toBe('lower')
    expect(category(0.95)).toBe('stable')
    expect(category(1.03)).toBe('stable')
    expect(category(1.031)).toBe('higher')
    expect(category(null)).toBe('unavailable')
    expect(
      summaryOf({ workoutProgressStatus: 'NOT_ENOUGH_DATA' }).category,
    ).toBe('unavailable')
  })

  // @verifies REQ-0762
  it('selects a message of the category by the random value', () => {
    const messageAt = (random: number) =>
      deriveCompletionSummary(
        plan,
        completion({ workoutProgress: 1 }),
        () => random,
      ).message

    expect(messageAt(0)).toBe('Right on track. Solid work today.')
    expect(messageAt(0.9999)).toBe("Steady today. Ready for what's next.")
    expect(summaryOf({ workoutProgress: null }).message).toBe(
      'Not enough similar data yet for a comparison.',
    )
  })

  it('computes the duration in whole minutes with a floor of one', () => {
    const minutes = (startedAt: string | null, completedAt: string | null) =>
      summaryOf({ startedAt, completedAt }).durationMinutes

    expect(minutes(null, null)).toBe(0)
    expect(minutes('x', 'y')).toBe(0)
    expect(minutes('2026-01-01T10:00:00Z', '2026-01-01T09:00:00Z')).toBe(0)
    expect(minutes('2026-01-01T10:00:00Z', '2026-01-01T10:00:10Z')).toBe(1)
    expect(minutes('2026-01-01T10:00:00Z', '2026-01-01T11:02:59Z')).toBe(62)
  })

  it('formats the deviation only from five minutes on', () => {
    const delta = (averageDurationMinutes: number | null) =>
      summaryOf({ averageDurationMinutes }).durationDeltaText

    expect(delta(null)).toBeNull()
    expect(delta(56)).toBeNull()
    expect(delta(70)).toBe('10 min shorter than usual')
    expect(delta(55)).toBe('5 min longer than usual')
  })

  it('derives the plan name and the four stat tiles', () => {
    const { planName, stats } = summaryOf()

    expect(planName).toBe('Push')
    expect(stats.map((stat) => [stat.key, stat.value, stat.label])).toEqual([
      ['exercises', '0', 'exercises'],
      ['sets', '0', 'sets'],
      ['reps', '0', 'reps'],
      ['kg-moved', '0', 'kg moved'],
    ])
  })
})
