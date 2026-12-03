import { describe, expect, it } from 'vitest'
import { buildCompletedSetHistoryModel } from './completed-set-history'
import type { CompletedExerciseSet } from './workout-types'

describe('completed-set-history', () => {
  // @verifies REQ-0728
  it('builds bilateral rows as Set|kg|reps', () => {
    const completedSets: CompletedExerciseSet[] = [
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 60, reps: 8 },
    ]

    const model = buildCompletedSetHistoryModel(completedSets, 'BILATERAL')

    expect(model.headerCells).toEqual(['Set', 'kg', 'reps'])
    expect(model.rows).toEqual([
      {
        setIndex: 1,
        cells: ['1', '60 kg', '8'],
        ariaLabel: 'Completed set 1: 60 kg for 8 reps',
        canDelete: true,
      },
    ])
  })

  // @verifies REQ-0729
  it('builds unilateral rows with blank right-side cells when only left exists', () => {
    const completedSets: CompletedExerciseSet[] = [
      { setIndex: 3, setSide: 'LEFT', loadValue: 24, reps: 10 },
    ]

    const model = buildCompletedSetHistoryModel(completedSets, 'UNILATERAL')

    expect(model.headerCells).toEqual([
      'Set',
      'kg (L)',
      'reps (L)',
      'kg (R)',
      'reps (R)',
    ])
    expect(model.rows).toEqual([
      {
        setIndex: 3,
        cells: ['3', '24 kg', '10', '', ''],
        ariaLabel:
          'Completed set 3: left 24 kg for 10 reps, right side pending',
        canDelete: true,
      },
    ])
  })

  // @verifies REQ-0729
  it('builds unilateral rows with both sides merged by set index while keeping bilateral layout stable', () => {
    const unilateralSets: CompletedExerciseSet[] = [
      { setIndex: 2, setSide: 'LEFT', loadValue: 22, reps: 10 },
      { setIndex: 2, setSide: 'RIGHT', loadValue: 24, reps: 9 },
    ]
    const bilateralSets: CompletedExerciseSet[] = [
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 60, reps: 8 },
    ]

    const unilateralModel = buildCompletedSetHistoryModel(
      unilateralSets,
      'UNILATERAL',
    )
    const bilateralModel = buildCompletedSetHistoryModel(
      bilateralSets,
      'BILATERAL',
    )

    expect(unilateralModel.headerCells).toEqual([
      'Set',
      'kg (L)',
      'reps (L)',
      'kg (R)',
      'reps (R)',
    ])
    expect(unilateralModel.rows).toEqual([
      {
        setIndex: 2,
        cells: ['2', '22 kg', '10', '24 kg', '9'],
        ariaLabel:
          'Completed set 2: left 22 kg for 10 reps, right 24 kg for 9 reps',
        canDelete: true,
      },
    ])

    expect(bilateralModel.headerCells).toEqual(['Set', 'kg', 'reps'])
    expect(bilateralModel.rows).toEqual([
      {
        setIndex: 1,
        cells: ['1', '60 kg', '8'],
        ariaLabel: 'Completed set 1: 60 kg for 8 reps',
        canDelete: true,
      },
    ])
  })

  // @verifies REQ-0730
  it('formats bilateral timed rows as durations', () => {
    const model = buildCompletedSetHistoryModel(
      [{ setIndex: 1, setSide: 'BILATERAL', loadValue: null, reps: 125 }],
      'BILATERAL',
      'SECS',
    )

    expect(model.headerCells).toEqual(['Set', 'kg', 'secs'])
    expect(model.rows).toEqual([
      {
        setIndex: 1,
        cells: ['1', '—', '2:05'],
        ariaLabel: 'Completed set 1: — for 2:05',
        canDelete: true,
      },
    ])
  })

  // @verifies REQ-0730
  it('formats unilateral timed rows as durations', () => {
    const model = buildCompletedSetHistoryModel(
      [
        { setIndex: 1, setSide: 'LEFT', loadValue: null, reps: 42 },
        { setIndex: 1, setSide: 'RIGHT', loadValue: null, reps: 65 },
      ],
      'UNILATERAL',
      'SECS',
    )

    expect(model.headerCells).toEqual([
      'Set',
      'kg (L)',
      'secs (L)',
      'kg (R)',
      'secs (R)',
    ])
    expect(model.rows).toEqual([
      {
        setIndex: 1,
        cells: ['1', '—', '0:42', '—', '1:05'],
        ariaLabel: 'Completed set 1: left — for 0:42, right — for 1:05',
        canDelete: true,
      },
    ])
  })

  // @verifies REQ-0725
  it('marks only the latest bilateral row as deletable', () => {
    const model = buildCompletedSetHistoryModel(
      [
        { setIndex: 1, setSide: 'BILATERAL', loadValue: 60, reps: 8 },
        { setIndex: 2, setSide: 'BILATERAL', loadValue: 65, reps: 7 },
      ],
      'BILATERAL',
    )

    expect(
      model.rows.map((row) => ({
        setIndex: row.setIndex,
        canDelete: row.canDelete,
      })),
    ).toEqual([
      { setIndex: 1, canDelete: false },
      { setIndex: 2, canDelete: true },
    ])
  })

  // @verifies REQ-0725
  it('marks only the latest unilateral row as deletable', () => {
    const model = buildCompletedSetHistoryModel(
      [
        { setIndex: 1, setSide: 'LEFT', loadValue: 20, reps: 10 },
        { setIndex: 1, setSide: 'RIGHT', loadValue: 22, reps: 9 },
        { setIndex: 2, setSide: 'LEFT', loadValue: 24, reps: 8 },
      ],
      'UNILATERAL',
    )

    expect(
      model.rows.map((row) => ({
        setIndex: row.setIndex,
        canDelete: row.canDelete,
      })),
    ).toEqual([
      { setIndex: 1, canDelete: false },
      { setIndex: 2, canDelete: true },
    ])
  })
})
