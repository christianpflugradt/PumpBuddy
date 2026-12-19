import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  mergeSessionUser,
  parseExerciseSummaries,
  parseGymSummaries,
  parseGymSummary,
  parseSessionUserResponse,
  parseTrainingPlanOptionsResponse,
  parseWorkoutHistoryListResponse,
  parseWorkoutSummary,
  serializeAuthIncrementSideMenuMiddleClickRequest,
  serializeAuthLoginRequest,
  serializeAuthSessionUpdateRequest,
  serializeAuthUpdatePasswordRequest,
  serializeConfirmActiveWorkoutSetRequest,
  serializeCreateActiveWorkoutRequest,
  serializeCreateWorkoutRequest,
  serializeTrainingPlanDefinitionRequest,
} from './openapi-contract'
import type { TrainingPlanDefinitionRequest } from './workout-contract'
import type { SessionUser } from './workout-types'

const withoutUndefined = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value))

const sessionPayload = (user: Record<string, unknown> | null) => ({
  authenticated: true,
  user,
})

// @verifies REQ-1202
it('preserves omitted, cleared and zero set drop values in plan save requests', () => {
  const exercise = { exercise_id: 'exercise-1', allowed_variant_ids: ['v1'] }
  const guidance = {
    exercise_id: exercise.exercise_id,
    defaults: { rep_min: 8, rep_max: 12, target_sets: 3 },
    variant_overrides: [],
  }
  for (const override of [
    {},
    { set_drop_percent: null },
    { set_drop_percent: 0 },
  ]) {
    const request: TrainingPlanDefinitionRequest = {
      name: 'Plan',
      exercises: [exercise],
      guidance: { exercises: [{ ...guidance, ...override }] },
    }
    expect(
      withoutUndefined(serializeTrainingPlanDefinitionRequest(request)),
    ).toEqual(request)
  }
})

describe('openapi-contract response adapters', () => {
  // @verifies REQ-1011
  it('exposes timestamps of parsed responses as ISO strings', () => {
    const summary = parseWorkoutSummary({
      id: 'w1',
      training_plan_id: 'p1',
      training_plan_name: 'Plan',
      gym_id: null,
      gym_name: null,
      started_at: '2026-04-17T10:00:00Z',
      completed_at: '2026-04-17T10:45:00Z',
      exercise_count: 1,
      completed_set_count: 1,
      workout_progress_status: 'AVAILABLE',
    })
    const gym = parseGymSummary({
      id: 'g1',
      name: 'Gym',
      status: 'active',
      last_visited_at: '2026-04-18T08:00:00Z',
    })

    expect(summary.started_at).toBe('2026-04-17T10:00:00.000Z')
    expect(summary.completed_at).toBe('2026-04-17T10:45:00.000Z')
    expect(gym.last_visited_at).toBe('2026-04-18T08:00:00.000Z')
  })

  // @verifies REQ-1012
  it('rejects a list response that is not a JSON array', () => {
    expect(() => parseGymSummaries({ gyms: [] })).toThrow(TypeError)
    expect(() => parseWorkoutHistoryListResponse('[]')).toThrow(TypeError)
    expect(() => parseExerciseSummaries(null)).toThrow(TypeError)
    expect(parseExerciseSummaries([])).toEqual([])
  })

  // @verifies REQ-1051
  it('normalizes missing station fields and timestamps of training plan options', () => {
    const response = parseTrainingPlanOptionsResponse({
      training_plan_id: 'p1',
      gym_id: 'g1',
      exercise_variants: [
        {
          id: 'o1',
          training_plan_exercise_id: 'tpe-1',
          exercise_name: 'Squat',
          exercise_position: 1,
          variant_id: 'v1',
          variant_name: 'Back',
          station_profile_loads_kg: null,
          last_completed_at: '2026-04-17T10:00:00Z',
        },
        {
          id: 'o2',
          training_plan_exercise_id: 'tpe-1',
          exercise_name: 'Squat',
          exercise_position: 1,
          variant_id: 'v2',
          variant_name: 'Front',
          station_id: 's1',
          station_name: 'Rack',
          station_profile_loads_kg: [20, 25],
          last_completed_at: null,
        },
      ],
    })

    const [first, second] = response.exercise_variants ?? []
    expect(first).toMatchObject({
      station_id: null,
      station_name: null,
      station_profile_loads_kg: [],
      last_completed_at: '2026-04-17T10:00:00.000Z',
    })
    expect(second).toMatchObject({
      station_id: 's1',
      station_name: 'Rack',
      station_profile_loads_kg: [20, 25],
      last_completed_at: null,
    })
  })
})

