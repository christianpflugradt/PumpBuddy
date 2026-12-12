import {
  parseErrorResponsePayload,
  parseStravaExerciseMapping,
  parseStravaExerciseMappingVariant,
  parseStravaExerciseMappings,
  parseStravaExerciseTypes,
  parseStravaUnmappedEntries,
  serializeStravaExerciseMappingRequest,
  parseStravaAuthorizeUrl,
  parseStravaSettings,
  serializeStravaSettingsUpdateRequest,
} from './openapi-contract'
import type {
  StravaExerciseMapping,
  StravaExerciseMappingVariant,
  StravaExerciseType,
  StravaSettings,
  StravaSettingsUpdate,
  StravaUnmappedEntry,
} from './workout-contract'

type StravaSettingsLoad =
  | { kind: 'ready'; settings: StravaSettings }
  | { kind: 'disabled' }
  | { kind: 'error'; errorMessage: string }

type StravaResult<T> = ({ ok: true } & T) | { ok: false; errorMessage: string }

export type StravaSettingsApi = {
  load: () => Promise<StravaSettingsLoad>
  save: (
    update: StravaSettingsUpdate,
  ) => Promise<StravaResult<{ settings: StravaSettings }>>
  startAuthorization: () => Promise<StravaResult<{ authorizeUrl: string }>>
  disconnect: () => Promise<StravaResult<Record<never, never>>>
}

const SETTINGS_URL = '/api/strava/settings'
const AUTHORIZATION_URL = '/api/strava/authorization'
const UNAVAILABLE_MESSAGE = 'Strava is not reachable right now.'

const notifyUnauthorized = (): void => {
  window.dispatchEvent(new CustomEvent('pb-unauthorized'))
}

const readErrorMessage = async (
  response: Response,
  fallback: string,
): Promise<string> => {
  try {
    const message = parseErrorResponsePayload(await response.json()).message
    return message.trim().length > 0 ? message : fallback
  } catch {
    return fallback
  }
}

