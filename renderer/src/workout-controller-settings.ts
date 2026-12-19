import type { AppState } from './workout-types'
import {
  mergeSessionUser,
  parseErrorResponsePayload,
  parseSessionUserResponse,
  serializeAuthSessionUpdateRequest,
  serializeAuthUpdatePasswordRequest,
} from './openapi-contract'
import { selectDefaultGymId } from './workout-contract-state'

type GetState = () => AppState
type SetState = (next: AppState) => void

type Dependencies = {
  getState: GetState
  setState: SetState
  render: () => void
  minEditableMaxLoadKg: number
  maxEditableMaxLoadKg: number
}

const resolveErrorMessage = async (
  response: { json?: () => Promise<unknown> },
  fallbackMessage: string,
): Promise<string> => {
  if (typeof response.json !== 'function') {
    return fallbackMessage
  }

  try {
    const payload = parseErrorResponsePayload(await response.json())
    if (
      typeof payload.message === 'string' &&
      payload.message.trim().length > 0
    ) {
      return payload.message
    }
  } catch {
    // keep fallback message when error body is not available
  }

  return fallbackMessage
}

const dispatchSessionInvalidated = (): void => {
  if (
    typeof window === 'undefined' ||
    typeof window.dispatchEvent !== 'function'
  ) {
    return
  }

  window.dispatchEvent(new CustomEvent('pb-unauthorized'))
}

type SaveRejection = { ok: false; errorMessage: string }

const resolveSaveableSession = (
  state: AppState,
  respond: ((result: SaveRejection) => void) | undefined,
  unavailableMessage: string,
): {
  sessionUser: SessionUser
  displayName: string
} | null => {
  if (!state.sessionUser) {
    respond?.({ ok: false, errorMessage: 'You are not signed in.' })
    return null
  }

  const displayName = state.sessionUser.displayName.trim()
  if (displayName.length === 0) {
    respond?.({ ok: false, errorMessage: unavailableMessage })
    return null
  }

  return { sessionUser: state.sessionUser, displayName }
}

type SessionUser = NonNullable<AppState['sessionUser']>

type SettingsResponder = (result: {
  ok: boolean
  errorMessage?: string
}) => void

type SettingsEventDetail<Payload> = {
  payload?: Payload
  respond?: SettingsResponder
}

type SettingsActionHandler = (event: Event, deps: Dependencies) => boolean

const readSettingsEventDetail = <Payload>(
  event: Event,
): SettingsEventDetail<Payload> | undefined => {
  const detail = (event as CustomEvent<SettingsEventDetail<Payload>>).detail
  event.preventDefault()
  return detail
}

const pickDefined = <T>(value: T | undefined, fallback: T): T =>
  value === undefined ? fallback : value

const resolveDisplayName = (
  nextSessionUser: SessionUser | null,
  fallbackDisplayName: string,
): string =>
  nextSessionUser?.displayName.trim().length
    ? nextSessionUser.displayName
    : fallbackDisplayName

type SettingsSuccess =
  | { applySessionUser: (nextSessionUser: SessionUser | null) => void }
  | { invalidatesSession: true }

