import { escapeHtml } from './escape-html'
import { createStravaMappingApi, createStravaSettingsApi } from './strava-api'
import type { StravaMappingApi, StravaSettingsApi } from './strava-api'
import { countUnmappedEntries } from './strava-exercise-mapping'
import { dispatchUiAction } from './ui-action-events'
import { dismissStravaOutcome, rememberStravaOutcome } from './strava-outcome'
import type { StravaSettings } from './workout-contract'

export const pbStravaSettingsTag = 'pb-strava-settings'

const CONNECTED_MESSAGE = 'Strava connected.'
const CONNECT_FAILED_MESSAGE =
  'Strava could not be connected. Check the client ID, the client secret and the callback domain, then try again.'

const OUTCOME_MESSAGES = {
  connected: CONNECTED_MESSAGE,
  error: CONNECT_FAILED_MESSAGE,
} as const

type Phase =
  | { kind: 'loading' }
  | { kind: 'disabled' }
  | { kind: 'error'; errorMessage: string }
  | { kind: 'ready'; settings: StravaSettings }

const phaseFromLoadResult = (
  result: Awaited<ReturnType<StravaSettingsApi['load']>>,
): Phase => {
  if (result.kind === 'ready') {
    return { kind: 'ready', settings: result.settings }
  }
  if (result.kind === 'disabled') {
    return { kind: 'disabled' }
  }
  return { kind: 'error', errorMessage: result.errorMessage }
}

type UiAction =
  | 'enter-strava-credentials-edit'
  | 'save-strava-credentials-edit'
  | 'discard-strava-credentials-edit'
  | 'toggle-strava-secret-reveal'
  | 'connect-strava'
  | 'disconnect-strava'
  | 'retry-strava-load'
  | 'open-strava-exercise-mapping'

class PbStravaSettingsElement extends HTMLElement {
  api: StravaSettingsApi = createStravaSettingsApi()
  mappingApi: StravaMappingApi = createStravaMappingApi()
  navigate: (url: string) => void = (url) => window.location.assign(url)

  #phase: Phase = { kind: 'loading' }
  #isEditing = false
  #isBusy = false
  #isSecretRevealed = false
  #clientIdDraft = ''
  #clientSecretDraft = ''
  #errorMessage: string | null = null
  #hasStartedLoading = false
  #unmappedCount = 0

  connectedCallback(): void {
    this.addEventListener('click', this.#onClick)
    this.addEventListener('input', this.#onInput)
    this.addEventListener('change', this.#onChange)
    if (!this.#hasStartedLoading) {
      this.#hasStartedLoading = true
      void this.#load()
    }
    this.#render()
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.removeEventListener('input', this.#onInput)
    this.removeEventListener('change', this.#onChange)
  }

  async #load(): Promise<void> {
    this.#phase = { kind: 'loading' }
    this.#render()
    const result = await this.api.load()
    this.#phase = phaseFromLoadResult(result)
    this.#render()
    if (result.kind === 'ready') {
      await this.#loadUnmappedCount()
    }
  }

  async #loadUnmappedCount(): Promise<void> {
    const result = await this.mappingApi.loadMappings()
    this.#unmappedCount =
      result.kind === 'ready' ? countUnmappedEntries(result.mappings) : 0
    this.#render()
  }

  readonly #onClick = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const element = target.closest<HTMLElement>('[data-strava-action]')
    const action = element?.dataset.stravaAction as UiAction | undefined
    if (!(element && action && this.contains(element)) || this.#isBusy) {
      return
    }

    switch (action) {
      case 'enter-strava-credentials-edit':
        this.#beginEdit()
        break
      case 'discard-strava-credentials-edit':
        this.#endEdit()
        break
      case 'toggle-strava-secret-reveal':
        this.#toggleSecretReveal()
        break
      case 'save-strava-credentials-edit':
        void this.#saveCredentials()
        break
      case 'connect-strava':
        void this.#connect()
        break
      case 'disconnect-strava':
        void this.#disconnect()
        break
      case 'retry-strava-load':
        void this.#load()
        break
      case 'open-strava-exercise-mapping':
        dispatchUiAction(this, 'navigate-strava-exercise-mapping')
        break
      default:
        break
    }
  }

  readonly #onInput = (event: Event): void => {
    const target = event.target
    if (!(target instanceof HTMLInputElement)) {
      return
    }
    if (target.dataset.stravaInput === 'client-id') {
      this.#clientIdDraft = target.value
    } else if (target.dataset.stravaInput === 'client-secret') {
      this.#clientSecretDraft = target.value
      this.#syncSecretReveal()
    } else {
      return
    }
    if (this.#errorMessage) {
      this.#errorMessage = null
      this.querySelector('.settings-strava-error')?.remove()
    }
  }

  readonly #onChange = (event: Event): void => {
    const target = event.target
    if (
      !(target instanceof HTMLInputElement) ||
      target.type !== 'checkbox' ||
      this.#isBusy
    ) {
      return
    }
    const option = target.dataset.stravaToggle
    if (option === 'auto-share') {
      void this.#saveSharing({ auto_share: target.checked })
    } else if (option === 'include-gym-name') {
      void this.#saveSharing({ include_gym_name: target.checked })
    } else if (option === 'share-exercises') {
      void this.#saveSharing({ share_exercises: target.checked })
    }
  }