describe('openapi-contract session adapter', () => {
  const fullUser = {
    id: 'u1',
    display_name: 'Ada',
    max_load_kg: 200,
    set_drop_percent: 0,
    progression_gap_days: 42,
    login: 'ada',
    registration_date: '2026-01-02T03:04:05Z',
    favorite_gym_id: 'g1',
    side_menu_middle_click_counts: {
      progress: 1,
      history: 2,
      exercises: 3,
      training_plans: 4,
      gyms: 5,
    },
  }

  // @verifies REQ-1039
  it('returns no session user for an unauthenticated session', () => {
    expect(
      parseSessionUserResponse({ authenticated: false, user: null }),
    ).toBeNull()
    expect(parseSessionUserResponse({ authenticated: false })).toBeNull()
  })

  // @verifies REQ-1040
  it('returns no session user when the user lacks an id or a display name', () => {
    expect(
      parseSessionUserResponse(sessionPayload({ display_name: 'Ada' })),
    ).toBeNull()
    expect(parseSessionUserResponse(sessionPayload({ id: 'u1' }))).toBeNull()
    expect(
      parseSessionUserResponse(sessionPayload({ id: 'u1', display_name: 7 })),
    ).toBeNull()
    expect(parseSessionUserResponse(sessionPayload(null))).toBeNull()
  })

  // @verifies REQ-1041
  it('maps every profile field of an authenticated session into the renderer model', () => {
    expect(parseSessionUserResponse(sessionPayload(fullUser))).toEqual({
      id: 'u1',
      displayName: 'Ada',
      maxLoadKg: 200,
      setDropPercent: 0,
      progressionGapDays: 42,
      login: 'ada',
      registrationDate: '2026-01-02T03:04:05.000Z',
      favoriteGymId: 'g1',
      sideMenuMiddleClickCounts: {
        progress: 1,
        history: 2,
        exercises: 3,
        'training-plans': 4,
        gyms: 5,
      },
    })
  })

  // @verifies REQ-1041
  it('leaves optional profile fields out when the session does not provide them', () => {
    const sessionUser = parseSessionUserResponse(
      sessionPayload({ id: 'u1', display_name: 'Ada', login: null }),
    )

    expect(sessionUser).toEqual({ id: 'u1', displayName: 'Ada' })
    expect(Object.keys(sessionUser ?? {})).toEqual(['id', 'displayName'])
  })

  // @verifies REQ-1042
  it('keeps an explicit null favorite gym and leaves an absent one absent', () => {
    const cleared = parseSessionUserResponse(
      sessionPayload({ id: 'u1', display_name: 'Ada', favorite_gym_id: null }),
    )
    const absent = parseSessionUserResponse(
      sessionPayload({ id: 'u1', display_name: 'Ada' }),
    )

    expect(cleared).toHaveProperty('favoriteGymId', null)
    expect(absent).not.toHaveProperty('favoriteGymId')
  })

  // @verifies REQ-1043
  it('takes side menu counts over only when the session payload carries them', () => {
    const withCounts = parseSessionUserResponse(sessionPayload(fullUser))
    const withInvalidCounts = parseSessionUserResponse(
      sessionPayload({
        ...fullUser,
        side_menu_middle_click_counts: { progress: -1 },
      }),
    )
    const withoutCounts = parseSessionUserResponse(
      sessionPayload({ id: 'u1', display_name: 'Ada' }),
    )

    expect(withCounts?.sideMenuMiddleClickCounts?.['training-plans']).toBe(4)
    expect(withInvalidCounts?.sideMenuMiddleClickCounts).toEqual({
      progress: 0,
      history: 0,
      exercises: 0,
      'training-plans': 0,
      gyms: 0,
    })
    expect(withoutCounts).not.toHaveProperty('sideMenuMiddleClickCounts')
  })
})

describe('openapi-contract mergeSessionUser', () => {
  const current: SessionUser = {
    id: 'u1',
    displayName: 'Ada',
    maxLoadKg: 100,
    setDropPercent: 0,
    progressionGapDays: 42,
    login: 'ada',
    registrationDate: '2026-01-02T03:04:05.000Z',
    favoriteGymId: 'g1',
    sideMenuMiddleClickCounts: {
      progress: 1,
      history: 0,
      exercises: 0,
      'training-plans': 0,
      gyms: 0,
    },
  }

  // @verifies REQ-1044
  it('keeps the current session user when no refreshed one is available', () => {
    expect(mergeSessionUser(current, null)).toBe(current)
  })

  // @verifies REQ-1045
  it('does not replace the identity with an empty id or a blank display name', () => {
    const merged = mergeSessionUser(current, { id: '', displayName: '   ' })

    expect(merged.id).toBe('u1')
    expect(merged.displayName).toBe('Ada')
  })

  // @verifies REQ-1046
  it('retains current profile fields that the refreshed session user omits', () => {
    const merged = mergeSessionUser(current, {
      id: 'u2',
      displayName: 'Grace',
    })

    expect(merged).toEqual({ ...current, id: 'u2', displayName: 'Grace' })
  })

  // @verifies REQ-1046
  it('lets a refreshed favorite gym of null clear the current one', () => {
    const merged = mergeSessionUser(current, {
      id: 'u1',
      displayName: 'Ada',
      favoriteGymId: null,
      maxLoadKg: 120,
    })

    expect(merged.favoriteGymId).toBeNull()
    expect(merged.maxLoadKg).toBe(120)
  })
})

