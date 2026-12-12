import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStravaMappingApi, createStravaSettingsApi } from './strava-api'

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

const coverageUrl = '/api/strava/exercise-mappings/coverage'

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

describe('strava mapping api client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const variant = {
    id: 'v1',
    name: 'Wide',
    status: 'active',
    source: 'MANUAL',
    manual_type: 'CURL',
    effective_type: 'CURL',
  }
  const mapping = {
    id: 'e1',
    name: 'Curl',
    status: 'active',
    source: 'AUTOMATIC',
    effective_type: 'CURL',
    variants: [variant],
  }

  // @verifies REQ-1158
  it('loads the coverage of a plan with and without a gym and never throws', async () => {
    const entry = {
      kind: 'VARIANT',
      id: 'v1',
      name: 'Wide',
      exercise_name: 'Curl',
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, [entry]))
      .mockResolvedValueOnce(respond(200, []))
      .mockResolvedValueOnce(respond(503, { message: 'off' }))
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', fetchMock)
    const api = createStravaMappingApi()

    expect(
      await api.loadCoverage({ trainingPlanId: 'p 1', gymId: 'g1' }),
    ).toEqual({
      kind: 'ready',
      entries: [entry],
    })
    expect(
      await api.loadCoverage({ trainingPlanId: 'p1', gymId: null }),
    ).toEqual({
      kind: 'ready',
      entries: [],
    })
    expect(await api.loadCoverage({ trainingPlanId: 'p1' })).toEqual({
      kind: 'disabled',
    })
    expect((await api.loadCoverage({ trainingPlanId: 'p1' })).kind).toBe(
      'error',
    )
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${coverageUrl}?trainingPlanId=p+1&gymId=g1`,
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      `${coverageUrl}?trainingPlanId=p1`,
    )
  })

  // @verifies REQ-1148
  it('loads the catalog and the mappings and treats 503 as disabled', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, [mapping]))
      .mockResolvedValueOnce(respond(200, [{ key: 'CURL', label: 'Curl' }]))
      .mockResolvedValueOnce(respond(503, { message: 'off' }))
      .mockResolvedValueOnce(respond(500, { message: 'broken' }))
      .mockResolvedValueOnce(respond(200, [{ nope: 1 }]))
    vi.stubGlobal('fetch', fetchMock)
    const api = createStravaMappingApi()

    const mappings = await api.loadMappings()
    expect(mappings.kind === 'ready' && mappings.mappings[0]?.name).toBe('Curl')
    const types = await api.loadTypes()
    expect(types.kind === 'ready' && types.types).toEqual([
      { key: 'CURL', label: 'Curl' },
    ])
    expect(await api.loadMappings()).toEqual({ kind: 'disabled' })
    expect(await api.loadTypes()).toEqual({
      kind: 'error',
      errorMessage: 'broken',
    })
    expect((await api.loadMappings()).kind).toBe('error')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/strava/exercise-mappings')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/strava/exercise-types')
  })

  // @verifies REQ-1152
  it('puts and deletes mappings per exercise and per variant', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, mapping))
      .mockResolvedValueOnce(respond(200, variant))
      .mockResolvedValueOnce(respond(200, mapping))
      .mockResolvedValueOnce(respond(400, { message: 'unknown type' }))
    vi.stubGlobal('fetch', fetchMock)
    const api = createStravaMappingApi()

    expect(
      await api.setType({ kind: 'exercise', id: 'e1' }, 'CURL'),
    ).toMatchObject({ ok: true, exercise: { id: 'e1' } })
    expect(
      await api.setType({ kind: 'variant', id: 'v1' }, 'CURL'),
    ).toMatchObject({ ok: true, variant: { id: 'v1' } })
    expect(await api.resetType({ kind: 'exercise', id: 'e1' })).toMatchObject({
      ok: true,
    })
    expect(await api.resetType({ kind: 'variant', id: 'v1' })).toEqual({
      ok: false,
      errorMessage: 'unknown type',
    })

    const call = (index: number): [string, RequestInit] =>
      fetchMock.mock.calls[index] as [string, RequestInit]
    expect(call(0)[0]).toBe('/api/strava/exercise-mappings/exercises/e1')
    expect(call(0)[1].method).toBe('PUT')
    expect(JSON.parse(String(call(0)[1].body))).toEqual({
      exercise_type: 'CURL',
    })
    expect(call(1)[0]).toBe('/api/strava/exercise-mappings/variants/v1')
    expect(call(2)[1].method).toBe('DELETE')
  })

  // @verifies REQ-1152
  it('reports a network failure as a save error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

    expect(
      await createStravaMappingApi().setType(
        { kind: 'exercise', id: 'e1' },
        'X',
      ),
    ).toEqual({
      ok: false,
      errorMessage: 'Unable to save the exercise mapping.',
    })
  })
})
