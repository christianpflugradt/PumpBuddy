import { describe, expect, it, vi } from 'vitest'
import {
  createActiveWorkoutApiFixture,
  createAppStateFixture,
} from '../test-support/fixtures'
import {
  createStravaShareController,
  currentUtcOffsetMinutes,
} from './strava-share-controller'
import { RequestError } from './workout-api'
import type { StravaShare, WorkoutDetailResponse } from './workout-contract'
import type { AppState } from './workout-types'

const detail = (): WorkoutDetailResponse =>
  ({
    id: 'w1',
    hero: {},
    completion_stats: {},
    exercises: [],
    strava_share: { status: 'NOT_SHARED' },
  }) as unknown as WorkoutDetailResponse

const setup = (initial: Partial<AppState> = {}) => {
  let state: AppState = { ...createAppStateFixture(), ...initial }
  const render = vi.fn()
  const activeWorkoutApi = createActiveWorkoutApiFixture()
  const fetchJson = vi.fn()
  const wait = vi.fn(async () => {})
  const controller = createStravaShareController({
    getState: () => state,
    setState: (next) => {
      state = next
    },
    render,
    fetchJson,
    activeWorkoutApi,
    wait,
  })
  return {
    controller,
    getState: () => state,
    activeWorkoutApi,
    fetchJson,
    wait,
    render,
  }
}

const summaryWith = (share: StravaShare | undefined) => ({
  id: 'w1',
  training_plan_id: 'p',
  training_plan_name: 'Plan',
  gym_id: null,
  gym_name: null,
  started_at: '2026-04-17T10:00:00Z',
  completed_at: '2026-04-17T10:45:00Z',
  exercise_count: 1,
  completed_set_count: 1,
  workout_progress_status: 'NOT_ENOUGH_DATA',
  ...(share ? { strava_share: share } : {}),
})

describe('strava share controller', () => {
  // @verifies REQ-1137
  it('sends the UTC offset with the share command and stores the result on the completion', async () => {
    const { controller, getState, activeWorkoutApi } = setup({
      completion: { startedAt: null, completedAt: null, workoutId: 'w1' },
    })
    vi.mocked(activeWorkoutApi.shareWorkoutOnStrava).mockResolvedValueOnce({
      status: 'SHARED',
      strava_activity_id: 7,
    })

    await controller.shareWorkout('w1')

    expect(activeWorkoutApi.shareWorkoutOnStrava).toHaveBeenCalledWith('w1', {
      utc_offset_minutes: currentUtcOffsetMinutes(),
    })
    expect(getState().completion.stravaShare).toEqual({
      status: 'SHARED',
      strava_activity_id: 7,
    })
  })

  // @verifies REQ-1137
  it('shows sharing immediately and updates the workout detail', async () => {
    const { controller, getState, activeWorkoutApi } = setup({
      workoutDetailScreen: {
        workoutId: 'w1',
        detail: detail(),
        isLoading: false,
        errorMessage: null,
      },
    })
    let resolveShare: (share: StravaShare) => void = () => {}
    vi.mocked(activeWorkoutApi.shareWorkoutOnStrava).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveShare = resolve
      }),
    )

    const sharing = controller.shareWorkout('w1')
    expect(getState().workoutDetailScreen?.detail?.strava_share?.status).toBe(
      'PENDING',
    )
    resolveShare({ status: 'SHARED', strava_activity_id: 3 })
    await sharing

    expect(getState().workoutDetailScreen?.detail?.strava_share).toEqual({
      status: 'SHARED',
      strava_activity_id: 3,
    })
  })

  // @verifies REQ-1137
  it.each([
    [new RequestError(400, null), 'REJECTED'],
    [new Error('offline'), 'UNAVAILABLE'],
  ] as const)(
    'turns a failed share command into a retryable failure',
    async (error, errorCode) => {
      const { controller, getState, activeWorkoutApi } = setup({
        completion: { startedAt: null, completedAt: null, workoutId: 'w1' },
      })
      vi.mocked(activeWorkoutApi.shareWorkoutOnStrava).mockRejectedValueOnce(
        error,
      )

      await controller.shareWorkout('w1')

      expect(getState().completion.stravaShare).toEqual({
        status: 'FAILED',
        error_code: errorCode,
      })
    },
  )

  // @verifies REQ-1137
  it('ignores answers for a workout that is no longer shown', async () => {
    const { controller, getState, render, activeWorkoutApi } = setup()
    vi.mocked(activeWorkoutApi.shareWorkoutOnStrava).mockResolvedValueOnce({
      status: 'SHARED',
      strava_activity_id: 1,
    })

    await controller.shareWorkout('other')

    expect(getState().completion.stravaShare).toBeUndefined()
    expect(render).not.toHaveBeenCalled()
  })

  // @verifies REQ-1137
  it('polls the summary every 2 seconds until the share is no longer pending', async () => {
    const { controller, getState, fetchJson, wait } = setup({
      completion: {
        startedAt: null,
        completedAt: null,
        workoutId: 'w1',
        stravaShare: { status: 'PENDING' },
      },
    })
    fetchJson
      .mockResolvedValueOnce(summaryWith({ status: 'PENDING' }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        summaryWith({ status: 'SHARED', strava_activity_id: 9 }),
      )

    await controller.watchPendingShare('w1')

    expect(wait).toHaveBeenCalledTimes(3)
    expect(wait).toHaveBeenCalledWith(2000)
    expect(fetchJson).toHaveBeenCalledWith('/api/workouts/w1/summary')
    expect(getState().completion.stravaShare).toEqual({
      status: 'SHARED',
      strava_activity_id: 9,
    })
  })

  // @verifies REQ-1137
  it('stops polling after eight attempts', async () => {
    const { controller, fetchJson, wait } = setup({
      completion: { startedAt: null, completedAt: null, workoutId: 'w1' },
    })
    fetchJson.mockResolvedValue(summaryWith({ status: 'PENDING' }))

    await controller.watchPendingShare('w1')

    expect(wait).toHaveBeenCalledTimes(8)
  })

  // @verifies REQ-1137
  it('stops polling when the summary carries no share', async () => {
    const { controller, fetchJson, wait } = setup()
    fetchJson.mockResolvedValueOnce(summaryWith(undefined))

    await controller.watchPendingShare('w1')

    expect(wait).toHaveBeenCalledTimes(1)
  })
})