describe('openapi-contract request serializers', () => {
  // @verifies REQ-0608
  it('serializes the login request with its login and password', () => {
    expect(serializeAuthLoginRequest('ada', 'synthetic-password')).toEqual({
      login: 'ada',
      password: 'synthetic-password',
    })
  })

  // @verifies REQ-1048
  it('serializes a profile update and omits fields that were not provided', () => {
    expect(
      withoutUndefined(
        serializeAuthSessionUpdateRequest({
          display_name: 'Ada',
          max_load_kg: 150,
          favorite_gym_id: null,
        }),
      ),
    ).toEqual({ display_name: 'Ada', max_load_kg: 150, favorite_gym_id: null })
    expect(
      withoutUndefined(
        serializeAuthSessionUpdateRequest({ display_name: 'Ada' }),
      ),
    ).toEqual({ display_name: 'Ada' })
  })

  // @verifies REQ-1049
  it('serializes a password change with current, new and confirmed password', () => {
    expect(
      serializeAuthUpdatePasswordRequest({
        current_password: 'old-synthetic',
        new_password: 'new-synthetic',
        confirm_new_password: 'new-synthetic',
      }),
    ).toEqual({
      current_password: 'old-synthetic',
      new_password: 'new-synthetic',
      confirm_new_password: 'new-synthetic',
    })
  })

  // @verifies REQ-1050
  it('serializes a side menu middle click with the API screen name', () => {
    expect(
      serializeAuthIncrementSideMenuMiddleClickRequest('training-plans'),
    ).toEqual({ screen: 'training_plans' })
    expect(serializeAuthIncrementSideMenuMiddleClickRequest('gyms')).toEqual({
      screen: 'gyms',
    })
  })

  // @verifies REQ-1052
  it('serializes an active workout start with an ISO start time and a null gym for free mode', () => {
    const freeMode = serializeCreateActiveWorkoutRequest({
      training_plan_id: 'p1',
      gym_id: null,
      started_at: '2026-04-17T10:00:00Z',
    })
    const configuredGym = serializeCreateActiveWorkoutRequest({
      training_plan_id: 'p1',
      gym_id: 'g1',
      started_at: '2026-04-17T10:00:00Z',
    })

    expect(freeMode).toEqual({
      training_plan_id: 'p1',
      gym_id: null,
      started_at: '2026-04-17T10:00:00.000Z',
    })
    expect(configuredGym).toMatchObject({ gym_id: 'g1' })
  })

  // @verifies REQ-1053
  it('leaves unset repetition fields out of a directly created workout', () => {
    const serialized = withoutUndefined(
      serializeCreateWorkoutRequest({
        training_plan_id: 'p1',
        gym_id: null,
        started_at: null,
        completed_at: null,
        exercises: [
          {
            training_plan_exercise_id: 'tpe-1',
            position: 1,
            selected_training_plan_exercise_variant_id: null,
            selected_variant_id: null,
            selected_station_id: null,
            set: { load_value: 20 },
          },
          {
            training_plan_exercise_id: 'tpe-2',
            position: 2,
            selected_training_plan_exercise_variant_id: null,
            selected_variant_id: null,
            selected_station_id: null,
            set: {
              load_value: null,
              repetition_kind: 'SECS',
              repetition_value: 30,
            },
          },
        ],
      }),
    ) as { exercises: Array<{ set: unknown }> }

    expect(serialized.exercises[0]?.set).toEqual({ load_value: 20 })
    expect(serialized.exercises[1]?.set).toEqual({
      load_value: null,
      repetition_kind: 'SECS',
      repetition_value: 30,
    })
  })

  // @verifies REQ-1018
  it('serializes a confirmed set with its load and repetition value only', () => {
    const serialized = serializeConfirmActiveWorkoutSetRequest({
      set: {
        load_value: 12.5,
        repetition_value: 8,
        set_side: 'LEFT',
      } as { load_value: number; repetition_value: number },
    })

    expect(serialized).toEqual({
      set: { load_value: 12.5, repetition_value: 8 },
    })
  })
})

describe('openapi-contract generated model boundary', () => {
  // @verifies REQ-1054
  it('is the only renderer module that imports generated OpenAPI models', () => {
    const sourceDirectory = dirname(fileURLToPath(import.meta.url))
    const importers = readdirSync(sourceDirectory)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter((name) =>
        readFileSync(join(sourceDirectory, name), 'utf8').includes(
          'generated/openapi',
        ),
      )

    expect(importers).toEqual(['openapi-contract.ts'])
  })
})