const submitSettingsRequest = async (options: {
  url: string
  method: string
  body: unknown
  fallbackMessage: string
  respond: SettingsResponder | undefined
  deps: Dependencies
  success: SettingsSuccess
}): Promise<void> => {
  const { respond, fallbackMessage } = options
  try {
    const response = await fetch(options.url, {
      method: options.method,
      headers: {
        'content-type': 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify(options.body),
    })

    if (!response.ok) {
      respond?.({
        ok: false,
        errorMessage: await resolveErrorMessage(response, fallbackMessage),
      })
      return
    }

    const { deps, success } = options
    if ('applySessionUser' in success) {
      success.applySessionUser(parseSessionUserResponse(await response.json()))
    } else {
      deps.setState({ ...deps.getState(), sessionUser: null })
    }
    deps.render()
    respond?.({ ok: true })
    if (!('applySessionUser' in success)) {
      dispatchSessionInvalidated()
    }
  } catch {
    respond?.({ ok: false, errorMessage: fallbackMessage })
  }
}

const saveDisplayName: SettingsActionHandler = (event, deps) => {
  const detail = readSettingsEventDetail<{ displayName?: string }>(event)
  const nextDisplayName = detail?.payload?.displayName?.trim() ?? ''

  const currentSessionUser = deps.getState().sessionUser
  if (!currentSessionUser) {
    detail?.respond?.({ ok: false, errorMessage: 'You are not signed in.' })
    return true
  }

  if (nextDisplayName.length === 0) {
    detail?.respond?.({
      ok: false,
      errorMessage: 'Display name cannot be empty.',
    })
    return true
  }

  void submitSettingsRequest({
    url: '/auth/session',
    method: 'PATCH',
    body: serializeAuthSessionUpdateRequest({ display_name: nextDisplayName }),
    fallbackMessage: 'Unable to save display name right now.',
    respond: detail?.respond,
    deps,
    success: {
      applySessionUser: (next) => {
        deps.setState({
          ...deps.getState(),
          sessionUser: {
            ...mergeSessionUser(currentSessionUser, next),
            displayName: resolveDisplayName(next, nextDisplayName),
          },
        })
      },
    },
  })
  return true
}

const normalizeFavoriteGymId = (raw: string | null | undefined) =>
  typeof raw === 'string' && raw.length > 0 ? raw : null

const resolveFavoriteGymSessionUser = (
  currentSessionUser: SessionUser,
  next: SessionUser | null,
  requestedFavoriteGymId: string | null,
): SessionUser => ({
  ...mergeSessionUser(currentSessionUser, next),
  displayName: resolveDisplayName(next, currentSessionUser.displayName),
  maxLoadKg: pickDefined(next?.maxLoadKg, currentSessionUser.maxLoadKg),
  login: pickDefined(next?.login, currentSessionUser.login),
  registrationDate: pickDefined(
    next?.registrationDate,
    currentSessionUser.registrationDate,
  ),
  favoriteGymId: pickDefined(next?.favoriteGymId, requestedFavoriteGymId),
})

const saveFavoriteGym: SettingsActionHandler = (event, deps) => {
  const detail = readSettingsEventDetail<{ favoriteGymId?: string | null }>(
    event,
  )
  const nextFavoriteGymId = normalizeFavoriteGymId(
    detail?.payload?.favoriteGymId,
  )

  const state = deps.getState()
  const saveableSession = resolveSaveableSession(
    state,
    detail?.respond,
    'Unable to save favorite gym right now.',
  )
  if (!saveableSession) {
    return true
  }

  if (
    nextFavoriteGymId &&
    !state.startScreen.gyms.some((gym) => gym.id === nextFavoriteGymId)
  ) {
    detail?.respond?.({
      ok: false,
      errorMessage: 'Choose a valid gym from the list.',
    })
    return true
  }

  void submitSettingsRequest({
    url: '/auth/session',
    method: 'PATCH',
    body: serializeAuthSessionUpdateRequest({
      display_name: saveableSession.displayName,
      favorite_gym_id: nextFavoriteGymId,
    }),
    fallbackMessage: 'Unable to save favorite gym right now.',
    respond: detail?.respond,
    deps,
    success: {
      applySessionUser: (next) => {
        const sessionUser = resolveFavoriteGymSessionUser(
          saveableSession.sessionUser,
          next,
          nextFavoriteGymId,
        )
        const nextState = deps.getState()
        deps.setState({
          ...nextState,
          sessionUser,
          startScreen: {
            ...nextState.startScreen,
            selectedGymId: selectDefaultGymId(
              nextState.startScreen.gyms,
              sessionUser.favoriteGymId,
            ),
          },
        })
      },
    },
  })
  return true
}

const normalizeMaxLoadKg = (raw: number | undefined): number =>
  typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : Number.NaN

const saveMaxLoad: SettingsActionHandler = (event, deps) => {
  const { minEditableMaxLoadKg, maxEditableMaxLoadKg } = deps
  const detail = readSettingsEventDetail<{ maxLoadKg?: number }>(event)
  const nextMaxLoadKg = normalizeMaxLoadKg(detail?.payload?.maxLoadKg)

  const saveableSession = resolveSaveableSession(
    deps.getState(),
    detail?.respond,
    'Unable to save max load right now.',
  )
  if (!saveableSession) {
    return true
  }

  if (
    !Number.isFinite(nextMaxLoadKg) ||
    nextMaxLoadKg < minEditableMaxLoadKg ||
    nextMaxLoadKg > maxEditableMaxLoadKg
  ) {
    detail?.respond?.({
      ok: false,
      errorMessage: `Max load must be between ${minEditableMaxLoadKg} and ${maxEditableMaxLoadKg} kg.`,
    })
    return true
  }

  void submitSettingsRequest({
    url: '/auth/session',
    method: 'PATCH',
    body: serializeAuthSessionUpdateRequest({
      display_name: saveableSession.displayName,
      max_load_kg: nextMaxLoadKg,
    }),
    fallbackMessage: 'Unable to save max load right now.',
    respond: detail?.respond,
    deps,
    success: {
      applySessionUser: (next) => {
        deps.setState({
          ...deps.getState(),
          sessionUser: {
            ...mergeSessionUser(saveableSession.sessionUser, next),
            maxLoadKg: pickDefined(next?.maxLoadKg, nextMaxLoadKg),
          },
        })
      },
    },
  })
  return true
}

const saveSuggestionPreference =
  (
    key: 'setDropPercent' | 'progressionGapDays',
    requestKey: 'set_drop_percent' | 'progression_gap_days',
    label: string,
    min: number,
    max: number,
  ): SettingsActionHandler =>
  (event, deps) => {
    const detail =
      readSettingsEventDetail<Partial<Record<typeof key, number>>>(event)
    const value = detail?.payload?.[key]
    const fallbackMessage = `Unable to save ${label.toLowerCase()} right now.`
    const saveableSession = resolveSaveableSession(
      deps.getState(),
      detail?.respond,
      fallbackMessage,
    )
    if (!saveableSession) {
      return true
    }
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < min ||
      value > max
    ) {
      detail?.respond?.({
        ok: false,
        errorMessage: `${label} must be a whole number between ${min} and ${max}.`,
      })
      return true
    }

    void submitSettingsRequest({
      url: '/auth/session',
      method: 'PATCH',
      body: serializeAuthSessionUpdateRequest({
        display_name: saveableSession.displayName,
        [requestKey]: value,
      }),
      fallbackMessage,
      respond: detail?.respond,
      deps,
      success: {
        applySessionUser: (next) => {
          const state = deps.getState()
          if (state.sessionUser?.id === saveableSession.sessionUser.id) {
            deps.setState({
              ...state,
              sessionUser: {
                ...state.sessionUser,
                [key]: next?.[key] ?? value,
              },
            })
          }
        },
      },
    })
    return true
  }

