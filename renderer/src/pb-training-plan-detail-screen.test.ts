import { requireFixtureValue } from '../test-support/fixtures'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbTrainingPlanDetailScreenTag,
  registerPbTrainingPlanDetailScreen,
  type TrainingPlanDetailScreenState,
} from './pb-training-plan-detail-screen'
import type { TrainingPlanDetailResponse } from './workout-contract'

const createDetail = (
  overrides: Partial<TrainingPlanDetailResponse> = {},
): TrainingPlanDetailResponse => ({
  id: 'plan-1',
  name: 'Leg Day',
  selected_version_number: 1,
  versions: [{ version_number: 1, is_current: true }],
  selected_gym_id: null,
  is_executable: null,
  execution_status: null,
  execution_summary: null,
  exercises: [
    {
      default_guidance: { rep_min: null, rep_max: null, target_sets: null },
      training_plan_exercise_id: 'exercise-2',
      exercise_name: 'Lunge',
      exercise_position: 2,
      configured_variant_count: 1,
      executable_variant_count: null,
      execution_status: null,
      variants: [],
    },
    {
      default_guidance: { rep_min: null, rep_max: null, target_sets: null },
      training_plan_exercise_id: 'exercise-1',
      exercise_name: 'Squat',
      exercise_position: 1,
      configured_variant_count: 2,
      executable_variant_count: null,
      execution_status: null,
      variants: [],
    },
  ],
  ...overrides,
})

