import { afterEach, describe, expect, it } from 'vitest'
import {
  dismissStravaOutcome,
  peekStravaOutcome,
  rememberStravaOutcome,
} from './strava-outcome'

describe('strava outcome marker', () => {
  afterEach(() => {
    dismissStravaOutcome()
    window.history.replaceState(null, '', '/')
  })

  // @verifies REQ-1129
  it('peeks without removing and remembers while removing it from the URL', () => {
    window.history.replaceState(null, '', '/?strava=error&keep=1#top')

    expect(peekStravaOutcome()).toBe('error')
    expect(window.location.search).toBe('?strava=error&keep=1')
    expect(rememberStravaOutcome()).toBe('error')
    expect(window.location.search).toBe('?keep=1')
    expect(window.location.hash).toBe('#top')
    expect(peekStravaOutcome()).toBeNull()
    expect(rememberStravaOutcome()).toBe('error')
  })

  // @verifies REQ-1129
  it('forgets the outcome once dismissed', () => {
    window.history.replaceState(null, '', '/?strava=connected')
    rememberStravaOutcome()

    dismissStravaOutcome()

    expect(rememberStravaOutcome()).toBeNull()
  })

  it('ignores unknown marker values', () => {
    window.history.replaceState(null, '', '/?strava=other')

    expect(peekStravaOutcome()).toBeNull()
    expect(rememberStravaOutcome()).toBeNull()
    expect(window.location.search).toBe('?strava=other')
  })
})
