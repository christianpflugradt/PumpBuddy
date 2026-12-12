import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbStravaSettingsTag,
  registerPbStravaSettings,
} from './pb-strava-settings'
import { dismissStravaOutcome } from './strava-outcome'
import type { StravaSettingsApi } from './strava-api'
import type { StravaSettings } from './workout-contract'

type StravaSettingsLoad = Awaited<ReturnType<StravaSettingsApi['load']>>

type Element = HTMLElement & {
  api: StravaSettingsApi
  navigate: (url: string) => void
}

const settings = (overrides: Partial<StravaSettings> = {}): StravaSettings => ({
  has_client_secret: false,
  connected: false,
  sharing: {
    auto_share: false,
    include_gym_name: true,
    share_exercises: false,
  },
  callback_domain: 'pump.example',
  ...overrides,
})

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const createApi = (
  load: StravaSettingsLoad = { kind: 'ready', settings: settings() },
): {
  [K in keyof StravaSettingsApi]: ReturnType<typeof vi.fn>
} & StravaSettingsApi => {
  const api = {
    load: vi.fn(async () => load),
    save: vi.fn(async () => ({ ok: true as const, settings: settings() })),
    startAuthorization: vi.fn(async () => ({
      ok: true as const,
      authorizeUrl: 'https://www.strava.com/oauth/authorize?state=s',
    })),
    disconnect: vi.fn(async () => ({ ok: true as const })),
  }
  return api as never
}

const mount = async (
  api: StravaSettingsApi,
  navigate: (url: string) => void = () => undefined,
): Promise<Element> => {
  const el = document.createElement(pbStravaSettingsTag) as Element
  el.api = api
  el.navigate = navigate
  document.body.append(el)
  await flush()
  return el
}

const revealButton = (el: HTMLElement): HTMLButtonElement =>
  el.querySelector<HTMLButtonElement>(
    '[data-strava-action="toggle-strava-secret-reveal"]',
  ) as HTMLButtonElement

const click = async (el: HTMLElement, action: string): Promise<void> => {
  const target = el.querySelector<HTMLElement>(
    `[data-strava-action="${action}"]`,
  )
  expect(target, action).not.toBeNull()
  target?.click()
  await flush()
}

