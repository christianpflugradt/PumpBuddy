import type { GymSummary } from './workout-contract'
import { dispatchUiAction, findClickedAction } from './ui-action-events'
import { escapeAttribute, escapeHtml } from './escape-html'
import './pb-side-menu'

export const pbGymsScreenTag = 'pb-gyms-screen'

export type GymsScreenState = {
  gyms: GymSummary[]
  isLoading: boolean
  errorMessage: string | null
}

type UiAction =
  | 'toggle-side-menu'
  | 'close-side-menu'
  | 'open-gym-detail'
  | 'navigate-workout'
  | 'navigate-progress'
  | 'navigate-exercises'
  | 'navigate-training-plans'
  | 'navigate-history'
  | 'navigate-settings'
  | 'navigate-about'
  | 'logout'

const formatLastVisited = (value: string | null | undefined): string => {
  if (!value) {
    return 'Never visited'
  }

  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return 'Never visited'
  }

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(parsed)

  return `Last visited ${formattedDate}`
}

const formatStationCount = (value: number | null | undefined): string => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 'Stations unavailable'
  }

  const stationCount = Math.floor(value)
  return stationCount === 1 ? '1 station' : `${stationCount} stations`
}

class PbGymsScreenElement extends HTMLElement {
  #state: GymsScreenState = {
    gyms: [],
    isLoading: false,
    errorMessage: null,
  }

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
  }

  set state(value: GymsScreenState) {
    this.#state = value
    this.#render()
  }

  get state(): GymsScreenState {
    return this.#state
  }

  readonly #onClick = (event: Event): void => {
    const clicked = findClickedAction<UiAction>(this, event)
    if (!clicked) {
      return
    }
    const { actionElement, action } = clicked

    if (action === 'open-gym-detail') {
      const gymId = actionElement.dataset.gymId?.trim() ?? ''
      if (gymId.length === 0) {
        return
      }

      dispatchUiAction(this, action, { gymId })
      return
    }

    dispatchUiAction(this, action)
  }

  #renderRows(): string {
    if (this.#state.isLoading) {
      return `<p class="start-status" role="status">Loading gyms...</p>`
    }

    if (this.#state.errorMessage) {
      return `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage)}</p>`
    }

    if (this.#state.gyms.length === 0) {
      return `<p class="start-copy">No gyms available yet.</p>`
    }

    return `
      <div class="history-sections" aria-label="Gyms list">
        <section class="history-month-section" aria-label="Gyms">
          <ul class="history-workout-list" aria-label="Gyms">
            ${this.#state.gyms
              .map((gym) => {
                const lastVisitedText = formatLastVisited(gym.last_visited_at)
                const stationCountText = formatStationCount(gym.station_count)
                return `
                  <li>
                    <button
                      type="button"
                      class="history-workout-row"
                      data-ui-action="open-gym-detail"
                      data-gym-id="${escapeAttribute(gym.id)}"
                      aria-label="Open ${escapeAttribute(gym.name)} gym details"
                    >
                      <span class="history-workout-row-body">
                        <span class="history-workout-row-title">${escapeHtml(gym.name)}</span>
                        <span class="history-workout-row-meta">
                          ${escapeHtml(lastVisitedText)} · ${escapeHtml(stationCountText)}
                        </span>
                      </span>
                      <span class="history-workout-chevron" aria-hidden="true">›</span>
                    </button>
                  </li>
                `
              })
              .join('')}
          </ul>
        </section>
      </div>
    `
  }

  #render(): void {
    this.innerHTML = `
      <div class="app-screen-shell start-screen-shell">
        <pb-side-menu active-screen="gyms" menu-id="gyms-screen-side-menu"></pb-side-menu>
        <section class="screen-panel start-screen" aria-label="Gyms screen">
          <header class="app-header">
            <img
              class="start-banner"
              src="/images/banner.png?v=20260401-2"
              alt="PumpBuddy banner"
            />
          </header>
          <h2 class="settings-title">Gyms</h2>
          ${this.#renderRows()}
        </section>
      </div>
    `
  }
}

export const registerPbGymsScreen = (): void => {
  if (!customElements.get(pbGymsScreenTag)) {
    customElements.define(pbGymsScreenTag, PbGymsScreenElement)
  }
}
