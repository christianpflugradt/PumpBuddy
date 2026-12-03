import { describe, expect, it } from 'vitest'
import {
  countCompletedExerciseLogicalSets,
  countWorkoutDetailLogicalSets,
} from './logical-set-count'
import type { WorkoutDetailSetLine } from './workout-contract'
import type { CompletedExerciseSet, SetSide } from './workout-types'

const set = (setIndex: number, setSide?: SetSide): CompletedExerciseSet => ({
  setIndex,
  loadValue: 20,
  reps: 8,
  ...(setSide === undefined ? {} : { setSide }),
})

const line = (
  setIndex: number,
  setSide: WorkoutDetailSetLine['set_side'],
): WorkoutDetailSetLine => ({
  set_index: setIndex,
  set_side: setSide,
  load_value: 20,
  repetition_kind: 'REPS',
  repetition_value: 8,
})

describe('logical-set-count', () => {
  // @verifies REQ-1065
  it('counts every completed row of a bilateral or untracked exercise', () => {
    const rows = [set(1, 'BILATERAL'), set(2, 'BILATERAL'), set(3)]

    expect(countCompletedExerciseLogicalSets(rows, 'BILATERAL')).toBe(3)
    expect(countCompletedExerciseLogicalSets(rows, null)).toBe(3)
    expect(countCompletedExerciseLogicalSets(rows, undefined)).toBe(3)
    expect(countCompletedExerciseLogicalSets([], 'BILATERAL')).toBe(0)
  })

  // @verifies REQ-1066
  it('counts a unilateral set only once both its left and right side are completed', () => {
    const rows = [
      set(1, 'LEFT'),
      set(1, 'RIGHT'),
      set(2, 'LEFT'),
      set(2, 'RIGHT'),
      set(3, 'LEFT'),
    ]

    expect(countCompletedExerciseLogicalSets(rows, 'UNILATERAL')).toBe(2)
    expect(
      countCompletedExerciseLogicalSets([set(1, 'LEFT')], 'UNILATERAL'),
    ).toBe(0)
    expect(
      countCompletedExerciseLogicalSets([set(1, 'RIGHT')], 'UNILATERAL'),
    ).toBe(0)
  })

  // @verifies REQ-1067
  it('treats a unilateral row that is not marked right as its left side', () => {
    const rows = [set(1), set(1, 'RIGHT'), set(2, 'BILATERAL'), set(2, 'RIGHT')]

    expect(countCompletedExerciseLogicalSets(rows, 'UNILATERAL')).toBe(2)
    expect(
      countCompletedExerciseLogicalSets(
        [set(1), set(1, 'BILATERAL')],
        'UNILATERAL',
      ),
    ).toBe(0)
  })

  // @verifies REQ-0812
  it('applies the same counting rule to the set lines of a workout detail', () => {
    const lines = [line(1, 'LEFT'), line(1, 'RIGHT'), line(2, 'LEFT')]

    expect(countWorkoutDetailLogicalSets(lines, 'UNILATERAL')).toBe(1)
    expect(countWorkoutDetailLogicalSets(lines, 'BILATERAL')).toBe(3)
    expect(countWorkoutDetailLogicalSets(lines, null)).toBe(3)
  })
})