const savePassword: SettingsActionHandler = (event, deps) => {
  const detail = readSettingsEventDetail<{
    currentPassword?: string
    newPassword?: string
    confirmNewPassword?: string
  }>(event)
  const payload = detail?.payload

  if (!deps.getState().sessionUser) {
    detail?.respond?.({ ok: false, errorMessage: 'You are not signed in.' })
    return true
  }

  void submitSettingsRequest({
    url: '/auth/password',
    method: 'POST',
    body: serializeAuthUpdatePasswordRequest({
      current_password: payload?.currentPassword ?? '',
      new_password: payload?.newPassword ?? '',
      confirm_new_password: payload?.confirmNewPassword ?? '',
    }),
    fallbackMessage: 'Unable to update password right now.',
    respond: detail?.respond,
    deps,
    success: { invalidatesSession: true },
  })
  return true
}

const settingsActionHandlers = new Map<string, SettingsActionHandler>([
  ['save-display-name', saveDisplayName],
  ['save-favorite-gym', saveFavoriteGym],
  ['save-max-load', saveMaxLoad],
  [
    'save-set-drop-percent',
    saveSuggestionPreference(
      'setDropPercent',
      'set_drop_percent',
      'Set drop',
      0,
      30,
    ),
  ],
  [
    'save-progression-gap-days',
    saveSuggestionPreference(
      'progressionGapDays',
      'progression_gap_days',
      'Progression gap',
      1,
      365,
    ),
  ],
  ['save-password', savePassword],
])

export const handleSettingsAction = (
  event: Event,
  action: string,
  deps: Dependencies,
): boolean => settingsActionHandlers.get(action)?.(event, deps) ?? false
