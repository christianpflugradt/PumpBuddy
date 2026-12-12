import type { StravaMappingApi, StravaSettingsApi } from './strava-api'
import type { StravaUnmappedEntry } from './workout-contract'

export type StravaStartCheck = (query: {
  trainingPlanId: string
  gymId: string | null
}) => Promise<StravaUnmappedEntry[]>

/**
 * The entries a workout would share without a Strava exercise type. Every problem
 * (not connected, exercises not shared, a failing request) means "nothing to warn about",
 * so the check never blocks a start.
 */
export const createStravaStartCheck =
  (
    settingsApi: StravaSettingsApi,
    mappingApi: StravaMappingApi,
  ): StravaStartCheck =>
  async (query) => {
    try {
      const settings = await settingsApi.load()
      if (
        settings.kind !== 'ready' ||
        !settings.settings.connected ||
        !settings.settings.sharing.share_exercises
      ) {
        return []
      }
      const coverage = await mappingApi.loadCoverage(query)
      return coverage.kind === 'ready' ? coverage.entries : []
    } catch {
      return []
    }
  }