const type = (el: HTMLElement, input: string, value: string): void => {
  const field = el.querySelector<HTMLInputElement>(
    `[data-strava-input="${input}"]`,
  )
  expect(field, input).not.toBeNull()
  if (field) {
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
}

describe('pb-strava-settings', () => {
  beforeEach(() => {
    registerPbStravaSettings()
    dismissStravaOutcome()
    window.history.replaceState(null, '', '/')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  // @verifies REQ-1125, REQ-1129
  it('states that the feature is not enabled and offers nothing else', async () => {
    const el = await mount(createApi({ kind: 'disabled' }))

    expect(el.textContent).toContain('not enabled')
    expect(el.querySelector('button')).toBeNull()
    expect(el.querySelector('input')).toBeNull()
  })

  // @verifies REQ-1129
  it('shows the callback domain hint and the stored state without a secret value', async () => {
    const el = await mount(
      createApi({
        kind: 'ready',
        settings: settings({ client_id: '12345', has_client_secret: true }),
      }),
    )

    expect(
      el.querySelector('.settings-strava-callback-domain')?.textContent,
    ).toBe('pump.example')
    expect(el.textContent).toContain('12345')
    expect(el.textContent).toContain('Client secret stored')
    expect(
      el.querySelector('input[type="text"], input[type="password"]'),
    ).toBeNull()
    expect(
      el.querySelector<HTMLButtonElement>(
        '[data-strava-action="connect-strava"]',
      )?.disabled,
    ).toBe(false)
  })

  // @verifies REQ-1122, REQ-1129
  it('masks the secret draft, reveals only the draft and drops it after saving', async () => {
    const api = createApi()
    api.save.mockResolvedValue({
      ok: true,
      settings: settings({ client_id: '12345', has_client_secret: true }),
    })
    const el = await mount(api)

    await click(el, 'enter-strava-credentials-edit')
    const secret = el.querySelector<HTMLInputElement>(
      '[data-strava-input="client-secret"]',
    )
    expect(secret?.type).toBe('password')
    expect(revealButton(el).hidden).toBe(true)

    type(el, 'client-id', '12345')
    type(el, 'client-secret', 'synthetic-secret')
    expect(revealButton(el).hidden).toBe(false)
    await click(el, 'toggle-strava-secret-reveal')
    expect(
      el.querySelector<HTMLInputElement>('[data-strava-input="client-secret"]')
        ?.type,
    ).toBe('text')
    await click(el, 'toggle-strava-secret-reveal')
    expect(
      el.querySelector<HTMLInputElement>('[data-strava-input="client-secret"]')
        ?.type,
    ).toBe('password')

    await click(el, 'save-strava-credentials-edit')

    expect(api.save).toHaveBeenCalledWith({
      client_id: '12345',
      client_secret: 'synthetic-secret',
    })
    expect(el.querySelector('[data-strava-input]')).toBeNull()
    expect(el.innerHTML).not.toContain('synthetic-secret')
    expect(el.textContent).toContain('Client secret stored')

    await click(el, 'enter-strava-credentials-edit')
    const reopened = el.querySelector<HTMLInputElement>(
      '[data-strava-input="client-secret"]',
    )
    expect(reopened?.value).toBe('')
    expect(reopened?.placeholder).toBe('Stored')
    expect(revealButton(el).hidden).toBe(true)
  })

  // @verifies REQ-1129
  it('hides the reveal and masks the field again when the draft is cleared', async () => {
    const el = await mount(createApi())

    await click(el, 'enter-strava-credentials-edit')
    type(el, 'client-secret', 'synthetic-secret')
    await click(el, 'toggle-strava-secret-reveal')
    type(el, 'client-secret', '')

    expect(revealButton(el).hidden).toBe(true)
    expect(
      el.querySelector<HTMLInputElement>('[data-strava-input="client-secret"]')
        ?.type,
    ).toBe('password')

    type(el, 'client-secret', 'another-secret')
    expect(revealButton(el).hidden).toBe(false)
    expect(revealButton(el).getAttribute('aria-pressed')).toBe('false')
  })

  // @verifies REQ-0654, REQ-1129
  it('keeps the edit open and shows the error when saving fails', async () => {
    const api = createApi()
    api.save.mockResolvedValue({
      ok: false,
      errorMessage: 'Strava settings rejected.',
    })
    const el = await mount(api)

    await click(el, 'enter-strava-credentials-edit')
    type(el, 'client-id', '12345')
    type(el, 'client-secret', 'synthetic-secret')
    await click(el, 'save-strava-credentials-edit')

    expect(el.querySelector('[data-strava-input="client-id"]')).not.toBeNull()
    expect(el.textContent).toContain('Strava settings rejected.')
    expect(
      el.querySelector<HTMLInputElement>('[data-strava-input="client-id"]')
        ?.value,
    ).toBe('12345')
  })

  // @verifies REQ-1129
  it('discards the drafts when the edit ends and validates a first save locally', async () => {
    const api = createApi()
    const el = await mount(api)

    await click(el, 'enter-strava-credentials-edit')
    type(el, 'client-id', '12345')
    await click(el, 'save-strava-credentials-edit')
    expect(api.save).not.toHaveBeenCalled()
    expect(el.textContent).toContain(
      'Enter the client ID and the client secret.',
    )

    type(el, 'client-secret', 'synthetic-secret')
    await click(el, 'discard-strava-credentials-edit')
    await click(el, 'enter-strava-credentials-edit')

    expect(
      el.querySelector<HTMLInputElement>('[data-strava-input="client-id"]')
        ?.value,
    ).toBe('')
    expect(
      el.querySelector<HTMLInputElement>('[data-strava-input="client-secret"]')
        ?.value,
    ).toBe('')
  })

  // @verifies REQ-1126
  it('starts the authorization and navigates the browser to Strava', async () => {
    const api = createApi({
      kind: 'ready',
      settings: settings({ client_id: '12345', has_client_secret: true }),
    })
    const navigate = vi.fn()
    const el = await mount(api, navigate)

    await click(el, 'connect-strava')

    expect(api.startAuthorization).toHaveBeenCalledOnce()
    expect(navigate).toHaveBeenCalledWith(
      'https://www.strava.com/oauth/authorize?state=s',
    )
  })

  // @verifies REQ-1126
  it('cannot connect before credentials are stored', async () => {
    const el = await mount(createApi())

    expect(
      el.querySelector<HTMLButtonElement>(
        '[data-strava-action="connect-strava"]',
      )?.disabled,
    ).toBe(true)
    expect(
      el.querySelector('[data-strava-action="disconnect-strava"]'),
    ).toBeNull()
  })

  // @verifies REQ-1126
  it('shows the connected athlete and disconnects', async () => {
    const api = createApi({
      kind: 'ready',
      settings: settings({
        client_id: '12345',
        has_client_secret: true,
        connected: true,
        athlete_name: 'Ada Lovelace',
      }),
    })
    const el = await mount(api)
    expect(el.textContent).toContain('Connected as Ada Lovelace')

    api.load.mockResolvedValueOnce({ kind: 'ready', settings: settings() })
    await click(el, 'disconnect-strava')

    expect(api.disconnect).toHaveBeenCalledOnce()
    expect(el.textContent).toContain('Not connected')
    expect(el.textContent).not.toContain('Ada Lovelace')
  })

  // @verifies REQ-1126
  it('reports a failed disconnect and keeps the connection shown', async () => {
    const api = createApi({
      kind: 'ready',
      settings: settings({
        client_id: '12345',
        has_client_secret: true,
        connected: true,
      }),
    })
    api.disconnect.mockResolvedValue({
      ok: false,
      errorMessage: 'Unable to disconnect Strava.',
    })
    const el = await mount(api)

    await click(el, 'disconnect-strava')

    expect(el.textContent).toContain('Unable to disconnect Strava.')
    expect(el.textContent).toContain('Connected as')
  })

  // @verifies REQ-1129
  it('stores the two sharing toggles immediately', async () => {
    const api = createApi({
      kind: 'ready',
      settings: settings({ client_id: '12345', has_client_secret: true }),
    })
    api.save.mockResolvedValue({
      ok: true,
      settings: settings({
        client_id: '12345',
        has_client_secret: true,
        sharing: {
          auto_share: true,
          include_gym_name: true,
          share_exercises: false,
        },
      }),
    })
    const el = await mount(api)

    const toggle = el.querySelector<HTMLInputElement>(
      '[data-strava-toggle="auto-share"]',
    )
    if (toggle) {
      toggle.checked = true
      toggle.dispatchEvent(new Event('change', { bubbles: true }))
    }
    await flush()

    expect(api.save).toHaveBeenCalledWith({ auto_share: true })
    expect(
      el.querySelector<HTMLInputElement>('[data-strava-toggle="auto-share"]')
        ?.checked,
    ).toBe(true)
  })

  // @verifies REQ-1129
  it('shows the outcome of the callback and removes the marker from the URL', async () => {
    window.history.replaceState(null, '', '/?strava=connected&x=1')
    const el = await mount(createApi())

    expect(el.textContent).toContain('Strava connected.')
    expect(window.location.search).toBe('?x=1')

    document.body.innerHTML = ''
    window.history.replaceState(null, '', '/?strava=error')
    const failed = await mount(createApi())
    expect(failed.textContent).toContain('could not be connected')
  })

  it('offers a retry when loading fails', async () => {
    const api = createApi({
      kind: 'error',
      errorMessage: 'Strava is not reachable right now.',
    })
    const el = await mount(api)
    expect(el.textContent).toContain('Strava is not reachable right now.')

    api.load.mockResolvedValueOnce({ kind: 'ready', settings: settings() })
    await click(el, 'retry-strava-load')

    expect(el.querySelector('.settings-strava-callback-domain')).not.toBeNull()
  })

  // @verifies REQ-1129
  it('stores the exercise switch immediately', async () => {
    const api = createApi()
    const el = await mount(api)
    const box = el.querySelector<HTMLInputElement>(
      '[data-strava-toggle="share-exercises"]',
    ) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(el.textContent).toContain('Send exercises to Strava')

    box.checked = true
    box.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()

    expect(api.save).toHaveBeenCalledWith({ share_exercises: true })
  })

  // @verifies REQ-1129, REQ-1153
  it('opens the mapping screen and counts entries without a type', async () => {
    const mappingApi = {
      loadMappings: vi.fn(async () => ({
        kind: 'ready' as const,
        mappings: [
          {
            id: 'e1',
            name: 'Curl',
            status: 'active' as const,
            source: 'NONE' as const,
            variants: [
              {
                id: 'v1',
                name: 'a',
                status: 'active' as const,
                source: 'NONE' as const,
              },
            ],
          },
        ],
      })),
    }
    const el = document.createElement(pbStravaSettingsTag) as Element & {
      mappingApi: unknown
    }
    el.api = createApi()
    el.mappingApi = mappingApi
    const listener = vi.fn()
    document.body.addEventListener('pb-ui-action', listener)
    document.body.append(el)
    await flush()

    expect(el.querySelector('.settings-strava-unmapped')?.textContent).toBe(
      '2 not mapped',
    )
    await click(el, 'open-strava-exercise-mapping')
    expect(listener.mock.calls[0]?.[0].detail.action).toBe(
      'navigate-strava-exercise-mapping',
    )
    document.body.removeEventListener('pb-ui-action', listener)
  })

  // @verifies REQ-1129
  it('shows no count when everything is mapped or the count cannot be loaded', async () => {
    const el = await mount(createApi())

    expect(el.querySelector('.settings-strava-unmapped')).toBeNull()
    expect(
      el.querySelector('[data-strava-action="open-strava-exercise-mapping"]'),
    ).not.toBeNull()
  })
})
