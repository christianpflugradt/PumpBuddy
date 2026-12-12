import { escapeHtml } from './escape-html'
import type { StravaShare } from './workout-contract'

export const shareOnStravaAction = 'share-on-strava'

const activityBaseUrl = 'https://www.strava.com/activities/'

export const openStravaMappingAction = 'navigate-strava-exercise-mapping'

type StravaShareView = {
  text: string
  activityUrl: string | null
  actionLabel: string | null
  mappingLink?: boolean
}

const describeStravaShare = (share: StravaShare): StravaShareView => {
  switch (share.status) {
    case 'NOT_SHARED':
      return {
        text: 'Not shared on Strava.',
        activityUrl: null,
        actionLabel: 'Share on Strava',
      }
    case 'PENDING':
      return {
        text: 'Sharing on Strava…',
        activityUrl: null,
        actionLabel: null,
      }
    case 'SHARED':
      return {
        text: 'Shared on Strava.',
        activityUrl:
          share.strava_activity_id === undefined
            ? null
            : `${activityBaseUrl}${share.strava_activity_id}`,
        actionLabel: null,
      }
    default:
      return describeFailure(share)
  }
}

const describeFailure = (share: StravaShare): StravaShareView => {
  switch (share.error_code) {
    case 'RECONNECT_REQUIRED':
      return {
        text: 'Sharing failed. Reconnect Strava in the settings.',
        activityUrl: null,
        actionLabel: null,
      }
    case 'UNMAPPED_EXERCISES':
      return {
        text: 'Some exercises have no Strava exercise. Map them and retry.',
        activityUrl: null,
        actionLabel: 'Retry',
        mappingLink: true,
      }
    case 'RATE_LIMITED':
    case 'UNAVAILABLE':
      return {
        text: 'Sharing failed. Strava is busy, try again later.',
        activityUrl: null,
        actionLabel: 'Retry',
      }
    default:
      return {
        text: 'Sharing on Strava failed.',
        activityUrl: null,
        actionLabel: 'Retry',
      }
  }
}

export const renderStravaShare = (
  workoutId: string | null | undefined,
  share: StravaShare | null | undefined,
): string => {
  if (!share) {
    return ''
  }

  const view = describeStravaShare(share)
  const link = view.activityUrl
    ? ` <a class="strava-share-link" href="${escapeHtml(view.activityUrl)}" target="_blank" rel="noopener noreferrer">View on Strava</a>`
    : ''
  const mapping = view.mappingLink
    ? `
        <button
          type="button"
          class="nav-button nav-button-secondary action-button action-button-secondary"
          data-ui-action="${openStravaMappingAction}"
        >
          Map exercises
        </button>`
    : ''
  const button =
    view.actionLabel && workoutId
      ? `
        <button
          type="button"
          class="nav-button nav-button-secondary action-button action-button-secondary"
          data-ui-action="${shareOnStravaAction}"
          data-workout-id="${escapeHtml(workoutId)}"
        >
          ${escapeHtml(view.actionLabel)}
        </button>`
      : ''

  return `
    <section class="strava-share" aria-label="Strava share" data-strava-share-status="${share.status}">
      <p class="strava-share-status" role="status">${escapeHtml(view.text)}${link}</p>
      ${mapping}${button}
    </section>
  `
}
