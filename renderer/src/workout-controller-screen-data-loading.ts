import type { FetchJson } from './workout-api'
import type { AppState } from './workout-types'

export type ScreenDataContext = {
  getState: () => AppState
  setState: (next: AppState) => void
  render: () => void
  fetchJson: FetchJson
}

export type RequestTokens = {
  issue: () => () => boolean
}

export type StationIds = { gymId: string; stationId: string }

export const hasStationIds = ({ gymId, stationId }: StationIds): boolean =>
  Boolean(gymId.trim() && stationId.trim())

export const createRequestTokens = (): RequestTokens => {
  let latestToken = 0
  return {
    issue: () => {
      latestToken += 1
      const token = latestToken
      return () => token !== latestToken
    },
  }
}

export const commitScreenState = (
  context: ScreenDataContext,
  next: AppState | null,
): void => {
  if (next === null) {
    return
  }
  context.setState(next)
  context.render()
}

export const runScreenLoad = async <T>(
  context: ScreenDataContext,
  spec: {
    isStale?: () => boolean
    load: () => Promise<T>
    applySuccess: (data: T) => AppState | null
    applyFailure: () => AppState | null
  },
): Promise<void> => {
  try {
    const data = await spec.load()
    if (spec.isStale?.()) {
      return
    }
    commitScreenState(context, spec.applySuccess(data))
  } catch {
    if (spec.isStale?.()) {
      return
    }
    commitScreenState(context, spec.applyFailure())
  }
}
