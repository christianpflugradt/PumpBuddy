import { describe, it, expect } from 'vitest'
import {
  canReopenFallbackOptionSelection,
  canStartWorkout,
  canReopenPreviousExercise,
  createInitialStartScreenState,
  getNextViewState,
  hasCompletedSets,
  hasPendingUnilateralRightSide,
  isDigitsOnly,
  isDraftModified,
  normalizeExerciseActiveSet,
  optionSelectionKey,
  setExerciseReadOnly,
  stepWithinProfileLoads,
  stepWithinProfileLoadsForInputMode,
  withCurrentSetCompleted,
  withFallbackOptionSelectionReopened,
  withFallbackOptionSelected,
  withFallbackOptionSelectionConfirmed,
  withLatestCompletedSetRemoved,
} from './workout-state'
import {
  applyActiveWorkoutResponse,
  buildBlockedStartModalState,
  buildCreateWorkoutRequest,
  buildWorkoutPlan,
  buildWorkoutPlanFromActiveWorkout,
  buildWorkoutPlanFromFreeModeActiveWorkout,
  countPersistedExercises,
  selectDefaultGymId,
  selectDefaultTrainingPlanId,
} from './workout-contract-state'
import type {
  ActiveWorkoutResponse,
  TrainingPlanExerciseVariantsResponse,
} from './workout-contract'
import type { WorkoutPlan } from './workout-types'

const basePlanSummary = { id: 'plan-1', name: 'Plan', exercise_count: 1 }

const baseOptions = (): TrainingPlanExerciseVariantsResponse => ({
  training_plan_id: 'plan-1',
  gym_id: 'gym-1',
  exercise_variants: [
    {
      id: 'opt-1',
      training_plan_exercise_id: 'tpe-1',
      exercise_name: 'Row',
      exercise_position: 1,
      variant_id: 'variant-1',
      variant_name: 'Cable',
      station_id: 'station-1',
      station_name: 'Cable 1',
      station_profile_loads_kg: [20, 25, 30],
      suggested_start_load_kg: 25,
      load_input_mode: 'TOTAL',
      set_tracking_mode: 'BILATERAL',
    },
  ],
})

const baseWorkoutPlan = (): WorkoutPlan =>
  buildWorkoutPlan(basePlanSummary, baseOptions())

