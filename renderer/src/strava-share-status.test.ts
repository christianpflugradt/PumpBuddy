import { describe, expect, it } from 'vitest'
import { renderStravaShare } from './strava-share-status'
import type { StravaShare } from './workout-contract'

const view = (share: StravaShare) => {
  const host = document.createElement('div')
  host.innerHTML = renderStravaShare('w1', share)
  return {
    text: host.querySelector('.strava-share-status')?.textContent?.trim(),
    href: host.querySelector('a')?.getAttribute('href') ?? null,
    action:
      host
        .querySelector<HTMLElement>('[data-ui-action="share-on-strava"]')
        ?.textContent?.trim() ?? null,
    workoutId:
      host.querySelector<HTMLElement>('[data-ui-action="share-on-strava"]')
        ?.dataset.workoutId ?? null,
  }
}

describe('strava share status', () => {
  // @verifies REQ-1137
  it('offers Share on Strava for the workout while it is not shared', () => {
    expect(view({ status: 'NOT_SHARED' })).toEqual({
      text: 'Not shared on Strava.',
      href: null,
      action: 'Share on Strava',
      workoutId: 'w1',
    })
  })

  // @verifies REQ-1137
  it('shows sharing without an action while an attempt runs', () => {
    expect(view({ status: 'PENDING' })).toMatchObject({
      text: 'Sharing on Strava…',
      action: null,
    })
  })

  // @verifies REQ-1155
  it('tells the user to map exercises and offers the mapping screen and a retry', () => {
    const host = document.createElement('div')
    host.innerHTML = renderStravaShare('w1', {
      status: 'FAILED',
      error_code: 'UNMAPPED_EXERCISES',
    })

    expect(host.querySelector('.strava-share-status')?.textContent).toContain(
      'Some exercises have no Strava exercise. Map them and retry.',
    )
    expect(
      host.querySelector('[data-ui-action="navigate-strava-exercise-mapping"]')
        ?.textContent,
    ).toContain('Map exercises')
    expect(
      host.querySelector('[data-ui-action="share-on-strava"]')?.textContent,
    ).toContain('Retry')
  })

  // @verifies REQ-1137
  it('links a shared workout to its Strava activity', () => {
    expect(view({ status: 'SHARED', strava_activity_id: 987 })).toMatchObject({
      text: expect.stringContaining('Shared on Strava.'),
      href: 'https://www.strava.com/activities/987',
      action: null,
    })
  })

  // @verifies REQ-1137
  it.each([
    [
      'RATE_LIMITED',
      'Sharing failed. Strava is busy, try again later.',
      'Retry',
    ],
    [
      'UNAVAILABLE',
      'Sharing failed. Strava is busy, try again later.',
      'Retry',
    ],
    ['REJECTED', 'Sharing on Strava failed.', 'Retry'],
    ['STALLED', 'Sharing on Strava failed.', 'Retry'],
    [
      'RECONNECT_REQUIRED',
      'Sharing failed. Reconnect Strava in the settings.',
      null,
    ],
  ] as const)('explains the %s failure', (errorCode, text, action) => {
    expect(view({ status: 'FAILED', error_code: errorCode })).toMatchObject({
      text,
      action,
    })
  })

  // @verifies REQ-1137
  it('renders nothing without a share', () => {
    expect(renderStravaShare('w1', undefined)).toBe('')
    expect(renderStravaShare('w1', null)).toBe('')
  })
})
