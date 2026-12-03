import { describe, expect, it } from 'vitest'
import {
  normalizeSideMenuMiddleClickCounts,
  resolveSideMenuMiddleScreen,
  sideMenuMiddleScreenToApiScreen,
} from './side-menu-preferences'

const zeroCounts = {
  progress: 0,
  history: 0,
  exercises: 0,
  'training-plans': 0,
  gyms: 0,
}

describe('side-menu-preferences', () => {
  // @verifies REQ-1055
  it('maps navigation actions to middle screens and ignores other actions', () => {
    expect(resolveSideMenuMiddleScreen('navigate-progress')).toBe('progress')
    expect(resolveSideMenuMiddleScreen('navigate-history')).toBe('history')
    expect(resolveSideMenuMiddleScreen('navigate-exercises')).toBe('exercises')
    expect(resolveSideMenuMiddleScreen('navigate-training-plans')).toBe(
      'training-plans',
    )
    expect(resolveSideMenuMiddleScreen('navigate-gyms')).toBe('gyms')
    expect(resolveSideMenuMiddleScreen('navigate-settings')).toBeNull()
    expect(resolveSideMenuMiddleScreen('')).toBeNull()
  })

  // @verifies REQ-1050
  it('names the training plans screen with an underscore towards the API only', () => {
    expect(sideMenuMiddleScreenToApiScreen('training-plans')).toBe(
      'training_plans',
    )
    expect(sideMenuMiddleScreenToApiScreen('progress')).toBe('progress')
    expect(sideMenuMiddleScreenToApiScreen('history')).toBe('history')
    expect(sideMenuMiddleScreenToApiScreen('exercises')).toBe('exercises')
    expect(sideMenuMiddleScreenToApiScreen('gyms')).toBe('gyms')
  })

  // @verifies REQ-1057
  it('counts a screen without a stored count as zero', () => {
    expect(
      normalizeSideMenuMiddleClickCounts({ progress: 4, gyms: 2 }),
    ).toEqual({
      ...zeroCounts,
      progress: 4,
      gyms: 2,
    })
  })

  // @verifies REQ-1058
  it('reads the training plans count under either key spelling', () => {
    expect(
      normalizeSideMenuMiddleClickCounts({ training_plans: 3 })[
        'training-plans'
      ],
    ).toBe(3)
    expect(
      normalizeSideMenuMiddleClickCounts({ 'training-plans': 5 })[
        'training-plans'
      ],
    ).toBe(5)
  })

  // @verifies REQ-1059
  it('discards all counts when any single count is not a non-negative safe integer', () => {
    for (const invalid of [-1, 1.5, '3', null, Number.NaN, 2 ** 53]) {
      expect(
        normalizeSideMenuMiddleClickCounts({ progress: 7, history: invalid }),
      ).toEqual(zeroCounts)
    }
  })

  // @verifies REQ-1060
  it('returns zero counts for a payload that is not an object', () => {
    for (const raw of [undefined, null, 'counts', 12, [1, 2, 3]]) {
      expect(normalizeSideMenuMiddleClickCounts(raw)).toEqual(zeroCounts)
    }
  })
})
