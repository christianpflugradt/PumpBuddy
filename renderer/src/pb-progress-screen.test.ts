import { requireFixtureValue } from '../test-support/fixtures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbProgressScreenTag,
  registerPbProgressScreen,
  type ProgressScreenState,
} from './pb-progress-screen'
import type {
  WorkoutProgressEntry,
  WorkoutProgressStatus,
  WorkoutProgressTone,
} from './workout-contract'

describe('pb-progress-screen', () => {
  const originalTimeZone = process.env.TZ

  beforeEach(() => {
    process.env.TZ = originalTimeZone
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-19T12:00:00.000Z'))
    registerPbProgressScreen()
  })

  afterEach(() => {
    process.env.TZ = originalTimeZone
    vi.useRealTimers()
  })

  const createState = (): ProgressScreenState => ({
    workouts: [
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        completed_at: '2026-04-18T10:45:00.000Z',
        workout_progress: 1.08,
        workout_progress_status: 'AVAILABLE',
        progress_tone: 'GREEN',
      },
      {
        id: 'workout-2',
        training_plan_name: 'Push Day',
        completed_at: '2026-04-15T10:45:00.000Z',
        workout_progress: 1.0,
        workout_progress_status: 'AVAILABLE',
        progress_tone: 'YELLOW',
      },
      {
        id: 'workout-3',
        training_plan_name: 'Pull Day',
        completed_at: '2026-04-12T10:45:00.000Z',
        workout_progress: 0.9,
        workout_progress_status: 'AVAILABLE',
        progress_tone: 'RED',
      },
    ],
    isLoading: false,
    errorMessage: null,
    selectedWorkoutId: null,
  })

  // @verifies REQ-0822, REQ-0824, REQ-0898
  it('renders progress sections and trend subtitle', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = createState()

    expect(el.textContent ?? '').toContain('Progress')
    expect(el.textContent ?? '').toContain('Performance Trend')
    expect(el.textContent ?? '').toContain('Based on 3 workouts with data')
    expect(el.textContent ?? '').toContain('Recent Activity')
    expect(el.querySelectorAll('.progress-heatmap-cell')).toHaveLength(30)
    expect(el.textContent ?? '').toContain('Irregular')
  })

  // @verifies REQ-0824
  it('labels the newest empty heatmap tile as today without changing the heatmap size', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = createState()

    const heatmapCells = Array.from(
      el.querySelectorAll('.progress-heatmap > .progress-heatmap-cell'),
    )
    const newestCell = heatmapCells.at(-1) as HTMLElement | undefined

    expect(heatmapCells).toHaveLength(30)
    expect(newestCell?.getAttribute('data-workout-id')).toBeNull()
    expect(
      newestCell
        ?.querySelector('.progress-heatmap-cell-label--today')
        ?.textContent?.trim(),
    ).toBe('Today')
  })

  // @verifies REQ-0824
  it('renders compact date labels on every workout heatmap tile', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'workout-green',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-18T10:45:00.000Z',
          workout_progress: 1.08,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'workout-yellow',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-17T10:45:00.000Z',
          workout_progress: 1.0,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'workout-red',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-16T10:45:00.000Z',
          workout_progress: 0.9,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'RED',
        },
        {
          id: 'workout-gray',
          training_plan_name: 'Technique Day',
          completed_at: '2026-04-15T10:45:00.000Z',
          workout_progress: null,
          workout_progress_status: 'NOT_ENOUGH_DATA',
          progress_tone: 'GRAY',
        },
      ],
      isLoading: false,
      errorMessage: null,
      selectedWorkoutId: null,
    }

    const greenCell = el.querySelector(
      '[data-workout-id="workout-green"]',
    ) as HTMLElement | null
    const yellowCell = el.querySelector(
      '[data-workout-id="workout-yellow"]',
    ) as HTMLElement | null
    const redCell = el.querySelector(
      '[data-workout-id="workout-red"]',
    ) as HTMLElement | null
    const grayCell = el.querySelector(
      '[data-workout-id="workout-gray"]',
    ) as HTMLElement | null

    expect(
      greenCell
        ?.querySelector('.progress-heatmap-cell-label--date')
        ?.textContent?.trim(),
    ).toBe('4/18')
    expect(
      yellowCell
        ?.querySelector('.progress-heatmap-cell-label--date')
        ?.textContent?.trim(),
    ).toBe('4/17')
    expect(
      redCell
        ?.querySelector('.progress-heatmap-cell-label--date')
        ?.textContent?.trim(),
    ).toBe('4/16')
    const grayDateLabel = grayCell?.querySelector(
      '.progress-heatmap-cell-label--date',
    )
    expect(grayDateLabel?.textContent?.trim()).toBe('4/15')
    expect(
      grayDateLabel?.classList.contains(
        'progress-heatmap-cell-label--green-text',
      ),
    ).toBe(true)
    expect(
      el.querySelectorAll('.progress-heatmap-cell-label--date'),
    ).toHaveLength(4)
  })

  // @verifies REQ-0821
  it('shows gray message when fewer than three scored workouts exist', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'workout-1',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-18T10:45:00.000Z',
          workout_progress: null,
          workout_progress_status: 'NOT_ENOUGH_DATA',
          progress_tone: 'GRAY',
        },
      ],
      isLoading: false,
      errorMessage: null,
      selectedWorkoutId: null,
    }

    expect(el.textContent ?? '').toContain('Not enough data')
  })

  // @verifies REQ-0826
  it('shows unrated sessions as gray heatmap cells and keeps them drillable', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'workout-unrated',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-18T10:45:00.000Z',
          workout_progress: null,
          workout_progress_status: 'NOT_ENOUGH_DATA',
          progress_tone: 'GRAY',
        },
      ],
      isLoading: false,
      errorMessage: null,
    }

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const cell = el.querySelector(
      '.progress-heatmap-cell-button.progress-heatmap-cell--gray[data-workout-id="workout-unrated"]',
    ) as HTMLButtonElement | null
    expect(cell).toBeTruthy()

    cell?.click()
    vi.advanceTimersByTime(150)

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0]?.[0].detail).toEqual({
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-unrated' },
    })
  })

  // @verifies REQ-0827
  it('uses local calendar days for heatmap buckets near midnight', () => {
    process.env.TZ = 'Asia/Dubai'
    vi.setSystemTime(new Date(2026, 2, 2, 2, 0, 0))

    const workoutLocalDate = new Date(2026, 2, 1, 23, 0, 0)
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'workout-midnight',
          training_plan_name: 'Late Session',
          completed_at: workoutLocalDate.toISOString(),
          workout_progress: 1.0,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
      isLoading: false,
      errorMessage: null,
      selectedWorkoutId: null,
    }

    const heatmapCells = Array.from(
      el.querySelectorAll('.progress-heatmap > *'),
    )
    expect(
      (heatmapCells.at(-1) as HTMLElement | undefined)?.getAttribute(
        'data-workout-id',
      ),
    ).toBeNull()
    expect(
      (heatmapCells.at(-2) as HTMLElement | undefined)?.getAttribute(
        'data-workout-id',
      ),
    ).toBe('workout-midnight')
  })

  it('emits side-menu navigation actions', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const workoutEntry = el.querySelector(
      '[data-ui-action="navigate-workout"]',
    ) as HTMLButtonElement
    const historyEntry = el.querySelector(
      '[data-ui-action="navigate-history"]',
    ) as HTMLButtonElement
    const exercisesEntry = el.querySelector(
      '[data-ui-action="navigate-exercises"]',
    ) as HTMLButtonElement
    const gymsEntry = el.querySelector(
      '[data-ui-action="navigate-gyms"]',
    ) as HTMLButtonElement
    expect(workoutEntry).toBeTruthy()
    expect(historyEntry).toBeTruthy()
    expect(exercisesEntry).toBeTruthy()
    expect(gymsEntry).toBeTruthy()
    expect(
      historyEntry.compareDocumentPosition(exercisesEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      exercisesEntry.compareDocumentPosition(gymsEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    workoutEntry.click()
    historyEntry.click()
    exercisesEntry.click()
    gymsEntry.click()

    expect(handler).toHaveBeenCalledTimes(4)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail.action).toBe(
      'navigate-workout',
    )
    expect(requireFixtureValue(handler.mock.calls[1])[0].detail.action).toBe(
      'navigate-history',
    )
    expect(requireFixtureValue(handler.mock.calls[2])[0].detail.action).toBe(
      'navigate-exercises',
    )
    expect(requireFixtureValue(handler.mock.calls[3])[0].detail.action).toBe(
      'navigate-gyms',
    )
  })

  // @verifies REQ-0828
  it('delays heatmap drill-down briefly and marks the tapped tile as launching', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const cell = el.querySelector(
      '[data-workout-id="workout-3"]',
    ) as HTMLButtonElement
    expect(cell).toBeTruthy()

    cell.click()

    const launchingCell = el.querySelector(
      '[data-workout-id="workout-3"]',
    ) as HTMLButtonElement | null
    expect(
      launchingCell?.classList.contains('progress-heatmap-cell--launching'),
    ).toBe(true)
    expect(
      launchingCell?.classList.contains('progress-heatmap-cell--selected'),
    ).toBe(true)
    expect(handler).not.toHaveBeenCalled()

    vi.advanceTimersByTime(149)
    expect(handler).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0]?.[0].detail).toEqual({
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-3' },
    })
  })

  // @verifies REQ-0828
  it('renders a persistent selection ring for the selected workout tile', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      selectedWorkoutId: 'workout-2',
    }

    const selectedCell = el.querySelector(
      '[data-workout-id="workout-2"]',
    ) as HTMLButtonElement | null
    expect(
      selectedCell?.classList.contains('progress-heatmap-cell--selected'),
    ).toBe(true)
    expect(
      el.querySelectorAll('.progress-heatmap-cell--selected'),
    ).toHaveLength(1)
    expect(
      selectedCell?.classList.contains('progress-heatmap-cell--launching'),
    ).toBe(false)
  })

  // @verifies REQ-0830
  it('shows very consistent rating for evenly spaced rhythm with no long gaps', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'w1',
          training_plan_name: 'Leg Day',
          completed_at: '2026-03-22T10:45:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w2',
          training_plan_name: 'Push Day',
          completed_at: '2026-03-27T10:45:00.000Z',
          workout_progress: 1.04,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w3',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-01T10:45:00.000Z',
          workout_progress: 0.98,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w4',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-06T10:45:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w5',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-11T10:45:00.000Z',
          workout_progress: 1.05,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w6',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-16T10:45:00.000Z',
          workout_progress: 1.0,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
      isLoading: false,
      errorMessage: null,
    }

    expect(el.textContent ?? '').toContain('Very consistent')
  })

  // @verifies REQ-0832
  it('does not show very consistent when there are 4 consecutive training days', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'w1',
          training_plan_name: 'Leg Day',
          completed_at: '2026-03-22T10:00:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w2',
          training_plan_name: 'Push Day',
          completed_at: '2026-03-24T10:00:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w3',
          training_plan_name: 'Pull Day',
          completed_at: '2026-03-26T10:00:00.000Z',
          workout_progress: 1.03,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w4',
          training_plan_name: 'Leg Day',
          completed_at: '2026-03-28T10:00:00.000Z',
          workout_progress: 1.0,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w5',
          training_plan_name: 'Push Day',
          completed_at: '2026-03-30T10:00:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w6',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-01T10:00:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w7',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-03T10:00:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w8',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-05T10:00:00.000Z',
          workout_progress: 1.03,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w9',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-06T10:00:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w10',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-07T10:00:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w11',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-08T10:00:00.000Z',
          workout_progress: 1.0,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w12',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-10T10:00:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w13',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-12T10:00:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w14',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-14T10:00:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w15',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-16T10:00:00.000Z',
          workout_progress: 1.03,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w16',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-18T10:00:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
      isLoading: false,
      errorMessage: null,
    }

    const text = el.textContent ?? ''
    expect(text).not.toContain('Very consistent')
    expect(text).toContain('Irregular')
  })

  // @verifies REQ-0831
  it('shows mostly consistent rating for some unevenness with one larger gap', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'w1',
          training_plan_name: 'Leg Day',
          completed_at: '2026-03-28T10:45:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w2',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-02T10:45:00.000Z',
          workout_progress: 1.04,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w3',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-09T10:45:00.000Z',
          workout_progress: 0.98,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w4',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-15T10:45:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
      isLoading: false,
      errorMessage: null,
    }

    expect(el.textContent ?? '').toContain('Mostly consistent')
  })

  // @verifies REQ-0898
  it('shows irregular rating when many workouts are clustered on one day', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'w1',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-19T08:00:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w2',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-19T09:00:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w3',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-19T10:00:00.000Z',
          workout_progress: 0.99,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w4',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-19T11:00:00.000Z',
          workout_progress: 1.03,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w5',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-19T12:00:00.000Z',
          workout_progress: 1.04,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w6',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-19T13:00:00.000Z',
          workout_progress: 0.95,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w7',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-19T14:00:00.000Z',
          workout_progress: 0.94,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'RED',
        },
      ],
      isLoading: false,
      errorMessage: null,
    }

    expect(el.textContent ?? '').toContain('Irregular')
  })

  // @verifies REQ-0898
  it('shows irregular rating when any day has multiple workouts', () => {
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'w1',
          training_plan_name: 'Leg Day',
          completed_at: '2026-03-22T10:45:00.000Z',
          workout_progress: 1.01,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w2',
          training_plan_name: 'Push Day',
          completed_at: '2026-03-27T10:45:00.000Z',
          workout_progress: 1.03,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'GREEN',
        },
        {
          id: 'w3',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-01T10:45:00.000Z',
          workout_progress: 0.99,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w4',
          training_plan_name: 'Leg Day',
          completed_at: '2026-04-06T10:45:00.000Z',
          workout_progress: 1.0,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w5',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-06T18:15:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
        {
          id: 'w6',
          training_plan_name: 'Pull Day',
          completed_at: '2026-04-16T10:45:00.000Z',
          workout_progress: 1.0,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
      isLoading: false,
      errorMessage: null,
    }

    expect(el.textContent ?? '').toContain('Irregular')
  })

  const progressEntry = (
    id: string,
    daysAgo: number,
    progress: number | null,
    {
      tone,
      status = 'AVAILABLE',
      hour = 10,
    }: {
      tone: WorkoutProgressTone
      status?: WorkoutProgressStatus
      hour?: number
    },
  ): WorkoutProgressEntry => ({
    id,
    training_plan_name: 'Plan',
    completed_at: new Date(2026, 3, 19 - daysAgo, hour, 0, 0).toISOString(),
    workout_progress: progress,
    workout_progress_status: status,
    progress_tone: tone,
  })

  const renderProgress = (
    workouts: WorkoutProgressEntry[],
  ): HTMLElement & { state: ProgressScreenState } => {
    vi.setSystemTime(new Date(2026, 3, 19, 12, 0, 0))
    const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
      state: ProgressScreenState
    }
    document.body.append(el)
    el.state = {
      workouts,
      isLoading: false,
      errorMessage: null,
      selectedWorkoutId: null,
    }
    return el
  }

  const heroTitle = (workouts: WorkoutProgressEntry[]): string =>
    renderProgress(workouts)
      .querySelector('.progress-hero-title')
      ?.textContent?.trim() ?? ''

  // @verifies REQ-0821
  it('requires three scored workouts before rating the overall trend', () => {
    const scored = [1, 2, 3].map((daysAgo) =>
      progressEntry(`w${daysAgo}`, daysAgo, 1.0, { tone: 'YELLOW' }),
    )

    expect(heroTitle(scored.slice(0, 2))).toBe('Not enough data')
    expect(heroTitle(scored)).toBe('Stable')
  })

  // @verifies REQ-0821
  it('derives the overall trend title from the average of scored workouts', () => {
    const withProgress = (values: number[]): WorkoutProgressEntry[] =>
      values.map((value, index) =>
        progressEntry(`w${index}`, index + 1, value, { tone: 'GREEN' }),
      )

    expect(heroTitle(withProgress([1.2, 1.1, 1.0]))).toBe('Improving')
    expect(heroTitle(withProgress([1.0, 1.0, 1.0]))).toBe('Stable')
    expect(heroTitle(withProgress([0.9, 0.9, 0.9]))).toBe('Lighter Phase')
  })

  // @verifies REQ-0822
  it('counts only available scored workouts from the last 30 days', () => {
    const el = renderProgress([
      progressEntry('valid-1', 1, 1.0, { tone: 'YELLOW' }),
      progressEntry('valid-2', 2, 1.1, { tone: 'GREEN' }),
      progressEntry('too-old', 40, 1.0, { tone: 'YELLOW' }),
      progressEntry('unavailable', 3, null, {
        tone: 'GRAY',
        status: 'NOT_ENOUGH_DATA',
      }),
      progressEntry('no-number', 5, null, { tone: 'GRAY' }),
    ])

    expect(el.textContent ?? '').toContain('Based on 2 workouts with data')
    expect(el.querySelectorAll('.progress-trend-dot')).toHaveLength(2)
  })

  // @verifies REQ-0823
  it('plots one toned point per scored workout in chronological order', () => {
    const el = renderProgress([
      progressEntry('newest', 1, 1.1, { tone: 'GREEN' }),
      progressEntry('middle', 4, 1.0, { tone: 'YELLOW' }),
      progressEntry('oldest', 7, 0.9, { tone: 'RED' }),
    ])

    const tones = Array.from(el.querySelectorAll('.progress-trend-dot')).map(
      (dot) => dot.getAttribute('class')?.split('--')[1],
    )
    expect(tones).toEqual(['red', 'yellow', 'green'])
  })

  // @verifies REQ-0823
  it('renders an empty trend message when no workout is scored', () => {
    const el = renderProgress([])

    expect(el.textContent ?? '').toContain('No scored workouts yet.')
    expect(el.querySelector('.progress-trend-svg')).toBeNull()
  })

  // @verifies REQ-0825
  it('colors a heatmap day by its best tone and latest workout', () => {
    const el = renderProgress([
      progressEntry('w-red', 2, 0.8, { tone: 'RED', hour: 8 }),
      progressEntry('w-yellow', 2, 1.0, { tone: 'YELLOW', hour: 9 }),
      progressEntry('w-gray', 2, null, {
        tone: 'GRAY',
        status: 'NOT_ENOUGH_DATA',
        hour: 11,
      }),
      progressEntry('w-a', 4, 1.0, { tone: 'YELLOW', hour: 8 }),
      progressEntry('w-b', 4, 1.0, { tone: 'YELLOW', hour: 18 }),
    ])

    const best = el.querySelector('[data-workout-id="w-yellow"]')
    expect(best?.classList.contains('progress-heatmap-cell--l2')).toBe(true)
    expect(el.querySelector('[data-workout-id="w-red"]')).toBeNull()
    expect(el.querySelector('[data-workout-id="w-gray"]')).toBeNull()
    expect(el.querySelector('[data-workout-id="w-b"]')).not.toBeNull()
    expect(el.querySelector('[data-workout-id="w-a"]')).toBeNull()
  })

  // @verifies REQ-0829
  it('summarizes recent activity by last workout and 7 and 30 day counts', () => {
    const values = (el: HTMLElement): string[] =>
      Array.from(el.querySelectorAll('.progress-activity-value')).map(
        (node) => node.textContent?.trim() ?? '',
      )

    expect(
      values(
        renderProgress(
          [1, 6, 7, 29, 35].map((daysAgo) =>
            progressEntry(`w${daysAgo}`, daysAgo, 1.0, { tone: 'YELLOW' }),
          ),
        ),
      ),
    ).toEqual(['1 day ago', '2 workouts', '4 workouts'])
    expect(values(renderProgress([]))).toEqual([
      'No workouts',
      '0 workouts',
      '0 workouts',
    ])
  })

  // @verifies REQ-0829, REQ-1110, REQ-1111
  it('counts a workout exactly 30 times 24 hours old and rounds days ago down', () => {
    const nowMs = new Date(2026, 3, 19, 12, 0, 0).getTime()
    const at = (ms: number, id: string): WorkoutProgressEntry => ({
      ...progressEntry(id, 0, 1.0, { tone: 'YELLOW' }),
      completed_at: new Date(nowMs - ms).toISOString(),
    })
    const hours = 60 * 60 * 1000
    const el = renderProgress([
      at(30 * 24 * hours, 'edge'),
      at(30 * 24 * hours + 1000, 'outside'),
      at(47 * hours, 'recent'),
    ])
    const values = Array.from(
      el.querySelectorAll('.progress-activity-value'),
    ).map((node) => node.textContent?.trim() ?? '')
    expect(values).toEqual(['1 day ago', '1 workouts', '2 workouts'])
  })

  // @verifies REQ-0831, REQ-0898
  it('rates a training pattern irregular when a gap exceeds ten days', () => {
    const rating = (daysAgo: number[]): string =>
      renderProgress(
        daysAgo.map((days) =>
          progressEntry(`w${days}`, days, 1.0, { tone: 'YELLOW' }),
        ),
      )
        .querySelector('.progress-consistency-title')
        ?.textContent?.trim() ?? ''

    expect(rating([18, 14, 10, 5])).toBe('Irregular')
    expect(rating([19, 15, 10, 5])).toBe('Mostly consistent')
  })

  // @verifies REQ-0833
  it('renders loading and error statuses for progress', () => {
    const el = renderProgress([])

    el.state = { ...el.state, isLoading: true }
    expect(el.textContent ?? '').toContain('Loading progress')

    el.state = {
      ...el.state,
      isLoading: false,
      errorMessage: 'Unable to load progress right now.',
    }
    expect(el.textContent ?? '').toContain('Unable to load progress right now.')
  })
})