const send = async (
  input: string,
  method: string,
  body?: unknown,
): Promise<Response> =>
  fetch(input, {
    method,
    credentials: 'same-origin',
    ...(body === undefined
      ? {}
      : {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
  })

const failure = async (
  response: Response,
  fallback: string,
): Promise<{ ok: false; errorMessage: string }> => {
  if (response.status === 401) {
    notifyUnauthorized()
  }
  return { ok: false, errorMessage: await readErrorMessage(response, fallback) }
}

export const createStravaSettingsApi = (): StravaSettingsApi => ({
  load: async () => {
    try {
      const response = await send(SETTINGS_URL, 'GET')
      if (response.status === 503) {
        return { kind: 'disabled' }
      }
      if (!response.ok) {
        const result = await failure(response, UNAVAILABLE_MESSAGE)
        return { kind: 'error', errorMessage: result.errorMessage }
      }
      return {
        kind: 'ready',
        settings: parseStravaSettings(await response.json()),
      }
    } catch {
      return { kind: 'error', errorMessage: UNAVAILABLE_MESSAGE }
    }
  },
  save: async (update) => {
    try {
      const response = await send(
        SETTINGS_URL,
        'PUT',
        serializeStravaSettingsUpdateRequest(update),
      )
      if (!response.ok) {
        return await failure(response, 'Unable to save Strava settings.')
      }
      return {
        ok: true,
        settings: parseStravaSettings(await response.json()),
      }
    } catch {
      return { ok: false, errorMessage: 'Unable to save Strava settings.' }
    }
  },
  startAuthorization: async () => {
    try {
      const response = await send(AUTHORIZATION_URL, 'POST')
      if (!response.ok) {
        return await failure(response, 'Unable to start the Strava connection.')
      }
      return {
        ok: true,
        authorizeUrl: parseStravaAuthorizeUrl(await response.json()),
      }
    } catch {
      return {
        ok: false,
        errorMessage: 'Unable to start the Strava connection.',
      }
    }
  },
  disconnect: async () => {
    try {
      const response = await send(SETTINGS_URL, 'DELETE')
      if (!response.ok) {
        return await failure(response, 'Unable to disconnect Strava.')
      }
      return { ok: true }
    } catch {
      return { ok: false, errorMessage: 'Unable to disconnect Strava.' }
    }
  },
})

type MappingLoad<T> =
  | ({ kind: 'ready' } & T)
  | { kind: 'disabled' }
  | { kind: 'error'; errorMessage: string }

export type StravaMappingTarget = { kind: 'exercise' | 'variant'; id: string }

export type StravaMappingSaved =
  | { exercise: StravaExerciseMapping }
  | { variant: StravaExerciseMappingVariant }

export type StravaMappingApi = {
  loadMappings: () => Promise<
    MappingLoad<{ mappings: StravaExerciseMapping[] }>
  >
  loadTypes: () => Promise<MappingLoad<{ types: StravaExerciseType[] }>>
  loadCoverage: (query: {
    trainingPlanId: string
    gymId?: string | null
  }) => Promise<MappingLoad<{ entries: StravaUnmappedEntry[] }>>
  setType: (
    target: StravaMappingTarget,
    exerciseType: string,
  ) => Promise<StravaResult<StravaMappingSaved>>
  resetType: (
    target: StravaMappingTarget,
  ) => Promise<StravaResult<StravaMappingSaved>>
}

const MAPPINGS_URL = '/api/strava/exercise-mappings'
const TYPES_URL = '/api/strava/exercise-types'
const SAVE_MAPPING_MESSAGE = 'Unable to save the exercise mapping.'

const mappingUrl = (target: StravaMappingTarget): string =>
  `${MAPPINGS_URL}/${target.kind === 'exercise' ? 'exercises' : 'variants'}/${encodeURIComponent(target.id)}`

const loadList = async <T>(
  url: string,
  parse: (json: unknown) => T,
): Promise<MappingLoad<{ value: T }>> => {
  try {
    const response = await send(url, 'GET')
    if (response.status === 503) {
      return { kind: 'disabled' }
    }
    if (!response.ok) {
      const result = await failure(response, UNAVAILABLE_MESSAGE)
      return { kind: 'error', errorMessage: result.errorMessage }
    }
    return { kind: 'ready', value: parse(await response.json()) }
  } catch {
    return { kind: 'error', errorMessage: UNAVAILABLE_MESSAGE }
  }
}

const saveMapping = async (
  target: StravaMappingTarget,
  method: 'PUT' | 'DELETE',
  body?: unknown,
): Promise<StravaResult<StravaMappingSaved>> => {
  try {
    const response = await send(mappingUrl(target), method, body)
    if (!response.ok) {
      return await failure(response, SAVE_MAPPING_MESSAGE)
    }
    const json = await response.json()
    return target.kind === 'exercise'
      ? { ok: true, exercise: parseStravaExerciseMapping(json) }
      : { ok: true, variant: parseStravaExerciseMappingVariant(json) }
  } catch {
    return { ok: false, errorMessage: SAVE_MAPPING_MESSAGE }
  }
}

export const createStravaMappingApi = (): StravaMappingApi => ({
  loadMappings: async () => {
    const result = await loadList(MAPPINGS_URL, parseStravaExerciseMappings)
    return result.kind === 'ready'
      ? { kind: 'ready', mappings: result.value }
      : result
  },
  loadTypes: async () => {
    const result = await loadList(TYPES_URL, parseStravaExerciseTypes)
    return result.kind === 'ready'
      ? { kind: 'ready', types: result.value }
      : result
  },
  loadCoverage: async ({ trainingPlanId, gymId }) => {
    const query = new URLSearchParams({ trainingPlanId })
    if (gymId) {
      query.set('gymId', gymId)
    }
    const result = await loadList(
      `${MAPPINGS_URL}/coverage?${query.toString()}`,
      parseStravaUnmappedEntries,
    )
    return result.kind === 'ready'
      ? { kind: 'ready', entries: result.value }
      : result
  },
  setType: (target, exerciseType) =>
    saveMapping(
      target,
      'PUT',
      serializeStravaExerciseMappingRequest(exerciseType),
    ),
  resetType: (target) => saveMapping(target, 'DELETE'),
})
