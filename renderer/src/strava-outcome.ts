export type StravaOutcome = 'connected' | 'error'

const MARKER = 'strava'

let remembered: StravaOutcome | null = null

const parseMarker = (): StravaOutcome | null => {
  const value = new URLSearchParams(window.location.search).get(MARKER)
  return value === 'connected' || value === 'error' ? value : null
}

/** The outcome the backend callback appended to the URL, left in place. */
export const peekStravaOutcome = (): StravaOutcome | null => parseMarker()

/**
 * Moves the outcome from the URL into memory, so a reload does not repeat it and
 * a re-rendered settings screen still shows it until the user acts.
 */
export const rememberStravaOutcome = (): StravaOutcome | null => {
  const outcome = parseMarker()
  if (outcome !== null) {
    const search = new URLSearchParams(window.location.search)
    search.delete(MARKER)
    const rest = search.toString()
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`,
    )
    remembered = outcome
  }
  return remembered
}

export const dismissStravaOutcome = (): void => {
  remembered = null
}
