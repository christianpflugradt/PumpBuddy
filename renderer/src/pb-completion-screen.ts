import type { StravaShare, WorkoutProgressStatus } from './workout-contract'
import {
  type openStravaMappingAction,
  renderStravaShare,
  shareOnStravaAction,
} from './strava-share-status'
import type { WorkoutPlan } from './workout-types'
import {
  deriveCompletionSummary,
  type CompletionProgressCategory,
  type CompletionStatKey,
  type CompletionSummary,
} from './completion-derivations'
import {
  prepareCompletionShareImage,
  browserShareDeps,
  shareOrDownloadImage,
  type ShareImageDeps,
} from './completion-share-image'
import {
  completionArrowPath,
  completionBannerSrc,
  completionStatIconPaths,
  completionWavePath,
} from './completion-visual-assets'
import { escapeHtml } from './escape-html'
import { dispatchUiAction, findClickedAction } from './ui-action-events'

export const pbCompletionScreenTag = 'pb-completion-screen'

export type CompletionScreenState = {
  plan: WorkoutPlan
  completion: {
    startedAt: string | null
    completedAt: string | null
    averageDurationMinutes?: number | null
    workoutProgress?: number | null
    workoutProgressStatus?: WorkoutProgressStatus
    workoutId?: string | null
    stravaShare?: StravaShare | null
  }
}

type UiAction =
  | 'return-to-start'
  | typeof shareOnStravaAction
  | typeof openStravaMappingAction

const renderCompletionHeader = (): string => `
  <header class="app-header">
    <img
      class="start-banner"
      src="${completionBannerSrc}"
      alt="PumpBuddy banner"
    />
  </header>
`

const renderProgressVisual = (category: CompletionProgressCategory): string => {
  if (category === 'unavailable') {
    return `
      <div class="completion-progress-wave" aria-hidden="true">
        <svg viewBox="0 0 200 20" focusable="false" aria-hidden="true">
          <path d="${completionWavePath}"></path>
        </svg>
      </div>
    `
  }

  const arrow = `
      <span class="completion-progress-arrow completion-progress-arrow-%N%">
        <svg viewBox="0 0 14 14" focusable="false" aria-hidden="true">
          <path d="${completionArrowPath}"></path>
        </svg>
      </span>`

  return `
    <div class="completion-progress-flow" aria-hidden="true">${[1, 2, 3, 4]
      .map((index) => arrow.replace('%N%', String(index)))
      .join('')}
    </div>
  `
}

const renderCompletionStatIcon = (key: CompletionStatKey): string => `
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
    <path d="${completionStatIconPaths[key]}"></path>
  </svg>
`

const shareFailureMessage = 'The image could not be shared. Please try again.'

type PreparedImage = {
  summary: CompletionSummary
  file: File | null
  promise: Promise<File>
}

