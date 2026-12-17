import type {
  BlockedStartModalState,
  StravaUnmappedEntry,
} from './workout-contract'
import type { StartScreenState } from './workout-types'
import './pb-side-menu'
import { canStartWorkout } from './workout-state'
import { escapeHtml } from './escape-html'
import { dispatchUiAction, findClickedAction } from './ui-action-events'

export const pbStartScreenTag = 'pb-start-screen'

type UiAction =
  | 'start-workout'
  | 'start-workout-anyway'
  | 'navigate-strava-exercise-mapping'
  | 'dismiss-start-blocked-modal'
  | 'toggle-side-menu'
  | 'close-side-menu'
  | 'navigate-progress'
  | 'navigate-exercises'
  | 'navigate-training-plans'
  | 'navigate-gyms'
  | 'navigate-history'
  | 'navigate-settings'
  | 'navigate-about'
  | 'logout'

type InputAction = 'select-training-plan' | 'select-gym' | 'select-workout-mode'

const renderOptions = (
  items: Array<{ id: string; name: string }>,
  selectedId: string,
  placeholder: string,
): string => `
  <option value="">${escapeHtml(placeholder)}</option>
  ${items
    .map(
      (item) => `
        <option value="${escapeHtml(item.id)}" ${item.id === selectedId ? 'selected' : ''}>
          ${escapeHtml(item.name)}
        </option>
      `,
    )
    .join('')}
`

const findSelectedItem = <T extends { id: string }>(
  items: T[],
  selectedId: string,
): T | null => items.find((item) => item.id === selectedId) ?? null

const formatMissingExerciseReason = (reason: string): string => {
  if (reason === 'no_realizable_option_in_selected_gym') {
    return 'No realizable option is configured in this gym'
  }

  const normalized = reason.replaceAll('_', ' ')
  return normalized.charAt(0).toUpperCase() + normalized.slice(1)
}

const renderBlockedStartModal = (
  blockedStartModal: BlockedStartModalState | null,
): string => {
  if (!blockedStartModal) {
    return ''
  }

  return `
    <div class="confirm-dialog-layer" role="presentation">
      <div class="confirm-dialog-backdrop" role="presentation"></div>
      <section
        class="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label="Workout start blocked"
      >
        <p class="confirm-dialog-message">${escapeHtml(blockedStartModal.message)}</p>
        <p class="confirm-dialog-context">
          ${escapeHtml(blockedStartModal.trainingPlanName)} at ${escapeHtml(blockedStartModal.gymName)}
        </p>
        <ul class="confirm-dialog-list" aria-label="Missing realizable exercises">
          ${blockedStartModal.missingExercises
            .map(
              (exercise) => `
                <li>
                  Exercise ${exercise.exercise_position}: ${escapeHtml(exercise.exercise_name)} is unavailable at ${escapeHtml(
                    blockedStartModal.gymName,
                  )}. ${escapeHtml(formatMissingExerciseReason(exercise.reason))}
                </li>
              `,
            )
            .join('')}
        </ul>
        <div class="confirm-dialog-actions">
          <button
            type="button"
            class="nav-button nav-button-primary"
            data-ui-action="dismiss-start-blocked-modal"
          >
            OK
          </button>
        </div>
      </section>
    </div>
  `
}

const renderUnmappedExercisesModal = (
  entries: StravaUnmappedEntry[] | null,
): string => {
  if (!entries) {
    return ''
  }

  return `
    <div class="confirm-dialog-layer" role="presentation">
      <div class="confirm-dialog-backdrop" role="presentation"></div>
      <section
        class="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label="Exercises without a Strava exercise"
      >
        <p class="confirm-dialog-message">
          Some exercises have no Strava exercise. Sharing this workout with its sets would fail until they are mapped.
        </p>
        <ul class="confirm-dialog-list" aria-label="Exercises without a Strava exercise">
          ${entries
            .map(
              (entry) => `
                <li>${
                  entry.kind === 'VARIANT'
                    ? `${escapeHtml(entry.exercise_name)}: ${escapeHtml(entry.name)}`
                    : escapeHtml(entry.name)
                }</li>
              `,
            )
            .join('')}
        </ul>
        <div class="confirm-dialog-actions">
          <button
            type="button"
            class="nav-button nav-button-secondary"
            data-ui-action="start-workout-anyway"
          >
            Start anyway
          </button>
          <button
            type="button"
            class="nav-button nav-button-primary"
            data-ui-action="navigate-strava-exercise-mapping"
          >
            Map exercises
          </button>
        </div>
      </section>
    </div>
  `
}

const renderLocationCue = (
  freeModeSelected: boolean,
  selectedGym: { name: string } | null,
): string => {
  if (freeModeSelected) {
    return 'Free Mode (No Gym)'
  }
  return selectedGym ? escapeHtml(selectedGym.name) : 'Not selected'
}

const renderStartPreview = (startScreen: StartScreenState): string => {
  const selectedPlan = findSelectedItem(
    startScreen.trainingPlans,
    startScreen.selectedTrainingPlanId,
  )
  const selectedGym = findSelectedItem(
    startScreen.gyms,
    startScreen.selectedGymId,
  )
  const freeModeSelected = startScreen.selectedWorkoutMode === 'free-mode'
  const locationCue = renderLocationCue(freeModeSelected, selectedGym)
  const previewLine = selectedPlan
    ? `${selectedPlan.exercise_count} exercises lined up for ${escapeHtml(selectedPlan.name)}.`
    : 'Choose a plan to preview your workout structure.'

  return `
    <section class="start-preview" aria-label="Upcoming workout preview">
      <div class="start-preview-header">
        <h2 class="start-preview-title">Workout Preview</h2>
        <p class="start-preview-copy">${previewLine}</p>
      </div>
      <ul class="start-preview-cues" aria-label="Workout context cues">
        <li class="start-preview-cue">
          <span class="start-preview-cue-label">Training Plan</span>
          <span class="start-preview-cue-value">${
            selectedPlan ? escapeHtml(selectedPlan.name) : 'Not selected'
          }</span>
        </li>
        <li class="start-preview-cue">
          <span class="start-preview-cue-label">Location</span>
          <span class="start-preview-cue-value">${locationCue}</span>
        </li>
      </ul>
    </section>
  `
}

