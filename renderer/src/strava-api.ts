import { parseErrorResponsePayload } from './openapi-contract'
import {
  parseStravaAuthorizeUrl,
  parseStravaSettings,
  serializeStravaSettingsUpdateRequest,
} from './strava-contract'
import type { StravaSettings, StravaSettingsUpdate } from './workout-contract'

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
