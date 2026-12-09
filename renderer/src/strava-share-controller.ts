import { loadWorkoutSummary, RequestError } from './workout-api'
import type { ActiveWorkoutApi, FetchJson } from './workout-api'
import type { StravaShare } from './workout-contract'
import type { AppState } from './workout-types'

const POLL_INTERVAL_MS = 2000
const MAX_POLLS = 8

export const currentUtcOffsetMinutes = (): number =>
  -new Date().getTimezoneOffset()

const failedShare = (error: unknown): StravaShare => ({
  status: 'FAILED',
  error_code:
    error instanceof RequestError && error.status === 400
      ? 'REJECTED'
      : 'UNAVAILABLE',
})

const withShare = (
  state: AppState,
  workoutId: string,
  share: StravaShare,
): AppState | null => {
  const detailScreen = state.workoutDetailScreen
  const completionMatches = state.completion.workoutId === workoutId
  const detailMatches =
    detailScreen?.workoutId === workoutId && detailScreen.detail !== null
  if (!(completionMatches || detailMatches)) {
    return null
  }

  return {
    ...state,
    ...(completionMatches
      ? { completion: { ...state.completion, stravaShare: share } }
      : {}),
    ...(detailMatches && detailScreen?.detail
      ? {
          workoutDetailScreen: {
            ...detailScreen,
            detail: { ...detailScreen.detail, strava_share: share },
          },
        }
      : {}),
  }
}

const defaultWait = (milliseconds: number): Promise<void> =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

export const createStravaShareController = (dependencies: {
  getState: () => AppState
  setState: (next: AppState) => void
  render: () => void
  fetchJson: FetchJson
  activeWorkoutApi: ActiveWorkoutApi
  wait?: (milliseconds: number) => Promise<void>
}): {
  shareWorkout: (workoutId: string) => Promise<void>
  watchPendingShare: (workoutId: string) => Promise<void>
} => {
  const { getState, setState, render, fetchJson, activeWorkoutApi } =
    dependencies
  const wait = dependencies.wait ?? defaultWait

  const applyShare = (workoutId: string, share: StravaShare): void => {
    const next = withShare(getState(), workoutId, share)
    if (next) {
      setState(next)
      render()
    }
  }

  const watchPendingShare = async (
    workoutId: string,
    remainingPolls = MAX_POLLS,
  ): Promise<void> => {
    if (remainingPolls <= 0) {
      return
    }
    await wait(POLL_INTERVAL_MS)
    try {
      const share = (await loadWorkoutSummary(fetchJson, workoutId))
        .strava_share
      if (!share) {
        return
      }
      applyShare(workoutId, share)
      if (share.status !== 'PENDING') {
        return
      }
    } catch {
      // Keep polling: the next attempt may reach the backend again.
    }
    await watchPendingShare(workoutId, remainingPolls - 1)
  }

  const shareWorkout = async (workoutId: string): Promise<void> => {
    applyShare(workoutId, { status: 'PENDING' })
    let share: StravaShare
    try {
      share = await activeWorkoutApi.shareWorkoutOnStrava(workoutId, {
        utc_offset_minutes: currentUtcOffsetMinutes(),
      })
    } catch (error) {
      applyShare(workoutId, failedShare(error))
      return
    }

    applyShare(workoutId, share)
    if (share.status === 'PENDING') {
      await watchPendingShare(workoutId)
    }
  }

  return {
    shareWorkout,
    watchPendingShare: (workoutId) => watchPendingShare(workoutId),
  }
}
