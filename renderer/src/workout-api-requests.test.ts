import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  RequestError,
  assessTrainingPlanSave,
  createActiveWorkoutApi,
  createConfiguratorExerciseVariant,
  createConfiguratorStation,
  createExercise,
  createFetchJson,
  createGym,
  createLoadProfile,
  createTrainingPlan,
  deleteConfiguratorExerciseVariant,
  deleteConfiguratorStation,
  deleteExercise,
  deleteGym,
  deleteLoadProfile,
  loadTrainingPlanDetail,
  loadTrainingPlanOptions,
  updateConfiguratorExerciseVariant,
  updateConfiguratorStation,
  updateExercise,
  updateGym,
  updateLoadProfile,
  updateTrainingPlan,
} from './workout-api'

type RecordedCall = [string, RequestInit]

const asFetch = (mock: unknown): typeof fetch => mock as typeof fetch

const jsonResponse = (body: unknown, status = 200) => ({
  ok: true,
  status,
  json: async () => body,
})

const failureResponse = (status: number, body: unknown = {}) => ({
  ok: false,
  status,
  json: async () => body,
})

const callsOf = (mock: ReturnType<typeof vi.fn>): RecordedCall[] =>
  mock.mock.calls as RecordedCall[]

const sentBody = (call: RecordedCall | undefined): unknown =>
  JSON.parse(String(call?.[1].body))

const activeWorkoutPayload = () => ({
  workout: {
    id: 'aw-1',
    training_plan_id: 'plan-1',
    training_plan_name: 'Plan',
    gym_id: null,
    gym_name: null,
    started_at: '2026-04-17T10:00:00.000Z',
    updated_at: '2026-04-17T10:05:00.000Z',
    current_exercise_position: 1,
    total_exercise_count: 1,
    exercises: [],
  },
})

const workoutSummaryPayload = () => ({
  id: 'w1',
  training_plan_id: 'plan-1',
  training_plan_name: 'Plan',
  gym_id: null,
  gym_name: null,
  started_at: '2026-04-17T10:00:00Z',
  completed_at: '2026-04-17T10:45:00Z',
  exercise_count: 1,
  completed_set_count: 1,
  workout_progress_status: 'AVAILABLE',
})

const planDefinition = {
  name: 'Push',
  exercises: [{ exercise_id: 'e1', allowed_variant_ids: ['v1', 'v2'] }],
}

