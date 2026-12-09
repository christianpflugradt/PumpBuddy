import {
  instanceOfStravaAuthorizationResponse,
  StravaAuthorizationResponseFromJSON,
} from '../generated/openapi/typescript/models/StravaAuthorizationResponse.js'
import {
  instanceOfStravaSettingsResponse,
  StravaSettingsResponseFromJSON,
} from '../generated/openapi/typescript/models/StravaSettingsResponse.js'
import { StravaSettingsUpdateRequestToJSON } from '../generated/openapi/typescript/models/StravaSettingsUpdateRequest.js'
import { toRendererModel } from './openapi-contract'
import type { StravaSettings, StravaSettingsUpdate } from './workout-contract'

export const parseStravaSettings = (json: unknown): StravaSettings => {
  if (
    typeof json !== 'object' ||
    json === null ||
    !instanceOfStravaSettingsResponse(json)
  ) {
    throw new TypeError('Strava settings response violates the contract.')
  }
  return toRendererModel<StravaSettings>(StravaSettingsResponseFromJSON(json))
}

export const parseStravaAuthorizeUrl = (json: unknown): string => {
  if (
    typeof json !== 'object' ||
    json === null ||
    !instanceOfStravaAuthorizationResponse(json)
  ) {
    throw new TypeError('Strava authorization response violates the contract.')
  }
  return StravaAuthorizationResponseFromJSON(json).authorize_url
}

export const serializeStravaSettingsUpdateRequest = (
  payload: StravaSettingsUpdate,
): unknown => StravaSettingsUpdateRequestToJSON(payload)
