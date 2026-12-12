import { describe, expect, it, vi } from 'vitest'
import type { StravaMappingApi, StravaSettingsApi } from './strava-api'
import { createStravaStartCheck } from './strava-start-check'
import type { StravaSettings } from './workout-contract'

const settings = (
  connected: boolean,
  shareExercises: boolean,
): StravaSettings => ({
  has_client_secret: true,
  connected,
  sharing: {
    auto_share: false,
    include_gym_name: false,
    share_exercises: shareExercises,
  },
  callback_domain: 'pump.example',
})

const entry = {
  kind: 'EXERCISE',
  id: 'e1',
  name: 'Zottman',
  exercise_name: 'Zottman',
} as const

const build = (
  load: Awaited<ReturnType<StravaSettingsApi['load']>>,
  coverage: Awaited<ReturnType<StravaMappingApi['loadCoverage']>>,
) => {
  const loadCoverage = vi.fn().mockResolvedValue(coverage)
  const check = createStravaStartCheck(
    { load: vi.fn().mockResolvedValue(load) } as unknown as StravaSettingsApi,
    { loadCoverage } as unknown as StravaMappingApi,
  )
  return { check, loadCoverage }
}

describe('strava start check', () => {
  // @verifies REQ-1159
  it('returns the unmapped entries while connected and sharing exercises', async () => {
    const { check, loadCoverage } = build(
      { kind: 'ready', settings: settings(true, true) },
      { kind: 'ready', entries: [entry] },
    )

    expect(await check({ trainingPlanId: 'p1', gymId: 'g1' })).toEqual([entry])
    expect(loadCoverage).toHaveBeenCalledWith({
      trainingPlanId: 'p1',
      gymId: 'g1',
    })
  })

  // @verifies REQ-1159
  it.each([
    ['not connected', { kind: 'ready', settings: settings(false, true) }],
    [
      'exercises not shared',
      { kind: 'ready', settings: settings(true, false) },
    ],
    ['Strava disabled', { kind: 'disabled' }],
    ['settings failing', { kind: 'error', errorMessage: 'x' }],
  ] as const)('does not check when %s', async (_name, load) => {
    const { check, loadCoverage } = build(load, {
      kind: 'ready',
      entries: [entry],
    })

    expect(await check({ trainingPlanId: 'p1', gymId: null })).toEqual([])
    expect(loadCoverage).not.toHaveBeenCalled()
  })

  // @verifies REQ-1159
  it('starts without a dialog when the check fails', async () => {
    const { check } = build(
      { kind: 'ready', settings: settings(true, true) },
      { kind: 'error', errorMessage: 'x' },
    )

    expect(await check({ trainingPlanId: 'p1', gymId: null })).toEqual([])
  })
})