const planDetailPayload = () => ({
  id: 'p',
  name: 'P',
  selected_version_number: 1,
  versions: [],
  selected_gym_id: null,
  is_executable: null,
  execution_status: null,
  execution_summary: null,
  exercises: [],
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('workout-api request building', () => {
  it('posts the current position and parses the postponed workout', async () => {
    const payload = activeWorkoutPayload()
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(payload))

    const response = await createActiveWorkoutApi(
      asFetch(fetchMock),
    ).postponeActiveWorkoutExercise('aw-1', { current_exercise_position: 1 })

    const call = callsOf(fetchMock)[0]
    expect(call?.[0]).toBe('/api/active-workout/aw-1/postpone')
    expect(call?.[1].method).toBe('POST')
    expect(sentBody(call)).toEqual({ current_exercise_position: 1 })
    expect(response.workout.id).toBe('aw-1')
  })

  // @verifies REQ-1004
  it('authenticates through the session cookie only and never sets an authorization header', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({ id: 'g1', name: 'G' }))
      .mockResolvedValueOnce(jsonResponse({}, 204))
      .mockResolvedValueOnce(jsonResponse(activeWorkoutPayload()))

    await createFetchJson(asFetch(fetchMock))('/api/gyms')
    await createGym({ name: 'G' }, asFetch(fetchMock))
    await deleteGym('g1', asFetch(fetchMock))
    await createActiveWorkoutApi(asFetch(fetchMock)).updateActiveWorkout(
      'aw-1',
      { current_exercise_position: 1 },
    )

    for (const [, init] of callsOf(fetchMock)) {
      expect(init.credentials).toBe('same-origin')
      expect(JSON.stringify(init).toLowerCase()).not.toContain('authorization')
      const headerNames = Object.keys(
        (init.headers as Record<string, string> | undefined) ?? {},
      )
      expect(headerNames.every((name) => name === 'content-type')).toBe(true)
    }
  })

  // @verifies REQ-1005
  it('percent-encodes identifiers placed in resource paths', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ id: 'x', name: 'N' }))

    await updateGym('gym/1', { name: 'N' }, asFetch(fetchMock))
    await updateExercise('ex 1', { name: 'N' }, asFetch(fetchMock))
    await updateConfiguratorStation(
      'gym/1',
      'station/1',
      { name: 'N' },
      asFetch(fetchMock),
    )
    await deleteConfiguratorExerciseVariant(
      'ex/1',
      'variant?1',
      asFetch(fetchMock),
    )

    expect(callsOf(fetchMock).map(([url]) => url)).toEqual([
      '/api/gyms/gym%2F1',
      '/api/exercises/ex%201',
      '/api/gyms/gym%2F1/configurator-stations/station%2F1',
      '/api/exercises/ex%2F1/variants/variant%3F1',
    ])
  })

  // @verifies REQ-1007
  it('falls back to a status message when the error body carries no message', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(failureResponse(502, { message: '' }))

    const error = await createFetchJson(asFetch(fetchMock))('/api/gyms').catch(
      (caught: unknown) => caught,
    )

    expect(error).toBeInstanceOf(RequestError)
    expect((error as RequestError).message).toBe(
      'Request failed with status 502',
    )
    expect((error as RequestError).status).toBe(502)
  })

  // @verifies REQ-1008
  it('does not read an error body that the response declares empty', async () => {
    const json = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      headers: new Headers({ 'content-length': '0' }),
      json,
    })

    await expect(
      createFetchJson(asFetch(fetchMock))('/api/gyms'),
    ).rejects.toMatchObject({ status: 500, body: null })
    expect(json).not.toHaveBeenCalled()
  })

  // @verifies REQ-1009
  it('announces an expired session once for every kind of failing request', async () => {
    const dispatchEvent = vi
      .spyOn(window, 'dispatchEvent')
      .mockImplementation(() => true)
    const fetchMock = vi.fn().mockResolvedValue(failureResponse(401))
    const api = createActiveWorkoutApi(asFetch(fetchMock))
    const attempts: Array<() => Promise<unknown>> = [
      () => createFetchJson(asFetch(fetchMock))('/api/gyms'),
      () => api.updateActiveWorkout('aw-1', { current_exercise_position: 1 }),
      () => api.deleteLatestActiveWorkoutSet('aw-1', 1),
      () => api.cancelActiveWorkout('aw-1'),
      () => createGym({ name: 'G' }, asFetch(fetchMock)),
      () => deleteGym('g1', asFetch(fetchMock)),
    ]

    await Promise.all(
      attempts.map((attempt) =>
        expect(attempt()).rejects.toBeInstanceOf(RequestError),
      ),
    )
    expect(dispatchEvent).toHaveBeenCalledTimes(attempts.length)
    expect(dispatchEvent.mock.calls.map(([event]) => event.type)).toEqual(
      attempts.map(() => 'pb-unauthorized'),
    )
  })

  // @verifies REQ-1010
  it('does not announce an expired session for failures other than 401', async () => {
    const dispatchEvent = vi
      .spyOn(window, 'dispatchEvent')
      .mockImplementation(() => true)

    await Promise.all(
      [400, 403, 404, 500].flatMap((status) => {
        const fetchMock = vi.fn().mockResolvedValue(failureResponse(status))
        return [
          expect(
            createFetchJson(asFetch(fetchMock))('/api/gyms'),
          ).rejects.toMatchObject({ status }),
          expect(deleteGym('g1', asFetch(fetchMock))).rejects.toMatchObject({
            status,
          }),
        ]
      }),
    )

    expect(dispatchEvent).not.toHaveBeenCalled()
  })

  // @verifies REQ-1013
  it('adds the gym and version filters to the plan detail request only when they are meaningful', async () => {
    const fetchJson = vi.fn().mockResolvedValue(planDetailPayload())

    await loadTrainingPlanDetail(fetchJson, 'p')
    await loadTrainingPlanDetail(fetchJson, 'p', '   ', 0)
    await loadTrainingPlanDetail(fetchJson, 'p', null, 1.5)
    await loadTrainingPlanDetail(fetchJson, 'p', ' g 1 ', 3)

    expect(fetchJson.mock.calls.map(([url]) => url)).toEqual([
      '/api/training-plans/p',
      '/api/training-plans/p',
      '/api/training-plans/p',
      `/api/training-plans/p?${['gymId=g%201', 'versionNumber=3'].join('&')}`,
    ])
  })

  // @verifies REQ-1014
  it('omits a blank active workout id from the plan options request', async () => {
    const fetchJson = vi.fn().mockResolvedValue({
      training_plan_id: 'p',
      gym_id: 'g',
      exercise_variants: [],
    })

    await loadTrainingPlanOptions(fetchJson, 'p', 'g', '  ')
    await loadTrainingPlanOptions(fetchJson, 'p', 'g', null)

    expect(fetchJson.mock.calls.map(([url]) => url)).toEqual([
      '/api/training-plans/p/options?gymId=g',
      '/api/training-plans/p/options?gymId=g',
    ])
  })

  // @verifies REQ-1018
  it('sends a confirmed set with only its load and repetition value', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(activeWorkoutPayload()))
    const api = createActiveWorkoutApi(asFetch(fetchMock))

    await api.confirmActiveWorkoutSet('aw-1', 2, {
      set: {
        load_value: 12.5,
        repetition_value: 8,
        set_side: 'LEFT',
      } as { load_value: number; repetition_value: number },
    })

    expect(sentBody(callsOf(fetchMock)[0])).toEqual({
      set: { load_value: 12.5, repetition_value: 8 },
    })
  })

  // @verifies REQ-1020
  it('sends exercise option, skip and reopen commands to their exercise scoped paths', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(activeWorkoutPayload()))
    const api = createActiveWorkoutApi(asFetch(fetchMock))

    await api.selectActiveWorkoutExerciseOption('aw-1', 2, {
      training_plan_exercise_variant_id: 'tpev-1',
      selected_station_id: null,
    })
    await api.skipActiveWorkoutExercise('aw-1', 2, {
      skipped_at: '2026-04-17T10:10:00Z',
      current_exercise_position: 3,
    })
    await api.reopenActiveWorkoutExercise('aw-1', {
      current_exercise_position: 2,
    })

    const calls = callsOf(fetchMock)
    expect(calls.map(([url, init]) => [init.method, url])).toEqual([
      ['POST', '/api/active-workout/aw-1/exercises/2/option'],
      ['POST', '/api/active-workout/aw-1/exercises/2/skip'],
      ['POST', '/api/active-workout/aw-1/reopen'],
    ])
    expect(sentBody(calls[0])).toEqual({
      training_plan_exercise_variant_id: 'tpev-1',
      selected_station_id: null,
    })
    expect(sentBody(calls[1])).toEqual({
      skipped_at: '2026-04-17T10:10:00.000Z',
      current_exercise_position: 3,
    })
    expect(sentBody(calls[2])).toEqual({ current_exercise_position: 2 })
  })

  // @verifies REQ-1021
  it('starts, repositions and completes an active workout through its lifecycle endpoints', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(activeWorkoutPayload()))
      .mockResolvedValueOnce(jsonResponse(activeWorkoutPayload()))
      .mockResolvedValueOnce(jsonResponse(workoutSummaryPayload()))
    const api = createActiveWorkoutApi(asFetch(fetchMock))

    await api.createActiveWorkout({
      training_plan_id: 'plan-1',
      gym_id: 'gym-1',
      started_at: '2026-04-17T10:00:00Z',
    })
    await api.updateActiveWorkout('aw-1', { current_exercise_position: 3 })
    const summary = await api.completeActiveWorkout('aw-1', {
      completed_at: '2026-04-17T10:45:00Z',
      utc_offset_minutes: 120,
    })

    const calls = callsOf(fetchMock)
    expect(calls.map(([url, init]) => [init.method, url])).toEqual([
      ['POST', '/api/active-workout'],
      ['PUT', '/api/active-workout/aw-1'],
      ['POST', '/api/active-workout/aw-1/complete'],
    ])
    expect(sentBody(calls[0])).toEqual({
      training_plan_id: 'plan-1',
      gym_id: 'gym-1',
      started_at: '2026-04-17T10:00:00.000Z',
    })
    expect(sentBody(calls[1])).toEqual({ current_exercise_position: 3 })
    expect(sentBody(calls[2])).toEqual({
      completed_at: '2026-04-17T10:45:00.000Z',
      utc_offset_minutes: 120,
    })
    expect(summary.id).toBe('w1')
  })

  // @verifies REQ-1136
  it('shares a workout on Strava with the UTC offset', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ status: 'SHARED', strava_activity_id: 42 }),
      )

    const share = await createActiveWorkoutApi(
      asFetch(fetchMock),
    ).shareWorkoutOnStrava('w 1', { utc_offset_minutes: -330 })

    const calls = callsOf(fetchMock)
    expect([calls[0]?.[0], calls[0]?.[1].method]).toEqual([
      '/api/workouts/w%201/strava-share',
      'POST',
    ])
    expect(sentBody(calls[0])).toEqual({ utc_offset_minutes: -330 })
    expect(share).toEqual({ status: 'SHARED', strava_activity_id: 42 })
  })

  // @verifies REQ-1136
  it('answers the existing share when Strava sharing conflicts', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ status: 'SHARED', strava_activity_id: 42 }),
    })

    await expect(
      createActiveWorkoutApi(asFetch(fetchMock)).shareWorkoutOnStrava('w1', {
        utc_offset_minutes: 0,
      }),
    ).resolves.toEqual({ status: 'SHARED', strava_activity_id: 42 })
  })

  // @verifies REQ-1136
  it('rejects a refused Strava share with its request error', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(failureResponse(400, { message: 'No start time' }))

    await expect(
      createActiveWorkoutApi(asFetch(fetchMock)).shareWorkoutOnStrava('w1', {
        utc_offset_minutes: 0,
      }),
    ).rejects.toMatchObject({ status: 400 })
  })

  // @verifies REQ-1022
  it('resolves a cancelled active workout without reading a response body', async () => {
    const json = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204, json })

    await expect(
      createActiveWorkoutApi(asFetch(fetchMock)).cancelActiveWorkout('aw-1'),
    ).resolves.toBeUndefined()
    expect(json).not.toHaveBeenCalled()
  })

  // @verifies REQ-1024
  it('saves and assesses a training plan definition with one payload shape', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          training_plan_id: 'p/1',
          version_number: 2,
          created_new_version: true,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          training_plan_id: 'p/1',
          version_number: 3,
          created_new_version: false,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ creates_new_version: true }))

    await createTrainingPlan(planDefinition, asFetch(fetchMock))
    await updateTrainingPlan('p/1', planDefinition, asFetch(fetchMock))
    const impact = await assessTrainingPlanSave(
      'p/1',
      planDefinition,
      asFetch(fetchMock),
    )

    const calls = callsOf(fetchMock)
    expect(calls.map(([url, init]) => [init.method, url])).toEqual([
      ['POST', '/api/training-plans'],
      ['PUT', '/api/training-plans/p%2F1'],
      ['POST', '/api/training-plans/p%2F1/save-impact'],
    ])
    for (const call of calls) {
      expect(sentBody(call)).toEqual(planDefinition)
    }
    expect(impact.creates_new_version).toBe(true)
  })

  // @verifies REQ-1025
  it('creates catalog entities with POST and updates them with PATCH', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ id: 'x', name: 'N' }))
    const fetchImpl = asFetch(fetchMock)

    await createLoadProfile(
      {
        name: 'P',
        weight_unit: 'KG',
        definition: { kind: 'fixed_list', values: [10, 20] },
      },
      fetchImpl,
    )
    await updateLoadProfile('p1', { name: 'P2' }, fetchImpl)
    await createGym({ name: 'G' }, fetchImpl)
    await updateGym('g1', { name: 'G2' }, fetchImpl)
    await createExercise({ name: 'E' }, fetchImpl)
    await updateExercise('e1', { name: 'E2' }, fetchImpl)
    await createConfiguratorExerciseVariant(
      'e1',
      {
        name: 'V',
        requires_station: false,
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
        repetition_kind: 'REPS',
      },
      fetchImpl,
    )
    await updateConfiguratorExerciseVariant(
      'e1',
      'v1',
      { name: 'V2' },
      fetchImpl,
    )
    await createConfiguratorStation(
      'g1',
      { name: 'S', load_profile_id: 'p1' },
      fetchImpl,
    )
    await updateConfiguratorStation('g1', 's1', { name: 'S2' }, fetchImpl)

    const calls = callsOf(fetchMock)
    expect(calls.map(([url, init]) => [init.method, url])).toEqual([
      ['POST', '/api/load-profiles'],
      ['PATCH', '/api/load-profiles/p1'],
      ['POST', '/api/gyms'],
      ['PATCH', '/api/gyms/g1'],
      ['POST', '/api/exercises'],
      ['PATCH', '/api/exercises/e1'],
      ['POST', '/api/exercises/e1/variants'],
      ['PATCH', '/api/exercises/e1/variants/v1'],
      ['POST', '/api/gyms/g1/configurator-stations'],
      ['PATCH', '/api/gyms/g1/configurator-stations/s1'],
    ])
    for (const [, init] of calls) {
      expect(init.headers).toEqual({ 'content-type': 'application/json' })
    }
  })

  // @verifies REQ-1026
  it('deletes catalog entities with a body-less DELETE request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, 204))
    const fetchImpl = asFetch(fetchMock)

    await deleteLoadProfile('p1', fetchImpl)
    await deleteGym('g1', fetchImpl)
    await deleteExercise('e1', fetchImpl)
    await deleteConfiguratorExerciseVariant('e1', 'v1', fetchImpl)
    await deleteConfiguratorStation('g1', 's1', fetchImpl)

    const calls = callsOf(fetchMock)
    expect(calls.map(([url]) => url)).toEqual([
      '/api/load-profiles/p1',
      '/api/gyms/g1',
      '/api/exercises/e1',
      '/api/exercises/e1/variants/v1',
      '/api/gyms/g1/configurator-stations/s1',
    ])
    for (const [, init] of calls) {
      expect(init).toEqual({ method: 'DELETE', credentials: 'same-origin' })
    }
  })
})