const renderWelcomeGreeting = (startScreen: StartScreenState): string => {
  const displayName = startScreen.sessionUser?.displayName?.trim() ?? ''
  if (displayName.length === 0) {
    return ''
  }

  return `<p class="start-copy start-greeting">Welcome back, ${escapeHtml(displayName)}!</p>`
}

class PbStartScreenElement extends HTMLElement {
  #state: StartScreenState | null = null

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
    this.addEventListener('change', this.#onChange)
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.removeEventListener('change', this.#onChange)
  }

  set state(value: StartScreenState | null) {
    this.#state = value
    this.#render()
  }

  #emitInputAction(action: InputAction, value: string): void {
    this.dispatchEvent(
      new CustomEvent('pb-ui-input', {
        bubbles: true,
        composed: true,
        detail: { action, value },
      }),
    )
  }

  readonly #onClick = (event: Event): void => {
    const clicked = findClickedAction<UiAction>(this, event)
    if (!clicked) {
      return
    }
    const { action } = clicked

    dispatchUiAction(this, action)
  }

  readonly #onChange = (event: Event): void => {
    const target = event.target

    if (target instanceof HTMLSelectElement) {
      const action = target.dataset.inputAction as InputAction | undefined
      if (action) {
        this.#emitInputAction(action, target.value)
      }
    }

    if (target instanceof HTMLInputElement && target.type === 'radio') {
      const action = target.dataset.inputAction as InputAction | undefined
      if (action) {
        this.#emitInputAction(action, target.value)
      }
    }
  }

  #render(): void {
    const state = this.#state
    if (!state) {
      this.innerHTML = ''
      return
    }

    this.innerHTML = `
      <div class="app-screen-shell start-screen-shell">
        <pb-side-menu active-screen="workout" menu-id="start-screen-side-menu"></pb-side-menu>
        <section class="screen-panel start-screen" aria-label="Workout start screen">
          <header class="app-header">
            <img
              class="start-banner"
              src="/images/banner.png?v=20260401-2"
              alt="PumpBuddy banner"
            />
            ${renderWelcomeGreeting(state)}
            <p class="start-copy">Choose a training plan, then pick gym mode or free mode to begin.</p>
          </header>
          ${
            state.isLoading
              ? '<p class="start-status" role="status">Loading available plans and gyms...</p>'
              : ''
          }
          ${
            state.errorMessage
              ? `<p class="start-error" role="alert">${escapeHtml(state.errorMessage)}</p>`
              : ''
          }
          <div class="start-fields">
            <div class="start-field">
              <label class="start-label" for="training-plan-select">Training Plan</label>
              <select
                id="training-plan-select"
                class="start-select"
                data-input-action="select-training-plan"
                ${state.isLoading || state.isStarting ? 'disabled' : ''}
              >
                ${renderOptions(state.trainingPlans, state.selectedTrainingPlanId, 'Choose a plan')}
              </select>
            </div>
            <fieldset class="start-field start-mode-field">
              <legend class="start-label">Workout Mode</legend>
              <label class="start-mode-option">
                <input
                  type="radio"
                  name="workout-mode"
                  value="configured-gym"
                  data-input-action="select-workout-mode"
                  ${state.selectedWorkoutMode === 'configured-gym' ? 'checked' : ''}
                  ${state.isLoading || state.isStarting ? 'disabled' : ''}
                />
                <span>Gym Mode</span>
              </label>
              <label class="start-mode-option">
                <input
                  type="radio"
                  name="workout-mode"
                  value="free-mode"
                  data-input-action="select-workout-mode"
                  ${state.selectedWorkoutMode === 'free-mode' ? 'checked' : ''}
                  ${state.isLoading || state.isStarting ? 'disabled' : ''}
                />
                <span>Free Mode</span>
              </label>
            </fieldset>
            ${
              state.selectedWorkoutMode === 'configured-gym'
                ? `
              <div class="start-field">
                <label class="start-label" for="gym-select">Gym</label>
                <select
                  id="gym-select"
                  class="start-select"
                  data-input-action="select-gym"
                  ${state.isLoading || state.isStarting ? 'disabled' : ''}
                >
                  ${renderOptions(state.gyms, state.selectedGymId, 'Choose a gym')}
                </select>
              </div>
              `
                : ''
            }
          </div>
          ${renderStartPreview(state)}
          <button
            type="button"
            class="start-button nav-button nav-button-primary action-button action-button-primary"
            data-ui-action="start-workout"
            ${canStartWorkout(state) ? '' : 'disabled'}
          >
            ${state.isStarting ? 'Preparing Workout...' : 'Start Workout'}
          </button>
          ${renderBlockedStartModal(state.blockedStartModal)}
          ${renderUnmappedExercisesModal(state.unmappedExercisesModal)}
        </section>
      </div>
    `
  }
}

export const registerPbStartScreen = (): void => {
  if (!customElements.get(pbStartScreenTag)) {
    customElements.define(pbStartScreenTag, PbStartScreenElement)
  }
}