describe('workout-state (core utils)', () => {
  it('creates initial start screen state', () => {
    const state = createInitialStartScreenState()
    expect(state.isLoading).toBe(true)
    expect(state.trainingPlans).toEqual([])
  })

  it('canStartWorkout returns false when loading', () => {
    const state = createInitialStartScreenState()
    expect(canStartWorkout(state)).toBe(false)
  })

  it('canStartWorkout returns true when valid', () => {
    const state = {
      ...createInitialStartScreenState(),
      isLoading: false,
      selectedTrainingPlanId: 'plan-1',
      selectedGymId: 'gym-1',
    }
    expect(canStartWorkout(state)).toBe(true)
  })

  it('canStartWorkout allows free mode without selected gym', () => {
    const state = {
      ...createInitialStartScreenState(),
      isLoading: false,
      selectedTrainingPlanId: 'plan-1',
      selectedGymId: '',
      selectedWorkoutMode: 'free-mode' as const,
      errorMessage: null,
    }

    expect(canStartWorkout(state)).toBe(true)
  })

  it('canStartWorkout returns false while blocked-start modal is open', () => {
    const state = {
      ...createInitialStartScreenState(),
      isLoading: false,
      selectedTrainingPlanId: 'plan-1',
      selectedGymId: 'gym-1',
      blockedStartModal: {
        message: 'Cannot start',
        trainingPlanName: 'Plan',
        gymName: 'Gym',
        missingExercises: [
          {
            training_plan_exercise_id: 'exercise-1',
            exercise_position: 1,
            exercise_name: 'Squat',
            reason: 'no_realizable_option_in_selected_gym',
          },
        ],
      },
    }

    expect(canStartWorkout(state)).toBe(false)
  })

  it('buildBlockedStartModalState normalizes deterministic missing exercise order', () => {
    const modalState = buildBlockedStartModalState(
      {
        status: 400,
        body: {
          details: {
            missing_exercises: [
              {
                exercise_position: 2,
                exercise_name: 'Lunge',
                reason: 'missing_option',
              },
              {
                exercise_position: 1,
                exercise_name: 'Squat',
                reason: 'missing_option',
              },
              {
                exercise_position: 2,
                exercise_name: 'Deadlift',
                reason: 'missing_option',
              },
            ],
          },
        },
      },
      'Plan',
      'Gym',
    )

    expect(
      modalState?.missingExercises.map(
        (item) => `${item.exercise_position}:${item.exercise_name}`,
      ),
    ).toEqual(['1:Squat', '2:Deadlift', '2:Lunge'])
  })

  it('getNextViewState advances exercise', () => {
    const next = getNextViewState(
      { screen: 'exercise', exerciseIndex: 0 },
      'next',
      3,
    )
    expect(next).toEqual({ screen: 'exercise', exerciseIndex: 1 })
  })

  it('getNextViewState goes to completion at end', () => {
    const next = getNextViewState(
      { screen: 'exercise', exerciseIndex: 2 },
      'next',
      3,
    )
    expect(next).toEqual({ screen: 'completion' })
  })

  it('isDigitsOnly works correctly', () => {
    expect(isDigitsOnly('123')).toBe(true)
    expect(isDigitsOnly('12a')).toBe(false)
  })

  it('hasCompletedSets detects sets', () => {
    const step = {
      completedSets: [{ setIndex: 1, loadValue: 10, reps: 10 }],
    }
    expect(hasCompletedSets(step)).toBe(true)
  })

  it('isDraftModified detects changes', () => {
    const step = {
      activeSet: { loadValue: 20, reps: 10 },
      suggestedSet: { loadValue: 10, reps: 10 },
    }
    expect(isDraftModified(step)).toBe(true)
  })

  it('selects the training plan completed longest ago by default', () => {
    const selectedId = selectDefaultTrainingPlanId([
      {
        id: 'plan-recent',
        name: 'Recent',
        exercise_count: 5,
        last_completed_at: '2026-03-20T10:00:00.000Z',
      },
      {
        id: 'plan-oldest',
        name: 'Oldest',
        exercise_count: 5,
        last_completed_at: '2026-01-04T10:00:00.000Z',
      },
      {
        id: 'plan-middle',
        name: 'Middle',
        exercise_count: 5,
        last_completed_at: '2026-02-15T10:00:00.000Z',
      },
    ])

    expect(selectedId).toBe('plan-oldest')
  })

  it('keeps first option order when oldest completion timestamps tie', () => {
    const selectedId = selectDefaultTrainingPlanId([
      {
        id: 'plan-first',
        name: 'First',
        exercise_count: 5,
        last_completed_at: '2026-01-04T10:00:00.000Z',
      },
      {
        id: 'plan-second',
        name: 'Second',
        exercise_count: 5,
        last_completed_at: '2026-01-04T10:00:00.000Z',
      },
      {
        id: 'plan-newer',
        name: 'Newer',
        exercise_count: 5,
        last_completed_at: '2026-03-20T10:00:00.000Z',
      },
    ])

    expect(selectedId).toBe('plan-first')
  })

  it('selects favorite gym as default when available', () => {
    const selectedGymId = selectDefaultGymId(
      [
        { id: 'gym-1', name: 'Downtown' },
        { id: 'gym-2', name: 'North' },
      ],
      'gym-2',
    )

    expect(selectedGymId).toBe('gym-2')
  })

  it('falls back to first gym when favorite gym is missing', () => {
    const selectedGymId = selectDefaultGymId(
      [
        { id: 'gym-1', name: 'Downtown' },
        { id: 'gym-2', name: 'North' },
      ],
      null,
    )

    expect(selectedGymId).toBe('gym-1')
  })

  it('falls back to first gym when favorite gym is unavailable', () => {
    const selectedGymId = selectDefaultGymId(
      [
        { id: 'gym-1', name: 'Downtown' },
        { id: 'gym-2', name: 'North' },
      ],
      'gym-9',
    )

    expect(selectedGymId).toBe('gym-1')
  })

  it('buildWorkoutPlan keeps first fallback option when no completion history exists', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-first',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Row',
            exercise_position: 1,
            variant_id: 'variant-a',
            variant_name: 'Cable',
            station_id: 'station-a',
            station_name: 'Cable 1',
            suggested_start_load_kg: 20,
          },
          {
            id: 'opt-second',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Row',
            exercise_position: 1,
            variant_id: 'variant-b',
            variant_name: 'Machine',
            station_id: 'station-b',
            station_name: 'Machine 1',
            suggested_start_load_kg: 25,
          },
        ],
      },
    )

    expect(plan.exercises[0]?.selectedTrainingPlanExerciseVariantId).toBe(
      'opt-first',
    )
    expect(plan.exercises[0]?.selectedStationId).toBe('station-a')
  })

  it('buildWorkoutPlan initializes SECS variants at zero seconds', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-secs',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Plank',
            exercise_position: 1,
            variant_id: 'variant-secs',
            variant_name: 'Timed Hold',
            repetition_kind: 'SECS',
            set_tracking_mode: 'UNILATERAL',
            station_id: 'station-1',
            station_name: 'Mat',
            suggested_start_load_kg: 0,
          },
        ],
      },
    )

    expect(plan.exercises[0]?.repetitionKind).toBe('SECS')
    expect(plan.exercises[0]?.suggestedSet.reps).toBe(0)
    expect(plan.exercises[0]?.activeSet.reps).toBe(0)
    expect(plan.exercises[0]?.activeSetInput.reps).toBe('0')
    expect(plan.exercises[0]?.setTrackingMode).toBe('UNILATERAL')
  })

  it('buildWorkoutPlan selects the most recent fallback option by variant+station', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-cable-old',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Chest Press',
            exercise_position: 1,
            variant_id: 'variant-cable',
            variant_name: 'Cable',
            station_id: 'station-cable',
            station_name: 'Cable Station',
            last_completed_at: '2026-03-01T08:00:00.000Z',
            suggested_start_load_kg: 15,
          },
          {
            id: 'opt-cable-new-station',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Chest Press',
            exercise_position: 1,
            variant_id: 'variant-cable',
            variant_name: 'Cable',
            station_id: 'station-cable-2',
            station_name: 'Cable Station 2',
            last_completed_at: '2026-03-21T08:00:00.000Z',
            suggested_start_load_kg: 17.5,
          },
          {
            id: 'opt-machine-middle',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Chest Press',
            exercise_position: 1,
            variant_id: 'variant-machine',
            variant_name: 'Machine',
            station_id: 'station-machine',
            station_name: 'Machine Station',
            last_completed_at: '2026-03-12T08:00:00.000Z',
            suggested_start_load_kg: 20,
          },
        ],
      },
    )

    expect(plan.exercises[0]?.selectedTrainingPlanExerciseVariantId).toBe(
      'opt-cable-new-station',
    )
    expect(plan.exercises[0]?.selectedVariantId).toBe('variant-cable')
    expect(plan.exercises[0]?.selectedStationId).toBe('station-cable-2')
  })

  it('buildWorkoutPlan keeps first-order tie break when fallback recency is equal', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-first',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Lat Pull',
            exercise_position: 1,
            variant_id: 'variant-a',
            variant_name: 'Wide Grip',
            station_id: 'station-a',
            station_name: 'Pulldown A',
            last_completed_at: '2026-03-20T10:00:00.000Z',
            suggested_start_load_kg: 40,
          },
          {
            id: 'opt-second',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Lat Pull',
            exercise_position: 1,
            variant_id: 'variant-b',
            variant_name: 'Neutral Grip',
            station_id: 'station-b',
            station_name: 'Pulldown B',
            last_completed_at: '2026-03-20T10:00:00.000Z',
            suggested_start_load_kg: 42.5,
          },
        ],
      },
    )

    expect(plan.exercises[0]?.selectedTrainingPlanExerciseVariantId).toBe(
      'opt-first',
    )
    expect(plan.exercises[0]?.selectedStationId).toBe('station-a')
  })

  it('rejects configured-gym plans when exercises are missing realizable exercise_variants', () => {
    expect(() =>
      buildWorkoutPlan(
        { id: 'plan-1', name: 'Plan', exercise_count: 2 },
        {
          training_plan_id: 'plan-1',
          gym_id: 'gym-1',
          exercise_variants: [
            {
              id: 'opt-a',
              training_plan_exercise_id: 'tpe-1',
              exercise_name: 'Row',
              exercise_position: 1,
              variant_id: 'variant-a',
              variant_name: 'Cable',
              station_id: 'station-a',
              station_name: 'Cable 1',
            },
          ],
        },
      ),
    ).toThrow(/workout start is blocked/iu)
  })

  it('builds option selection keys with empty station fallback', () => {
    expect(optionSelectionKey({ id: 'opt-a', station_id: null })).toBe(
      'opt-a::',
    )
  })

  it('steps profile loads for exact and in-between values', () => {
    expect(stepWithinProfileLoads([20, 25, 30], 25, 'decrease')).toBe(20)
    expect(stepWithinProfileLoads([20, 25, 30], 25, 'increase')).toBe(30)
    expect(stepWithinProfileLoads([20, 25, 30], 26, 'decrease')).toBe(25)
    expect(stepWithinProfileLoads([20, 25, 30], 26, 'increase')).toBe(30)
  })

  it('returns null for invalid profile stepping inputs', () => {
    expect(stepWithinProfileLoads([], 20, 'increase')).toBeNull()
    expect(stepWithinProfileLoads([20, 30], Number.NaN, 'increase')).toBeNull()
    expect(
      stepWithinProfileLoadsForInputMode([20, 30], 20, 'PER_SIDE', 'decrease'),
    ).toBe(20)
  })

  it('does not switch fallback option after set completion', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.completedSets = [{ setIndex: 1, reps: 8, loadValue: 25 }]

    const next = withFallbackOptionSelected(plan, 0, 'opt-1::station-1')

    expect(next.exercises[0]?.selectedTrainingPlanExerciseVariantId).toBe(
      'opt-1',
    )
    expect(next.exercises[0]?.completedSets).toHaveLength(1)
  })

  it('applies selected option set_tracking_mode when switching fallback option', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-bilateral',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Lunge',
            exercise_position: 1,
            variant_id: 'variant-bilateral',
            variant_name: 'Machine',
            set_tracking_mode: 'BILATERAL',
            station_id: 'station-a',
            station_name: 'A',
          },
          {
            id: 'opt-unilateral',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Lunge',
            exercise_position: 1,
            variant_id: 'variant-unilateral',
            variant_name: 'Cable',
            set_tracking_mode: 'UNILATERAL',
            station_id: 'station-b',
            station_name: 'B',
          },
        ],
      },
    )

    const next = withFallbackOptionSelected(
      plan,
      0,
      'opt-unilateral::station-b',
    )
    expect(next.exercises[0]?.setTrackingMode).toBe('UNILATERAL')
    expect(next.exercises[0]?.currentSetSide).toBe('LEFT')
  })

  it('keeps fallback confirmation unchanged when no selected option exists', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.fallbackOptions = [
      {
        ...plan.exercises[0]!.fallbackOptions[0]!,
        id: 'opt-a',
      },
      {
        ...plan.exercises[0]!.fallbackOptions[0]!,
        id: 'opt-b',
      },
    ]
    plan.exercises[0]!.selectedTrainingPlanExerciseVariantId = null
    plan.exercises[0]!.isFallbackOptionConfirmed = false

    const next = withFallbackOptionSelectionConfirmed(plan, 0)

    expect(next.exercises[0]?.isFallbackOptionConfirmed).toBe(false)
  })

  it('tracks unilateral set completion side progression', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.setTrackingMode = 'UNILATERAL'
    plan.exercises[0]!.currentSetIndex = 2
    plan.exercises[0]!.currentSetSide = 'LEFT'

    const afterLeft = withCurrentSetCompleted(plan, 0)
    expect(
      afterLeft.exercises[0]?.completedSets[
        afterLeft.exercises[0]!.completedSets.length - 1
      ],
    ).toMatchObject({
      setIndex: 2,
      setSide: 'LEFT',
    })
    expect(afterLeft.exercises[0]?.currentSetIndex).toBe(2)
    expect(afterLeft.exercises[0]?.currentSetSide).toBe('RIGHT')

    const afterRight = withCurrentSetCompleted(afterLeft, 0)
    expect(
      afterRight.exercises[0]?.completedSets[
        afterRight.exercises[0]!.completedSets.length - 1
      ],
    ).toMatchObject({
      setIndex: 2,
      setSide: 'RIGHT',
    })
    expect(afterRight.exercises[0]?.currentSetIndex).toBe(3)
    expect(afterRight.exercises[0]?.currentSetSide).toBe('LEFT')
  })

  it('detects unilateral left-only progress while the right side is pending', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.setTrackingMode = 'UNILATERAL'
    plan.exercises[0]!.currentSetIndex = 2
    plan.exercises[0]!.currentSetSide = 'RIGHT'
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'LEFT', loadValue: 20, reps: 10 },
      { setIndex: 1, setSide: 'RIGHT', loadValue: 20, reps: 10 },
      { setIndex: 2, setSide: 'LEFT', loadValue: 24, reps: 8 },
    ]

    expect(hasPendingUnilateralRightSide(plan.exercises[0]!)).toBe(true)
  })

  it('does not treat complete unilateral pairs or bilateral rows as pending right', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.setTrackingMode = 'UNILATERAL'
    plan.exercises[0]!.currentSetIndex = 2
    plan.exercises[0]!.currentSetSide = 'LEFT'
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'LEFT', loadValue: 20, reps: 10 },
      { setIndex: 1, setSide: 'RIGHT', loadValue: 20, reps: 10 },
    ]

    expect(hasPendingUnilateralRightSide(plan.exercises[0]!)).toBe(false)

    plan.exercises[0]!.setTrackingMode = 'BILATERAL'
    plan.exercises[0]!.currentSetSide = 'BILATERAL'
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
    ]

    expect(hasPendingUnilateralRightSide(plan.exercises[0]!)).toBe(false)
  })

  it('withLatestCompletedSetRemoved removes only latest bilateral set', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.setTrackingMode = 'BILATERAL'
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
      { setIndex: 2, setSide: 'BILATERAL', loadValue: 25, reps: 8 },
    ]

    const next = withLatestCompletedSetRemoved(plan, 0)

    expect(next.exercises[0]?.completedSets).toEqual([
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
    ])
  })

  it('withLatestCompletedSetRemoved removes latest unilateral row by set index', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.setTrackingMode = 'UNILATERAL'
    plan.exercises[0]!.currentSetIndex = 2
    plan.exercises[0]!.currentSetSide = 'RIGHT'
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'LEFT', loadValue: 20, reps: 10 },
      { setIndex: 1, setSide: 'RIGHT', loadValue: 22, reps: 9 },
      { setIndex: 2, setSide: 'LEFT', loadValue: 24, reps: 8 },
    ]

    const next = withLatestCompletedSetRemoved(plan, 0)

    expect(next.exercises[0]?.completedSets).toEqual([
      { setIndex: 1, setSide: 'LEFT', loadValue: 20, reps: 10 },
      { setIndex: 1, setSide: 'RIGHT', loadValue: 22, reps: 9 },
    ])
    expect(next.exercises[0]?.currentSetIndex).toBe(2)
    expect(next.exercises[0]?.currentSetSide).toBe('LEFT')
  })

  it('withLatestCompletedSetRemoved resets unilateral progress to the first left side when no sets remain', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.setTrackingMode = 'UNILATERAL'
    plan.exercises[0]!.currentSetIndex = 1
    plan.exercises[0]!.currentSetSide = 'RIGHT'
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'LEFT', loadValue: 20, reps: 10 },
    ]

    const next = withLatestCompletedSetRemoved(plan, 0)

    expect(next.exercises[0]?.completedSets).toEqual([])
    expect(next.exercises[0]?.currentSetIndex).toBe(1)
    expect(next.exercises[0]?.currentSetSide).toBe('LEFT')
  })

  it('withFallbackOptionSelectionReopened reopens a confirmed multi-option selection without clearing it', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.fallbackOptions = [
      {
        id: 'opt-1',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Row',
        exercise_position: 1,
        variant_id: 'variant-1',
        variant_name: 'Cable 1',
        station_id: 'station-a',
        station_name: 'Cable A',
      },
      {
        id: 'opt-2',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Row',
        exercise_position: 1,
        variant_id: 'variant-2',
        variant_name: 'Cable 2',
        station_id: 'station-b',
        station_name: 'Cable B',
      },
    ]
    plan.exercises[0]!.selectedTrainingPlanExerciseVariantId = 'opt-1'
    plan.exercises[0]!.selectedVariantId = 'variant-1'
    plan.exercises[0]!.selectedStationId = 'station-a'
    plan.exercises[0]!.isFallbackOptionConfirmed = true
    plan.exercises[0]!.isSecsTimerRunning = true

    const next = withFallbackOptionSelectionReopened(plan, 0)

    expect(next.exercises[0]?.isFallbackOptionConfirmed).toBe(false)
    expect(next.exercises[0]?.selectedTrainingPlanExerciseVariantId).toBe(
      'opt-1',
    )
    expect(next.exercises[0]?.selectedStationId).toBe('station-a')
    expect(next.exercises[0]?.isSecsTimerRunning).toBe(false)
  })

  it('withFallbackOptionSelectionReopened keeps confirmed selection locked when sets remain', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.fallbackOptions = [
      {
        id: 'opt-1',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Row',
        exercise_position: 1,
        variant_id: 'variant-1',
        variant_name: 'Cable 1',
        station_id: 'station-a',
        station_name: 'Cable A',
      },
      {
        id: 'opt-2',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Row',
        exercise_position: 1,
        variant_id: 'variant-2',
        variant_name: 'Cable 2',
        station_id: 'station-b',
        station_name: 'Cable B',
      },
    ]
    plan.exercises[0]!.selectedTrainingPlanExerciseVariantId = 'opt-1'
    plan.exercises[0]!.selectedVariantId = 'variant-1'
    plan.exercises[0]!.selectedStationId = 'station-a'
    plan.exercises[0]!.isFallbackOptionConfirmed = true
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
    ]

    const next = withFallbackOptionSelectionReopened(plan, 0)

    expect(next.exercises[0]?.isFallbackOptionConfirmed).toBe(true)
    expect(next.exercises[0]?.completedSets).toEqual([
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
    ])
  })

  it('deleting the only recorded set re-enables fallback selection reopening', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.fallbackOptions = [
      {
        id: 'opt-1',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Row',
        exercise_position: 1,
        variant_id: 'variant-1',
        variant_name: 'Cable 1',
        station_id: 'station-a',
        station_name: 'Cable A',
      },
      {
        id: 'opt-2',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Row',
        exercise_position: 1,
        variant_id: 'variant-2',
        variant_name: 'Cable 2',
        station_id: 'station-b',
        station_name: 'Cable B',
      },
    ]
    plan.exercises[0]!.selectedTrainingPlanExerciseVariantId = 'opt-1'
    plan.exercises[0]!.selectedVariantId = 'variant-1'
    plan.exercises[0]!.selectedStationId = 'station-a'
    plan.exercises[0]!.isFallbackOptionConfirmed = true
    plan.exercises[0]!.completedSets = [
      { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
    ]

    const next = withLatestCompletedSetRemoved(plan, 0)

    expect(next.exercises[0]?.completedSets).toEqual([])
    expect(canReopenFallbackOptionSelection(next.exercises[0]!)).toBe(true)
  })

  it('canReopenPreviousExercise is true when current exercise is untouched and previous has sets', () => {
    const plan: WorkoutPlan = {
      id: 'plan-1',
      name: 'Plan',
      exercises: [
        {
          trainingPlanExerciseId: 'tpe-1',
          name: 'Row',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          isFallbackOptionConfirmed: true,
          skippedAt: null,
          suggestedSet: { loadValue: 20, reps: 10 },
          activeSet: { loadValue: 20, reps: 10 },
          activeSetInput: { loadValue: '20', reps: '10' },
          completedSets: [
            { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
          ],
          isReadOnly: true,
          isSecsTimerRunning: false,
        },
        {
          trainingPlanExerciseId: 'tpe-2',
          name: 'Press',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          isFallbackOptionConfirmed: true,
          skippedAt: null,
          suggestedSet: { loadValue: 25, reps: 8 },
          activeSet: { loadValue: 25, reps: 8 },
          activeSetInput: { loadValue: '25', reps: '8' },
          completedSets: [],
          isReadOnly: false,
          isSecsTimerRunning: false,
        },
      ],
    }

    expect(canReopenPreviousExercise(plan, 1)).toBe(true)
  })

  it('canReopenPreviousExercise treats missing current skippedAt the same as null', () => {
    const plan: WorkoutPlan = {
      id: 'plan-1',
      name: 'Plan',
      exercises: [
        {
          trainingPlanExerciseId: 'tpe-1',
          name: 'Split Squat',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          setTrackingMode: 'UNILATERAL',
          isFallbackOptionConfirmed: true,
          skippedAt: null,
          suggestedSet: { loadValue: 25, reps: 10 },
          activeSet: { loadValue: 25, reps: 10 },
          activeSetInput: { loadValue: '25', reps: '10' },
          completedSets: [
            { setIndex: 1, setSide: 'LEFT', loadValue: 25, reps: 10 },
          ],
          currentSetIndex: 1,
          currentSetSide: 'RIGHT',
          isReadOnly: true,
          isSecsTimerRunning: false,
        },
        {
          trainingPlanExerciseId: 'tpe-2',
          name: 'Nordic Curl',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          isFallbackOptionConfirmed: true,
          skippedAt: undefined as unknown as null,
          suggestedSet: { loadValue: 0, reps: 6 },
          activeSet: { loadValue: 0, reps: 6 },
          activeSetInput: { loadValue: '0', reps: '6' },
          completedSets: [],
          isReadOnly: false,
          isSecsTimerRunning: false,
        },
      ],
    }

    expect(canReopenPreviousExercise(plan, 1)).toBe(true)
  })

  it('canReopenPreviousExercise is true when current exercise is untouched and previous was skipped', () => {
    const plan: WorkoutPlan = {
      id: 'plan-1',
      name: 'Plan',
      exercises: [
        {
          trainingPlanExerciseId: 'tpe-1',
          name: 'Row',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          isFallbackOptionConfirmed: true,
          skippedAt: '2026-02-01T09:10:00Z',
          suggestedSet: { loadValue: 20, reps: 10 },
          activeSet: { loadValue: 20, reps: 10 },
          activeSetInput: { loadValue: '20', reps: '10' },
          completedSets: [],
          isReadOnly: true,
          isSecsTimerRunning: false,
        },
        {
          trainingPlanExerciseId: 'tpe-2',
          name: 'Press',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          isFallbackOptionConfirmed: true,
          skippedAt: null,
          suggestedSet: { loadValue: 25, reps: 8 },
          activeSet: { loadValue: 25, reps: 8 },
          activeSetInput: { loadValue: '25', reps: '8' },
          completedSets: [],
          isReadOnly: false,
          isSecsTimerRunning: false,
        },
      ],
    }

    expect(canReopenPreviousExercise(plan, 1)).toBe(true)
  })

  it('canReopenPreviousExercise is false once the current exercise has recorded sets', () => {
    const plan: WorkoutPlan = {
      id: 'plan-1',
      name: 'Plan',
      exercises: [
        {
          trainingPlanExerciseId: 'tpe-1',
          name: 'Row',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          isFallbackOptionConfirmed: true,
          skippedAt: null,
          suggestedSet: { loadValue: 20, reps: 10 },
          activeSet: { loadValue: 20, reps: 10 },
          activeSetInput: { loadValue: '20', reps: '10' },
          completedSets: [
            { setIndex: 1, setSide: 'BILATERAL', loadValue: 20, reps: 10 },
          ],
          isReadOnly: true,
          isSecsTimerRunning: false,
        },
        {
          trainingPlanExerciseId: 'tpe-2',
          name: 'Press',
          fallbackOptions: [],
          selectedTrainingPlanExerciseVariantId: null,
          selectedVariantId: null,
          selectedStationId: null,
          selectedStationProfileLoadsKg: [],
          repetitionKind: 'REPS',
          isFallbackOptionConfirmed: true,
          skippedAt: null,
          suggestedSet: { loadValue: 25, reps: 8 },
          activeSet: { loadValue: 25, reps: 8 },
          activeSetInput: { loadValue: '25', reps: '8' },
          completedSets: [
            { setIndex: 1, setSide: 'BILATERAL', loadValue: 25, reps: 8 },
          ],
          isReadOnly: false,
          isSecsTimerRunning: false,
        },
      ],
    }

    expect(canReopenPreviousExercise(plan, 1)).toBe(false)
  })

  it('resets active SECS value to zero after completing a set', () => {
    const plan = baseWorkoutPlan()
    const exercise = plan.exercises[0]!
    exercise.repetitionKind = 'SECS'
    exercise.activeSet.reps = 42
    exercise.activeSetInput.reps = '42'

    const next = withCurrentSetCompleted(plan, 0)

    expect(next.exercises[0]?.completedSets[0]?.reps).toBe(42)
    expect(next.exercises[0]?.activeSet.reps).toBe(0)
    expect(next.exercises[0]?.activeSetInput.reps).toBe('0')
  })

  it('buildCreateWorkoutRequest omits load for stationless selected option', () => {
    const plan = baseWorkoutPlan()
    plan.exercises[0]!.selectedTrainingPlanExerciseVariantId = 'opt-stationless'
    plan.exercises[0]!.selectedStationId = null
    plan.exercises[0]!.activeSet.loadValue = 50

    const payload = buildCreateWorkoutRequest(
      plan,
      'gym-1',
      '2026-04-03T10:00:00.000Z',
    )

    expect(payload.exercises[0]?.set.load_value).toBeNull()
  })

  it('hydrates SECS completed set history from repetition_value', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-secs',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Plank',
            exercise_position: 1,
            variant_id: 'variant-secs',
            variant_name: 'Timed Hold',
            repetition_kind: 'SECS',
            station_id: 'station-1',
            station_name: 'Mat',
          },
        ],
      },
    )

    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: 'gym-1',
        gym_name: 'Gym',
        started_at: '2026-04-03T09:00:00.000Z',
        updated_at: '2026-04-03T09:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Plank',
            selected_training_plan_exercise_variant_id: 'opt-secs',
            selected_variant_id: 'variant-secs',
            selected_variant_name: 'Timed Hold',
            selected_station_id: 'station-1',
            selected_station_name: 'Mat',
            completed_sets: [
              {
                set_index: 1,
                set_side: 'BILATERAL',
                load_value: 0,
                repetition_kind: 'SECS',
                repetition_value: 125,
              },
            ],
            suggested_set: {
              set_index: 2,
              set_side: 'BILATERAL',
              load_value: 0,
              repetition_kind: 'SECS',
              repetition_value: 0,
            },
          },
        ],
      },
    }

    const applied = applyActiveWorkoutResponse(plan, response)
    expect(applied.exercises[0]?.completedSets[0]?.reps).toBe(125)
  })

  it('initializes first-set SECS active input at zero while retaining prior suggestion', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-secs',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Plank',
            exercise_position: 1,
            variant_id: 'variant-secs',
            variant_name: 'Timed Hold',
            repetition_kind: 'SECS',
            station_id: null,
            station_name: 'Bodyweight',
          },
        ],
      },
    )

    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: 'gym-1',
        gym_name: 'Gym',
        started_at: '2026-04-03T09:00:00.000Z',
        updated_at: '2026-04-03T09:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Plank',
            selected_training_plan_exercise_variant_id: 'opt-secs',
            selected_variant_id: 'variant-secs',
            selected_variant_name: 'Timed Hold',
            selected_station_id: null,
            selected_station_name: 'Bodyweight',
            completed_sets: [],
            suggested_set: {
              set_index: 1,
              set_side: 'BILATERAL',
              load_value: null,
              repetition_kind: 'SECS',
              repetition_value: 75,
            },
          },
        ],
      },
    }

    const applied = applyActiveWorkoutResponse(plan, response)
    expect(applied.exercises[0]?.suggestedSet.reps).toBe(75)
    expect(applied.exercises[0]?.activeSet.reps).toBe(0)
    expect(applied.exercises[0]?.activeSetInput.reps).toBe('0')
  })

  it('keeps non-first-set SECS active input aligned with hydrated suggestion', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-secs',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Plank',
            exercise_position: 1,
            variant_id: 'variant-secs',
            variant_name: 'Timed Hold',
            repetition_kind: 'SECS',
            station_id: 'station-1',
            station_name: 'Mat',
          },
        ],
      },
    )

    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: 'gym-1',
        gym_name: 'Gym',
        started_at: '2026-04-03T09:00:00.000Z',
        updated_at: '2026-04-03T09:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Plank',
            selected_training_plan_exercise_variant_id: 'opt-secs',
            selected_variant_id: 'variant-secs',
            selected_variant_name: 'Timed Hold',
            selected_station_id: 'station-1',
            selected_station_name: 'Mat',
            completed_sets: [
              {
                set_index: 1,
                set_side: 'BILATERAL',
                load_value: 0,
                repetition_kind: 'SECS',
                repetition_value: 30,
              },
            ],
            suggested_set: {
              set_index: 2,
              set_side: 'BILATERAL',
              load_value: 0,
              repetition_kind: 'SECS',
              repetition_value: 90,
            },
          },
        ],
      },
    }

    const applied = applyActiveWorkoutResponse(plan, response)
    expect(applied.exercises[0]?.activeSet.reps).toBe(90)
    expect(applied.exercises[0]?.activeSetInput.reps).toBe('90')
  })

  it('applies persisted exercise fallback when exact station match is missing', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-a',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Row',
            exercise_position: 1,
            variant_id: 'variant-a',
            variant_name: 'Cable',
            station_id: 'station-a',
            station_name: 'Cable A',
            station_profile_loads_kg: [20, 25],
          },
          {
            id: 'opt-a',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Row',
            exercise_position: 1,
            variant_id: 'variant-a',
            variant_name: 'Cable',
            station_id: 'station-b',
            station_name: 'Cable B',
            station_profile_loads_kg: [30, 35],
          },
        ],
      },
    )

    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: 'gym-1',
        gym_name: 'Gym',
        started_at: '2026-04-03T09:00:00.000Z',
        updated_at: '2026-04-03T09:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Row',
            selected_training_plan_exercise_variant_id: 'opt-a',
            selected_variant_id: 'variant-a',
            selected_variant_name: 'Cable',
            selected_station_id: 'unknown-station',
            selected_station_name: 'Unknown',
            completed_sets: [],
            suggested_set: { repetition_value: 10, load_value: 25 },
          },
        ],
      },
    }

    const applied = applyActiveWorkoutResponse(plan, response)
    expect(applied.exercises[0]?.selectedTrainingPlanExerciseVariantId).toBe(
      'opt-a',
    )
    expect(applied.exercises[0]?.selectedStationId).toBe('unknown-station')
    expect(applied.exercises[0]?.selectedStationProfileLoadsKg).toEqual([
      20, 25,
    ])
  })

  it('restores multi-option fallback confirmation when resumed exercise already has persisted sets', () => {
    const optionsResponse: TrainingPlanExerciseVariantsResponse = {
      training_plan_id: 'plan-1',
      gym_id: 'gym-1',
      exercise_variants: [
        {
          id: 'opt-left',
          training_plan_exercise_id: 'tpe-1',
          exercise_name: 'Pallof Press',
          exercise_position: 1,
          variant_id: 'variant-pallof',
          variant_name: 'Pallof Press',
          station_id: 'station-left',
          station_name: 'Left Cable Tower',
          station_profile_loads_kg: [5, 7.5, 10],
        },
        {
          id: 'opt-right',
          training_plan_exercise_id: 'tpe-1',
          exercise_name: 'Pallof Press',
          exercise_position: 1,
          variant_id: 'variant-pallof',
          variant_name: 'Pallof Press',
          station_id: 'station-right',
          station_name: 'Right Cable Tower',
          station_profile_loads_kg: [5, 7.5, 10],
        },
      ],
    }

    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: 'gym-1',
        gym_name: 'Gym',
        started_at: '2026-05-14T12:00:00.000Z',
        updated_at: '2026-05-14T12:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Pallof Press',
            selected_training_plan_exercise_variant_id: 'opt-left',
            selected_variant_id: 'variant-pallof',
            selected_variant_name: 'Pallof Press',
            selected_station_id: 'station-left',
            selected_station_name: 'Left Cable Tower',
            skipped_at: null,
            completed_sets: [
              {
                set_index: 1,
                set_side: 'BILATERAL',
                load_value: 7.5,
                repetition_kind: 'REPS',
                repetition_value: 12,
              },
            ],
            suggested_set: {
              set_index: 2,
              set_side: 'BILATERAL',
              load_value: 7.5,
              repetition_kind: 'REPS',
              repetition_value: 12,
            },
          },
        ],
      },
    }

    const hydrated = buildWorkoutPlanFromActiveWorkout(
      response,
      optionsResponse,
    )

    expect(hydrated.exercises[0]?.isFallbackOptionConfirmed).toBe(true)
    expect(hydrated.exercises[0]?.completedSets).toHaveLength(1)
    expect(hydrated.exercises[0]?.selectedStationId).toBe('station-left')
  })

  it('normalizes active set inputs with stationless and rep bounds', () => {
    const plan = baseWorkoutPlan()
    const exercise = plan.exercises[0]!
    exercise.selectedTrainingPlanExerciseVariantId = 'opt-1'
    exercise.selectedStationId = null
    exercise.activeSet.loadValue = 20
    exercise.activeSet.reps = 8
    exercise.activeSetInput = { loadValue: '40', reps: '0' }

    normalizeExerciseActiveSet(exercise, 'configured-gym')

    expect(exercise.activeSet.loadValue).toBeNull()
    expect(exercise.activeSet.reps).toBe(1)
    expect(exercise.activeSetInput.reps).toBe('1')
  })

  it('buildWorkoutPlanFromFreeModeActiveWorkout infers unilateral side and counts persisted', () => {
    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: null,
        gym_name: null,
        started_at: '2026-04-03T09:00:00.000Z',
        updated_at: '2026-04-03T09:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Lunge',
            selected_training_plan_exercise_variant_id: null,
            selected_variant_id: null,
            selected_variant_name: null,
            selected_station_id: null,
            selected_station_name: null,
            set_tracking_mode: 'UNILATERAL',
            skipped_at: null,
            completed_sets: [
              {
                set_index: 1,
                set_side: 'LEFT',
                load_value: 20,
                repetition_value: 8,
              },
            ],
            suggested_set: {
              set_index: 1,
              set_side: 'RIGHT',
              load_value: 20,
              repetition_value: 8,
            },
          },
        ],
      },
    }

    const plan = buildWorkoutPlanFromFreeModeActiveWorkout(response)

    expect(plan.exercises[0]?.setTrackingMode).toBe('UNILATERAL')
    expect(plan.exercises[0]?.repetitionKind).toBe('REPS')
    expect(plan.exercises[0]?.currentSetSide).toBe('RIGHT')
    expect(countPersistedExercises(response)).toBe(1)
  })

  it('normalizes omitted skipped_at fields from active workout responses to null', () => {
    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: null,
        gym_name: null,
        started_at: '2026-04-03T09:00:00.000Z',
        updated_at: '2026-04-03T09:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Lunge',
            selected_training_plan_exercise_variant_id: null,
            selected_variant_id: null,
            selected_variant_name: null,
            selected_station_id: null,
            selected_station_name: null,
            set_tracking_mode: 'BILATERAL',
            completed_sets: [],
            suggested_set: {
              set_index: 1,
              set_side: 'BILATERAL',
              load_value: null,
              repetition_kind: 'REPS',
              repetition_value: 8,
            },
          },
        ],
      },
    }

    const plan = buildWorkoutPlanFromFreeModeActiveWorkout(response)

    expect(plan.exercises[0]?.skippedAt).toBeNull()
  })

  it('hydrates repetition kind from active workout suggested_set semantics', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 1 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-a',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Row',
            exercise_position: 1,
            variant_id: 'variant-a',
            variant_name: 'Cable',
            repetition_kind: 'REPS',
            set_tracking_mode: 'BILATERAL',
            station_id: 'station-a',
            station_name: 'Cable A',
          },
        ],
      },
    )

    const response: ActiveWorkoutResponse = {
      workout: {
        id: 'active-1',
        training_plan_id: 'plan-1',
        training_plan_name: 'Plan',
        gym_id: 'gym-1',
        gym_name: 'Gym',
        started_at: '2026-04-03T09:00:00.000Z',
        updated_at: '2026-04-03T09:05:00.000Z',
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            exercise_name: 'Row',
            selected_training_plan_exercise_variant_id: 'opt-a',
            selected_variant_id: 'variant-a',
            selected_variant_name: 'Cable',
            selected_station_id: 'station-a',
            selected_station_name: 'Cable A',
            set_tracking_mode: 'BILATERAL',
            completed_sets: [],
            suggested_set: {
              set_index: 1,
              set_side: 'BILATERAL',
              load_value: 25,
              repetition_kind: 'SECS',
              repetition_value: 20,
            },
          },
        ],
      },
    }

    const hydrated = applyActiveWorkoutResponse(plan, response)

    expect(hydrated.exercises[0]?.repetitionKind).toBe('SECS')
    expect(hydrated.exercises[0]?.activeSet.reps).toBe(0)
  })

  it('sets exercise read-only without mutating other exercises', () => {
    const plan = buildWorkoutPlan(
      { id: 'plan-1', name: 'Plan', exercise_count: 2 },
      {
        training_plan_id: 'plan-1',
        gym_id: 'gym-1',
        exercise_variants: [
          {
            id: 'opt-a',
            training_plan_exercise_id: 'tpe-1',
            exercise_name: 'Row',
            exercise_position: 1,
            variant_id: 'variant-a',
            variant_name: 'Cable',
            station_id: 'station-a',
            station_name: 'Cable A',
          },
          {
            id: 'opt-b',
            training_plan_exercise_id: 'tpe-2',
            exercise_name: 'Press',
            exercise_position: 2,
            variant_id: 'variant-b',
            variant_name: 'Machine',
            station_id: 'station-b',
            station_name: 'Machine B',
          },
        ],
      },
    )

    const next = setExerciseReadOnly(plan, 1, true)
    expect(next.exercises[1]?.isReadOnly).toBe(true)
    expect(next.exercises[0]?.isReadOnly).toBe(false)
  })
})
