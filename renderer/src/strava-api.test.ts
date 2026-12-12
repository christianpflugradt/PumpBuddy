import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStravaSettingsApi } from './strava-api'

const respond = (status: number, body?: unknown): Response =>
  new Response(body === undefined ? null : JSON.stringify(body), { status })

const settingsBody = {
  client_id: '12345',
  has_client_secret: true,
  connected: false,
  sharing: {
    auto_share: false,
    include_gym_name: true,
    share_exercises: false,
  },
  callback_domain: 'pump.example',
}

describe('strava api client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // @verifies REQ-1128
  it('parses the settings read model and treats 503 as a disabled feature', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, settingsBody))
      .mockResolvedValueOnce(
        respond(503, { message: 'The Strava integration is not enabled' }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const api = createStravaSettingsApi()

    const ready = await api.load()
    expect(ready.kind === 'ready' && ready.settings.client_id).toBe('12345')
    expect(await api.load()).toEqual({ kind: 'disabled' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/strava/settings')
  })

  // @verifies REQ-1128
  it('sends only the changed fields and reports validation messages', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, settingsBody))
      .mockResolvedValueOnce(
        respond(400, { message: 'client_id must not be blank' }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const api = createStravaSettingsApi()

    expect(await api.save({ auto_share: true })).toMatchObject({ ok: true })
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(init.method).toBe('PUT')
    expect(JSON.parse(String(init.body))).toEqual({ auto_share: true })

    expect(await api.save({ client_id: ' ' })).toEqual({
      ok: false,
      errorMessage: 'client_id must not be blank',
    })
  })

  // @verifies REQ-1128
  it('starts the authorization, disconnects and signals an invalidated session', async () => {
    const unauthorized = vi.fn()
    window.addEventListener('pb-unauthorized', unauthorized)
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        respond(200, {
          authorize_url: 'https://www.strava.com/oauth/authorize',
        }),
      )
      .mockResolvedValueOnce(respond(204))
      .mockResolvedValueOnce(respond(401))
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', fetchMock)
    const api = createStravaSettingsApi()

    expect(await api.startAuthorization()).toEqual({
      ok: true,
      authorizeUrl: 'https://www.strava.com/oauth/authorize',
    })
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'POST' })
    expect(await api.disconnect()).toEqual({ ok: true })
    expect(await api.disconnect()).toMatchObject({ ok: false })
    expect(unauthorized).toHaveBeenCalledOnce()
    expect(await api.disconnect()).toEqual({
      ok: false,
      errorMessage: 'Unable to disconnect Strava.',
    })
    window.removeEventListener('pb-unauthorized', unauthorized)
  })
})
