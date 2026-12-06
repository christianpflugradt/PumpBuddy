import { describe, expect, it } from 'vitest'
import { isWithinRecentWindow, wholeDaysAgo } from './recent-window'

const now = new Date('2026-04-19T12:00:00.000Z')
const msBefore = (ms: number): Date => new Date(now.getTime() - ms)
const DAY_MS = 24 * 60 * 60 * 1000

describe('recent window', () => {
  // @verifies REQ-1110
  it('includes a workout exactly 30 times 24 hours old and excludes an older one', () => {
    expect(isWithinRecentWindow(msBefore(30 * DAY_MS), now)).toBe(true)
    expect(isWithinRecentWindow(msBefore(30 * DAY_MS - 1000), now)).toBe(true)
    expect(isWithinRecentWindow(msBefore(30 * DAY_MS + 1000), now)).toBe(false)
  })

  // @verifies REQ-1111
  it('rounds elapsed days down', () => {
    expect(wholeDaysAgo(msBefore(DAY_MS - 1000), now)).toBe(0)
    expect(wholeDaysAgo(msBefore(DAY_MS), now)).toBe(1)
    expect(wholeDaysAgo(msBefore(1.9 * DAY_MS), now)).toBe(1)
    expect(wholeDaysAgo(msBefore(-DAY_MS), now)).toBe(0)
  })
})