  #settings(): StravaSettings | null {
    return this.#phase.kind === 'ready' ? this.#phase.settings : null
  }

  #beginEdit(): void {
    this.#isEditing = true
    this.#clientIdDraft = this.#settings()?.client_id ?? ''
    this.#clientSecretDraft = ''
    this.#isSecretRevealed = false
    this.#errorMessage = null
    dismissStravaOutcome()
    this.#render()
  }

  #endEdit(): void {
    this.#isEditing = false
    this.#clientIdDraft = ''
    this.#clientSecretDraft = ''
    this.#isSecretRevealed = false
    this.#errorMessage = null
    this.#render()
  }

  #toggleSecretReveal(): void {
    this.#isSecretRevealed = !this.#isSecretRevealed
    this.#syncSecretReveal()
  }

  #syncSecretReveal(): void {
    if (!this.#clientSecretDraft) {
      this.#isSecretRevealed = false
    }
    const input = this.querySelector<HTMLInputElement>(
      '[data-strava-input="client-secret"]',
    )
    const button = this.querySelector<HTMLButtonElement>(
      '[data-strava-action="toggle-strava-secret-reveal"]',
    )
    if (input) {
      input.type = this.#isSecretRevealed ? 'text' : 'password'
    }
    if (button) {
      button.hidden = !this.#clientSecretDraft
      button.setAttribute('aria-pressed', String(this.#isSecretRevealed))
      button.setAttribute(
        'aria-label',
        this.#isSecretRevealed ? 'Hide client secret' : 'Show client secret',
      )
    }
  }

  async #saveCredentials(): Promise<void> {
    const settings = this.#settings()
    const clientId = this.#clientIdDraft.trim()
    const clientSecret = this.#clientSecretDraft.trim()
    if (
      clientId.length === 0 ||
      !(settings?.has_client_secret || clientSecret)
    ) {
      this.#errorMessage = 'Enter the client ID and the client secret.'
      this.#render()
      return
    }

    const update = {
      ...(clientId === settings?.client_id ? {} : { client_id: clientId }),
      ...(clientSecret ? { client_secret: clientSecret } : {}),
    }
    if (Object.keys(update).length === 0) {
      this.#endEdit()
      return
    }

    this.#isBusy = true
    this.#errorMessage = null
    this.#render()
    const result = await this.api.save(update)
    this.#isBusy = false
    if (!result.ok) {
      this.#errorMessage = result.errorMessage
      this.#render()
      return
    }
    this.#phase = { kind: 'ready', settings: result.settings }
    dismissStravaOutcome()
    this.#endEdit()
  }

  async #saveSharing(update: {
    auto_share?: boolean
    include_gym_name?: boolean
    share_exercises?: boolean
  }): Promise<void> {
    this.#isBusy = true
    this.#errorMessage = null
    this.#render()
    const result = await this.api.save(update)
    this.#isBusy = false
    if (result.ok) {
      this.#phase = { kind: 'ready', settings: result.settings }
    } else {
      this.#errorMessage = result.errorMessage
    }
    this.#render()
  }

  async #connect(): Promise<void> {
    this.#isBusy = true
    this.#errorMessage = null
    dismissStravaOutcome()
    this.#render()
    const result = await this.api.startAuthorization()
    if (result.ok) {
      this.navigate(result.authorizeUrl)
      return
    }
    this.#isBusy = false
    this.#errorMessage = result.errorMessage
    this.#render()
  }

  async #disconnect(): Promise<void> {
    this.#isBusy = true
    this.#errorMessage = null
    dismissStravaOutcome()
    this.#render()
    const result = await this.api.disconnect()
    this.#isBusy = false
    if (!result.ok) {
      this.#errorMessage = result.errorMessage
      this.#render()
      return
    }
    await this.#load()
  }

  #credentialsMarkup(settings: StravaSettings): string {
    const disabled = this.#isBusy ? 'disabled' : ''
    if (!this.#isEditing) {
      return `
        <div class="settings-strava-view">
          <span class="settings-strava-client-id">${escapeHtml(settings.client_id ?? 'Not set')}</span>
          <span class="settings-strava-secret-state">${settings.has_client_secret ? 'Client secret stored' : 'No client secret'}</span>
          <button
            type="button"
            class="settings-strava-edit"
            data-strava-action="enter-strava-credentials-edit"
            aria-label="Edit Strava application credentials"
            title="Edit Strava application credentials"
          >
            Edit
          </button>
        </div>`
    }
    return `
      <div class="settings-strava-editor">
        <label class="start-label" for="settings-strava-client-id">Client ID</label>
        <input
          id="settings-strava-client-id"
          type="text"
          class="weight-input settings-strava-input"
          data-strava-input="client-id"
          value="${escapeHtml(this.#clientIdDraft)}"
          autocomplete="off"
          inputmode="numeric"
          ${disabled}
        />
        <label class="start-label" for="settings-strava-client-secret">Client secret</label>
        <div class="settings-strava-secret-row">
          <input
            id="settings-strava-client-secret"
            type="${this.#isSecretRevealed ? 'text' : 'password'}"
            class="weight-input settings-strava-input"
            data-strava-input="client-secret"
            value="${escapeHtml(this.#clientSecretDraft)}"
            placeholder="${settings.has_client_secret ? 'Stored' : ''}"
            autocomplete="off"
            spellcheck="false"
            ${disabled}
          />
          <button
            type="button"
            class="settings-strava-reveal"
            data-strava-action="toggle-strava-secret-reveal"
            ${this.#clientSecretDraft ? '' : 'hidden'}
            aria-pressed="${this.#isSecretRevealed}"
            aria-label="${this.#isSecretRevealed ? 'Hide client secret' : 'Show client secret'}"
          >
            👁
          </button>
        </div>
        <div class="settings-strava-actions">
          <button
            type="button"
            class="nav-button nav-button-primary action-button action-button-primary"
            data-strava-action="save-strava-credentials-edit"
            ${disabled}
          >
            ${this.#isBusy ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-strava-action="discard-strava-credentials-edit"
            ${disabled}
          >
            Discard
          </button>
        </div>
      </div>`
  }

  #connectionMarkup(settings: StravaSettings): string {
    const disabled = this.#isBusy ? 'disabled' : ''
    const canConnect =
      Boolean(settings.client_id) &&
      settings.has_client_secret &&
      !this.#isEditing
    return `
      <p class="settings-strava-connection" role="status">
        ${
          settings.connected
            ? `Connected as ${escapeHtml(settings.athlete_name ?? 'your Strava athlete')}`
            : 'Not connected'
        }
      </p>
      <div class="settings-strava-actions">
        <button
          type="button"
          class="nav-button nav-button-primary action-button action-button-primary"
          data-strava-action="connect-strava"
          ${canConnect && !this.#isBusy ? '' : 'disabled'}
        >
          ${settings.connected ? 'Reconnect Strava' : 'Connect Strava'}
        </button>
        ${
          settings.client_id
            ? `<button
          type="button"
          class="nav-button nav-button-secondary action-button action-button-secondary"
          data-strava-action="disconnect-strava"
          ${disabled}
        >
          Disconnect Strava
        </button>`
            : ''
        }
      </div>`
  }

  #sharingMarkup(settings: StravaSettings): string {
    const disabled = this.#isBusy ? 'disabled' : ''
    return `
      <label class="settings-strava-toggle">
        <input type="checkbox" data-strava-toggle="auto-share" ${settings.sharing.auto_share ? 'checked' : ''} ${disabled} />
        Share completed workouts automatically
      </label>
      <label class="settings-strava-toggle">
        <input type="checkbox" data-strava-toggle="include-gym-name" ${settings.sharing.include_gym_name ? 'checked' : ''} ${disabled} />
        Include the gym name
      </label>
      <label class="settings-strava-toggle">
        <input type="checkbox" data-strava-toggle="share-exercises" ${settings.sharing.share_exercises ? 'checked' : ''} ${disabled} />
        Send exercises to Strava
      </label>
      <div class="settings-strava-actions">
        <button
          type="button"
          class="nav-button nav-button-secondary action-button action-button-secondary"
          data-strava-action="open-strava-exercise-mapping"
          ${disabled}
        >
          Exercise mapping
        </button>
        ${this.#unmappedCount > 0 ? `<span class="settings-strava-unmapped">${this.#unmappedCount} not mapped</span>` : ''}
      </div>`
  }

  #bodyMarkup(): string {
    const phase = this.#phase
    switch (phase.kind) {
      case 'loading':
        return '<p role="status">Loading Strava settings...</p>'
      case 'disabled':
        return '<p class="settings-strava-notice" role="status">The Strava integration is not enabled on this installation.</p>'
      case 'error':
        return `
          <p class="settings-strava-error" role="alert">${escapeHtml(phase.errorMessage)}</p>
          <button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-strava-action="retry-strava-load"
          >
            Retry
          </button>`
      default:
        return `
          <p class="settings-strava-hint">
            Register your own application at strava.com/settings/api and enter
            <strong class="settings-strava-callback-domain">${escapeHtml(phase.settings.callback_domain)}</strong>
            as its Authorization Callback Domain.
          </p>
          ${this.#credentialsMarkup(phase.settings)}
          ${this.#connectionMarkup(phase.settings)}
          ${this.#sharingMarkup(phase.settings)}`
    }
  }

  #render(): void {
    const outcome = rememberStravaOutcome()
    const noticeText = outcome === null ? null : OUTCOME_MESSAGES[outcome]
    const notice = noticeText
      ? `<p class="settings-strava-notice" role="status">${escapeHtml(noticeText)}</p>`
      : ''
    const error =
      this.#errorMessage && this.#phase.kind === 'ready'
        ? `<p class="settings-strava-error" role="alert">${escapeHtml(this.#errorMessage)}</p>`
        : ''
    this.innerHTML = `
      <section class="settings-strava" aria-label="Strava">
        <h3 class="settings-strava-title">Strava</h3>
        ${notice}
        ${this.#bodyMarkup()}
        ${error}
      </section>`
  }
}

export const registerPbStravaSettings = (): void => {
  if (!customElements.get(pbStravaSettingsTag)) {
    customElements.define(pbStravaSettingsTag, PbStravaSettingsElement)
  }
}