class PbCompletionScreenElement extends HTMLElement {
  #state: CompletionScreenState | null = null
  #summary: CompletionSummary | null = null
  #prepared: PreparedImage | null = null
  #shareStatus: 'idle' | 'busy' = 'idle'
  #shareError: string | null = null
  shareDeps: ShareImageDeps | null = null

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
  }

  get state(): CompletionScreenState | null {
    return this.#state
  }

  set state(value: CompletionScreenState | null) {
    this.#state = value
    this.#summary = value
      ? deriveCompletionSummary(value.plan, value.completion)
      : null
    this.#shareError = null
    this.#prepared = null
    this.#render()
    this.#prepareShareImage()
  }

  readonly #onClick = (event: Event): void => {
    if (
      event.target instanceof Element &&
      event.target.closest('[data-share-image]')
    ) {
      this.#share()
      return
    }

    const clicked = findClickedAction<UiAction>(this, event)
    if (!clicked) {
      return
    }

    if (clicked.action === shareOnStravaAction) {
      dispatchUiAction(this, clicked.action, {
        workoutId: clicked.actionElement.dataset.workoutId ?? '',
      })
      return
    }

    dispatchUiAction(this, clicked.action)
  }

  #prepareShareImage(): PreparedImage | null {
    const summary = this.#summary
    if (!summary) {
      return null
    }

    const entry: PreparedImage = {
      summary,
      file: null,
      promise: prepareCompletionShareImage(summary),
    }
    this.#prepared = entry
    entry.promise.then(
      (file) => {
        entry.file = file
      },
      () => {
        if (this.#prepared === entry) {
          this.#prepared = null
        }
      },
    )
    return entry
  }

  #share(): void {
    if (this.#shareStatus === 'busy') {
      return
    }

    const entry = this.#prepared ?? this.#prepareShareImage()
    if (!entry) {
      return
    }

    this.#shareError = null
    const deps = this.shareDeps ?? browserShareDeps()
    const sharing = entry.file
      ? shareOrDownloadImage(entry.file, deps)
      : this.#awaitImage(entry).then((file) => shareOrDownloadImage(file, deps))
    sharing
      .catch(() => {
        this.#shareError = shareFailureMessage
      })
      .finally(() => this.#setSharing(false))
  }

  #awaitImage(entry: PreparedImage): Promise<File> {
    this.#setSharing(true)
    return entry.promise
  }

  #setSharing(busy: boolean): void {
    this.#shareStatus = busy ? 'busy' : 'idle'
    this.#syncShareControls()
  }

  #syncShareControls(): void {
    const button = this.querySelector<HTMLButtonElement>('[data-share-image]')
    if (button) {
      const busy = this.#shareStatus === 'busy'
      button.disabled = busy
      button.toggleAttribute('data-busy', busy)
      button.setAttribute('aria-busy', String(busy))
      button.textContent = busy ? 'Preparing image…' : 'Share image'
    }
    const status = this.querySelector<HTMLElement>('.completion-share-status')
    if (status) {
      status.textContent = this.#shareError ?? ''
    }
  }

  #render(): void {
    const summary = this.#summary
    if (!summary) {
      this.innerHTML = ''
      return
    }

    this.innerHTML = `
      <div class="app-screen-shell">
        <section class="screen-panel completion-screen" aria-label="Workout completion screen">
        ${renderCompletionHeader()}
        <p class="completion-plan-name">
          <span class="completion-plan-name-text">${escapeHtml(summary.planName)}</span>
        </p>
        <h2 class="completion-title">Completed</h2>
        <section
          class="completion-progress completion-progress--${summary.category}"
          aria-label="Workout progress indicator"
          data-progress-category="${summary.category}"
        >
          ${renderProgressVisual(summary.category)}
          <p class="completion-progress-message">${escapeHtml(summary.message)}</p>
        </section>
        <section class="completion-duration" aria-label="Workout duration summary">
          <p class="completion-duration-primary">Duration: ${summary.durationMinutes} min</p>
          ${
            summary.durationDeltaText
              ? `<p class="completion-duration-secondary">${escapeHtml(summary.durationDeltaText)}</p>`
              : ''
          }
        </section>
        <section class="completion-stats-grid" aria-label="Workout stats tiles">
          ${summary.stats
            .map(
              (stat) => `
                <article class="completion-stat-tile completion-stat-tile--${stat.key}" aria-label="${escapeHtml(stat.label)}">
                  <div class="completion-stat-icon" aria-hidden="true">
                    ${renderCompletionStatIcon(stat.key)}
                  </div>
                  <p class="completion-stat-value">
                    <span class="completion-stat-number">${escapeHtml(stat.value)}</span>
                    <span class="completion-stat-label">${escapeHtml(stat.label)}</span>
                  </p>
                </article>
              `,
            )
            .join('')}
        </section>
        ${renderStravaShare(this.#state?.completion.workoutId, this.#state?.completion.stravaShare)}

        <div class="step-actions">
          <button
            type="button"
            class="nav-button nav-button-primary action-button action-button-primary"
            data-ui-action="return-to-start"
          >
            Return to Start
          </button>
          <button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-share-image
            aria-label="Share image"
          >
            Share image
          </button>
          <p class="completion-share-status" role="alert"></p>
        </div>
        </section>
      </div>
    `
    this.#syncShareControls()
  }
}

export const registerPbCompletionScreen = (): void => {
  if (!customElements.get(pbCompletionScreenTag)) {
    customElements.define(pbCompletionScreenTag, PbCompletionScreenElement)
  }
}