describe('pb-training-plan-detail-screen', () => {
  beforeEach(() => {
    registerPbTrainingPlanDetailScreen()
  })

  const createState = (
    overrides: Partial<TrainingPlanDetailScreenState> = {},
  ): TrainingPlanDetailScreenState => ({
    trainingPlanId: 'plan-1',
    selectedGymId: null,
    selectedVersionNumber: null,
    detail: createDetail(),
    gyms: [
      { id: 'gym-1', name: 'Downtown' },
      { id: 'gym-2', name: 'North' },
    ],
    isLoading: false,
    errorMessage: null,
    ...overrides,
  })

  // @verifies REQ-0884
  it('renders no-gym ordered exercise cards with configured counts and no availability UI', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)

    el.state = createState({
      detail: createDetail({
        is_executable: true,
        execution_status: 'GREEN',
        execution_summary: 'Ready in selected gym.',
        exercises: [
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-2',
            exercise_name: 'Lunge',
            exercise_position: 2,
            configured_variant_count: 1,
            executable_variant_count: 1,
            execution_status: 'GREEN',
            variants: [],
          },
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-1',
            exercise_name: 'Squat',
            exercise_position: 1,
            configured_variant_count: 2,
            executable_variant_count: 0,
            execution_status: 'RED',
            variants: [],
          },
        ],
      }),
    })

    const cards = Array.from(
      el.querySelectorAll('.training-plan-detail-exercise-card'),
    )
    expect(cards).toHaveLength(2)
    expect(cards[0]?.textContent ?? '').toContain('Squat')
    expect(cards[0]?.textContent ?? '').toContain('2 variants')
    expect(cards[1]?.textContent ?? '').toContain('Lunge')
    expect(cards[1]?.textContent ?? '').toContain('1 variant')
    expect(el.querySelector('.training-plan-detail-plan-status')).toBeNull()
    expect(el.querySelector('.training-plan-detail-exercise-status')).toBeNull()
    expect(el.querySelector('.training-plan-detail-status-dot')).toBeNull()
    expect(el.textContent ?? '').not.toContain('Plan is executable')
    expect(el.textContent ?? '').not.toContain('executable variants')
    expect(el.textContent ?? '').not.toContain('Ready in selected gym.')
  })

  // @verifies REQ-0885
  it('renders selected-gym plan status, summary, executable counts, and status tones', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)

    el.state = createState({
      selectedGymId: 'gym-1',
      detail: createDetail({
        selected_gym_id: 'gym-1',
        is_executable: false,
        execution_status: 'RED',
        execution_summary: '1 of 3 exercises has no executable variant.',
        exercises: [
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-1',
            exercise_name: 'Squat',
            exercise_position: 1,
            configured_variant_count: 2,
            executable_variant_count: 2,
            execution_status: 'GREEN',
            variants: [],
          },
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-2',
            exercise_name: 'Lunge',
            exercise_position: 2,
            configured_variant_count: 2,
            executable_variant_count: 1,
            execution_status: 'YELLOW',
            variants: [],
          },
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-3',
            exercise_name: 'Calf Raise',
            exercise_position: 3,
            configured_variant_count: 1,
            executable_variant_count: 0,
            execution_status: 'RED',
            variants: [],
          },
        ],
      }),
    })

    expect(el.textContent ?? '').toContain('Plan is not executable')
    expect(el.textContent ?? '').toContain(
      '1 of 3 exercises has no executable variant.',
    )
    expect(el.textContent ?? '').toContain('3 of 5 variants executable')
    expect(
      el.querySelector(
        '.training-plan-detail-plan-status.training-plan-detail-status--red',
      ),
    ).toBeTruthy()
    expect(
      el.querySelector('.training-plan-detail-exercise-card--green')
        ?.textContent ?? '',
    ).toContain('2 of 2 variants available')
    expect(
      el.querySelector('.training-plan-detail-exercise-card--yellow')
        ?.textContent ?? '',
    ).toContain('1 of 2 variants available')
    expect(
      el.querySelector('.training-plan-detail-exercise-card--red')
        ?.textContent ?? '',
    ).toContain('0 of 1 variants available')
    expect(el.textContent ?? '').not.toContain('Green')
    expect(el.textContent ?? '').not.toContain('Yellow')
    expect(el.textContent ?? '').not.toContain('Red')
  })

  // @verifies REQ-0886
  it('emits selected gym changes from the controlled dropdown', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const select = el.querySelector(
      '.training-plan-detail-gym-select',
    ) as HTMLSelectElement
    select.value = 'gym-2'
    select.dispatchEvent(new Event('change', { bubbles: true }))

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'select-training-plan-detail-gym',
      payload: { selectedGymId: 'gym-2' },
    })

    select.value = ''
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(requireFixtureValue(handler.mock.calls[1])[0].detail).toEqual({
      action: 'select-training-plan-detail-gym',
      payload: { selectedGymId: null },
    })
    expect(el.textContent ?? '').not.toContain('Select gym')
  })

  // @verifies REQ-0887
  it('only exposes the version selector when the plan has multiple versions', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)
    el.state = createState()

    expect(
      el.querySelector(
        '[data-select-action="select-training-plan-detail-version"]',
      ),
    ).toBeNull()
    expect(el.textContent ?? '').not.toContain('Version 1')
  })

  // @verifies REQ-0887, REQ-0888
  it('renders historical versions as gym-independent exercise snapshots', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)
    el.state = createState({
      selectedGymId: 'gym-1',
      selectedVersionNumber: 1,
      detail: createDetail({
        selected_version_number: 1,
        versions: [
          { version_number: 2, is_current: true },
          { version_number: 1, is_current: false },
        ],
        selected_gym_id: null,
        is_executable: null,
        execution_status: null,
        execution_summary: null,
        exercises: [
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'historical-exercise',
            exercise_name: 'Wide Lat Pulldown',
            exercise_position: 1,
            configured_variant_count: 1,
            executable_variant_count: null,
            execution_status: null,
            variants: [],
          },
        ],
      }),
    })

    const versionSelect = el.querySelector(
      '[data-select-action="select-training-plan-detail-version"]',
    ) as HTMLSelectElement
    expect(versionSelect.value).toBe('1')
    expect(versionSelect.textContent ?? '').toContain('Version 2 (Current)')
    expect(
      el.querySelector(
        '[data-select-action="select-training-plan-detail-gym"]',
      ),
    ).toBeNull()
    expect(el.querySelector('.training-plan-detail-plan-status')).toBeNull()
    expect(el.textContent ?? '').not.toContain('variants executable')
    expect(el.textContent ?? '').toContain('Wide Lat Pulldown')
  })

  // @verifies REQ-0887
  it('emits version selection changes', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)
    el.state = createState({
      detail: createDetail({
        selected_version_number: 2,
        versions: [
          { version_number: 2, is_current: true },
          { version_number: 1, is_current: false },
        ],
      }),
    })
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const select = el.querySelector(
      '[data-select-action="select-training-plan-detail-version"]',
    ) as HTMLSelectElement
    select.value = '1'
    select.dispatchEvent(new Event('change', { bubbles: true }))

    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'select-training-plan-detail-version',
      payload: { selectedVersionNumber: 1 },
    })
  })

  // @verifies REQ-0889
  it('emits exercise detail and back navigation actions', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const exercise = el.querySelector(
      '[data-training-plan-exercise-id="exercise-1"]',
    ) as HTMLButtonElement
    exercise.click()

    const back = el.querySelector(
      '[data-ui-action="navigate-back-from-training-plan-detail"]',
    ) as HTMLButtonElement
    back.click()

    expect(handler).toHaveBeenCalledTimes(2)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'open-training-plan-exercise-detail',
      payload: { trainingPlanExerciseId: 'exercise-1' },
    })
    expect(requireFixtureValue(handler.mock.calls[1])[0].detail).toEqual({
      action: 'navigate-back-from-training-plan-detail',
    })
  })

  // @verifies REQ-0890
  it('renders loading, error, and unavailable states', () => {
    const el = document.createElement(
      pbTrainingPlanDetailScreenTag,
    ) as HTMLElement & {
      state: TrainingPlanDetailScreenState
    }
    document.body.append(el)

    el.state = createState({ detail: null, isLoading: true })
    expect(el.textContent ?? '').toContain('Loading training plan detail...')

    el.state = createState({
      detail: null,
      errorMessage: 'Unable to load detail.',
    })
    expect(el.textContent ?? '').toContain('Unable to load detail.')

    el.state = createState({ detail: null })
    expect(el.textContent ?? '').toContain('Training plan detail unavailable.')
  })
})
