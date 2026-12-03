import { describe, expect, it } from 'vitest'
import type { WorkoutDetailSetLine } from './workout-contract'
import type {
  CompletedExerciseSet,
  ExerciseStep,
  RepetitionKind,
  SetSide,
  SetTrackingMode,
  WorkoutPlan,
} from './workout-types'
import {
  sumWorkoutDetailVolumeKg,
  sumWorkoutPlanVolumeKg,
} from './workout-volume'

const completed = (
  setIndex: number,
  loadValue: number | null,
  reps: number,
  setSide?: SetSide,
): CompletedExerciseSet => ({
  setIndex,
  loadValue,
  reps,
  ...(setSide === undefined ? {} : { setSide }),
})

const exercise = (
  completedSets: CompletedExerciseSet[],
  options: {
    repetitionKind?: RepetitionKind
    setTrackingMode?: SetTrackingMode | null
  } = {},
): ExerciseStep => ({
  trainingPlanExerciseId: 'tpe-1',
  name: 'Exercise',
  fallbackOptions: [],
  selectedTrainingPlanExerciseVariantId: null,
  selectedVariantId: null,
  selectedStationId: null,
  selectedStationProfileLoadsKg: [],
  repetitionKind: options.repetitionKind ?? 'REPS',
  ...(options.setTrackingMode === undefined
    ? {}
    : { setTrackingMode: options.setTrackingMode }),
  isFallbackOptionConfirmed: false,
  suggestedSet: { loadValue: null, reps: 0 },
  activeSet: { loadValue: null, reps: 0 },
  activeSetInput: { loadValue: '', reps: '' },
  completedSets,
  isReadOnly: false,
  isSecsTimerRunning: false,
})

const plan = (...exercises: ExerciseStep[]): WorkoutPlan => ({
  id: 'plan-1',
  name: 'Plan',
  exercises,
})

const volumeOf = (
  sets: CompletedExerciseSet[],
  options?: Parameters<typeof exercise>[1],
): number => sumWorkoutPlanVolumeKg(plan(exercise(sets, options)))

const detailLine = (
  setIndex: number,
  loadValue: number | null,
  repetitionValue: number | null,
  options: {
    kind?: RepetitionKind | null
    side?: WorkoutDetailSetLine['set_side']
  } = {},
): WorkoutDetailSetLine => ({
  set_index: setIndex,
  set_side: options.side ?? 'BILATERAL',
  load_value: loadValue,
  repetition_kind: options.kind ?? null,
  repetition_value: repetitionValue,
})

describe('workout-volume', () => {
  // @verifies REQ-1069
  it('multiplies the load of each set by its repetitions and sums the sets', () => {
    expect(
      volumeOf([
        completed(1, 20, 8, 'BILATERAL'),
        completed(2, 10, 5, 'BILATERAL'),
      ]),
    ).toBe(210)
    expect(volumeOf([])).toBe(0)
  })

  // @verifies REQ-1070
  it('counts a timed set with its load once regardless of its seconds', () => {
    expect(
      volumeOf([completed(1, 20, 45), completed(2, 20, 90)], {
        repetitionKind: 'SECS',
      }),
    ).toBe(40)
  })

  // @verifies REQ-1071
  it('rounds fractional repetitions down and drops sets without a positive repetition count', () => {
    expect(volumeOf([completed(1, 20, 8.9)])).toBe(160)
    expect(volumeOf([completed(1, 20, 0.5)])).toBe(0)
    expect(volumeOf([completed(1, 20, 0)])).toBe(0)
    expect(volumeOf([completed(1, 20, -3)])).toBe(0)
    expect(volumeOf([completed(1, 20, Number.NaN)])).toBe(0)
  })

  // @verifies REQ-1072
  it('gives a set without a positive finite load no volume', () => {
    expect(volumeOf([completed(1, null, 8)])).toBe(0)
    expect(volumeOf([completed(1, 0, 8)])).toBe(0)
    expect(volumeOf([completed(1, -5, 8)])).toBe(0)
    expect(volumeOf([completed(1, Number.POSITIVE_INFINITY, 8)])).toBe(0)
    expect(volumeOf([completed(1, null, 8), completed(2, 10, 8)])).toBe(80)
  })

  // @verifies REQ-1073
  it('averages the left and right volume of every completed unilateral set', () => {
    expect(
      volumeOf(
        [
          completed(1, 20, 10, 'LEFT'),
          completed(1, 20, 8, 'RIGHT'),
          completed(2, 10, 10, 'LEFT'),
          completed(2, 10, 10, 'RIGHT'),
        ],
        { setTrackingMode: 'UNILATERAL' },
      ),
    ).toBe(180 + 100)
  })

  // @verifies REQ-1074
  it('excludes a unilateral set that lacks one of its sides', () => {
    expect(
      volumeOf(
        [
          completed(1, 20, 10, 'LEFT'),
          completed(1, 20, 8, 'RIGHT'),
          completed(2, 20, 10, 'LEFT'),
          completed(3, 20, 10, 'RIGHT'),
        ],
        { setTrackingMode: 'UNILATERAL' },
      ),
    ).toBe(180)
  })

  // @verifies REQ-1075
  it('infers unilateral tracking from left or right rows only when no mode is given', () => {
    const sets = [
      completed(1, 20, 10, 'LEFT'),
      completed(1, 20, 8, 'RIGHT'),
      completed(2, 20, 10, 'LEFT'),
    ]

    expect(volumeOf(sets)).toBe(180)
    expect(volumeOf(sets, { setTrackingMode: null })).toBe(180)
    expect(volumeOf(sets, { setTrackingMode: 'BILATERAL' })).toBe(560)
    expect(
      volumeOf([completed(1, 20, 10, 'BILATERAL'), completed(2, 20, 10)]),
    ).toBe(400)
  })

  // @verifies REQ-1076
  it('sums the volume of all exercises of a workout plan using each exercise repetition kind', () => {
    const workout = plan(
      exercise([completed(1, 20, 8, 'BILATERAL')]),
      exercise([completed(1, 30, 60, 'BILATERAL')], { repetitionKind: 'SECS' }),
      exercise([], {}),
    )

    expect(sumWorkoutPlanVolumeKg(workout)).toBe(160 + 30)
    expect(sumWorkoutPlanVolumeKg(plan())).toBe(0)
  })

  // @verifies REQ-1077
  it('lets the repetition kind of a detail set override the exercise default', () => {
    const volume = sumWorkoutDetailVolumeKg([
      {
        set_tracking_mode: null,
        repetition_kind: 'SECS',
        sets: [detailLine(1, 20, 30), detailLine(2, 10, 5, { kind: 'REPS' })],
      },
    ])

    expect(volume).toBe(20 + 50)
  })

  // @verifies REQ-1077
  it('assumes repetitions for a detail exercise without any repetition kind', () => {
    const volume = sumWorkoutDetailVolumeKg([
      {
        set_tracking_mode: null,
        repetition_kind: null,
        sets: [detailLine(1, 20, 30)],
      },
      {
        set_tracking_mode: 'UNILATERAL',
        repetition_kind: 'REPS',
        sets: [
          detailLine(1, 20, 10, { side: 'LEFT' }),
          detailLine(1, 20, 8, { side: 'RIGHT' }),
        ],
      },
    ])

    expect(volume).toBe(600 + 180)
  })
})
