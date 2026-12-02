import type {
  ConfiguratorStation,
  GymCreateRequest,
  GymDetailResponse,
  GymSummary,
  GymUpdateRequest,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { formatConfiguratorLifecycleStatus } from './pb-configurator-status'
import './pb-configurator-header'
import './pb-confirm-dialog'

export const pbConfiguratorGymEditorScreenTag =
  'pb-configurator-gym-editor-screen'

export type ConfiguratorGymEditorScreenState = {
  mode: 'create' | 'edit'
  gyms: GymSummary[]
  detail: GymDetailResponse | null
  stations?: ConfiguratorStation[]
  isLoading: boolean
  errorMessage: string | null
}

type SaveResult = { ok: boolean; errorMessage?: string }
type SaveDetail = {
  action: 'save-configurator-gym'
  payload: {
    mode: 'create' | 'edit'
    gymId: string | null
    request: GymCreateRequest | GymUpdateRequest
  }
  respond: (result: SaveResult) => void
}
type DeleteDetail = {
  action: 'delete-configurator-gym'
  payload: { gymId: string }
  respond: (result: SaveResult) => void
}

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const normalizeName = (value: string): string =>
  value.trim().toLocaleLowerCase('en-US')

class PbConfiguratorGymEditorScreenElement extends HTMLElement {
  #state: ConfiguratorGymEditorScreenState = {
    mode: 'create',
    gyms: [],
    detail: null,
    stations: [],
    isLoading: false,
    errorMessage: null,
  }
  #loadedKey: string | null = null
  #nameDraft = ''
  #submitError: string | null = null
  #isSaving = false
  #isDeleting = false
  #renameWarningOpen = false
  #deleteWarningOpen = false
  #touched = false
  readonly #textInput = new TextInputBinding(this, ({ field, value }) =>
    this.#onTextInput(field, value),
  )

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
    this.#textInput.connect()
    this.#emitDraftState()
  }
  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.#textInput.disconnect()
  }
  set state(value: ConfiguratorGymEditorScreenState) {
    this.#state = value
    const key =
      value.mode === 'create'
        ? 'create'
        : value.detail
          ? `edit:${value.detail.id}`
          : 'edit:loading'
    if (key !== this.#loadedKey && (value.mode === 'create' || value.detail)) {
      this.#loadedKey = key
      this.#nameDraft = value.detail?.name ?? ''
      this.#submitError = null
      this.#isSaving = false
      this.#isDeleting = false
      this.#renameWarningOpen = false
      this.#deleteWarningOpen = false
      this.#touched = false
    }
    this.#render()
  }
  get state(): ConfiguratorGymEditorScreenState {
    return this.#state
  }

  #nameError(): string | null {
    const name = this.#nameDraft.trim()
    if (!name) {
      return 'Name is required.'
    }
    const currentId = this.#state.detail?.id
    return this.#state.gyms.some(
      (gym) =>
        gym.id !== currentId && normalizeName(gym.name) === normalizeName(name),
    )
      ? 'Name must be unique.'
      : null
  }
  #isHistorical(): boolean {
    return (
      this.#state.detail?.status === 'active' ||
      this.#state.detail?.status === 'inactive'
    )
  }
  #hasChanges(): boolean {
    return (
      normalizeName(this.#nameDraft) !==
      normalizeName(this.#state.detail?.name ?? '')
    )
  }
  #emitDraftState(): void {
    this.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'configurator-draft-state-changed',
          payload: {
            source: 'configurator-gym-detail',
            isDirty: this.#hasChanges(),
          },
        },
      }),
    )
  }
  #emit(action: string, payload?: Record<string, string>): void {
    this.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: payload ? { action, payload } : { action },
      }),
    )
  }
  readonly #onTextInput = (field: string, value: string): void => {
    if (field !== 'name') {
      return
    }
    this.#nameDraft = value
    this.#touched = true
    this.#submitError = null
    this.#emitDraftState()
    const error = this.#nameError()
    const fieldElement = this.querySelector('[data-field="name"]')?.closest(
      '.configurator-field',
    )
    fieldElement?.querySelector('.configurator-field-error')?.remove()
    const input = this.querySelector<HTMLInputElement>('[data-field="name"]')
    if (input) {
      input.setAttribute('aria-invalid', `${Boolean(error)}`)
      if (error) {
        input.setAttribute('aria-describedby', 'configurator-gym-name-error')
      } else {
        input.removeAttribute('aria-describedby')
      }
    }
    if (error && fieldElement) {
      const message = document.createElement('span')
      message.className = 'configurator-field-error'
      message.id = 'configurator-gym-name-error'
      message.textContent = error
      fieldElement.append(message)
    }
    const saveButton = this.querySelector<HTMLButtonElement>(
      '[data-ui-action="save-gym"]',
    )
    if (saveButton) {
      saveButton.disabled =
        this.#isSaving ||
        this.#isDeleting ||
        Boolean(error) ||
        !(this.#state.mode.includes('create') || this.#hasChanges())
    }
  }
  readonly #onClick = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const action =
      target.closest<HTMLElement>('[data-ui-action]')?.dataset.uiAction
    if (!action) {
      return
    }
    if (action === 'navigate-back-from-configurator-gym-detail') {
      this.#emit(action)
      return
    }
    if (action === 'start-configurator-station-create') {
      const gymId = this.#state.detail?.id
      if (gymId) {
        this.#emit(action, { gymId })
      }
      return
    }
    if (action === 'open-configurator-station-detail') {
      const gymId = this.#state.detail?.id
      const stationId = target
        .closest<HTMLElement>('[data-station-id]')
        ?.dataset.stationId?.trim()
      if (gymId && stationId) {
        this.#emit(action, { gymId, stationId })
      }
      return
    }
    if (action === 'dismiss-historical-rename-warning') {
      this.#renameWarningOpen = false
      this.#render()
      return
    }
    if (action === 'dismiss-delete-gym-warning') {
      this.#deleteWarningOpen = false
      this.#render()
      return
    }
    if (action === 'save-gym') {
      const error = this.#nameError()
      if (error) {
        this.#touched = true
        this.#submitError = error
        this.#render()
        return
      }
      if (
        this.#isHistorical() &&
        this.#hasChanges() &&
        !this.#renameWarningOpen
      ) {
        this.#renameWarningOpen = true
        this.#render()
        return
      }
      if (this.#isSaving || this.#isDeleting) {
        return
      }
      this.#isSaving = true
      this.#renameWarningOpen = false
      this.#submitError = null
      this.#render()
      this.dispatchEvent(
        new CustomEvent<SaveDetail>('pb-ui-action', {
          bubbles: true,
          composed: true,
          detail: {
            action: 'save-configurator-gym',
            payload: {
              mode: this.#state.mode,
              gymId: this.#state.detail?.id ?? null,
              request: { name: this.#nameDraft.trim() },
            },
            respond: (result) => {
              this.#isSaving = false
              this.#submitError = result.ok
                ? null
                : (result.errorMessage ?? null)
              this.#render()
            },
          },
        }),
      )
      return
    }
    if (action === 'delete-gym') {
      const gymId = this.#state.detail?.id
      if (!gymId || this.#isSaving || this.#isDeleting) {
        return
      }
      if ((this.#state.stations ?? []).length > 0 && !this.#deleteWarningOpen) {
        this.#deleteWarningOpen = true
        this.#render()
        return
      }
      this.#isDeleting = true
      this.#submitError = null
      this.#render()
      this.dispatchEvent(
        new CustomEvent<DeleteDetail>('pb-ui-action', {
          bubbles: true,
          composed: true,
          detail: {
            action: 'delete-configurator-gym',
            payload: { gymId },
            respond: (result) => {
              this.#isDeleting = false
              this.#submitError = result.ok
                ? null
                : (result.errorMessage ?? null)
              this.#render()
            },
          },
        }),
      )
    }
  }
  #render(): void {
    const detail = this.#state.detail
    const error = this.#nameError()
    const isCreate = this.#state.mode === 'create'
    const canDelete = !isCreate && detail?.status === 'new'
    const disabled =
      this.#isSaving ||
      this.#isDeleting ||
      Boolean(error) ||
      !(isCreate || this.#hasChanges())
    const form = this.#state.isLoading
      ? '<p class="start-status" role="status">Loading gym detail...</p>'
      : this.#state.errorMessage
        ? `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage)}</p>`
        : isCreate || detail
          ? `
      <div class="configurator-editor-card"><label class="configurator-field" for="configurator-gym-name"><span class="configurator-field-label">Name</span><input id="configurator-gym-name" class="configurator-control" data-field="name" value="${escapeHtml(this.#nameDraft)}" required aria-required="true" aria-invalid="${error ? 'true' : 'false'}"${error && this.#touched ? ' aria-describedby="configurator-gym-name-error"' : ''} ${this.#isSaving || this.#isDeleting ? 'disabled' : ''} />${error && this.#touched ? `<span id="configurator-gym-name-error" class="configurator-field-error">${escapeHtml(error)}</span>` : ''}</label>
      ${detail ? `<dl class="configurator-metadata"><div><dt>Status</dt><dd>${formatConfiguratorLifecycleStatus(detail.status)}</dd></div><div><dt>Stations</dt><dd>${(this.#state.stations ?? []).length === 1 ? '1 station' : `${(this.#state.stations ?? []).length} stations`}</dd></div></dl>` : ''}
      ${this.#submitError ? `<p class="start-error" role="alert">${escapeHtml(this.#submitError)}</p>` : ''}
      <div class="configurator-editor-actions"><button type="button" class="configurator-action-primary" data-ui-action="save-gym" ${disabled ? 'disabled' : ''}>${this.#isSaving ? 'Saving...' : isCreate ? 'Create Gym' : 'Save Name'}</button>${canDelete ? `<button type="button" class="configurator-action-danger" data-ui-action="delete-gym" ${this.#isDeleting ? 'disabled' : ''}>${this.#isDeleting ? 'Deleting...' : 'Delete Draft'}</button>` : ''}</div></div>`
          : '<p class="start-error" role="alert">Unable to find that Gym right now.</p>'
    const stations = this.#state.stations ?? []
    const stationSection =
      !isCreate && detail
        ? `<section class="configurator-gym-stations" aria-label="Stations"><div class="configurator-gym-stations-header"><h2>Stations</h2><button type="button" class="configurator-action-nested-add" data-ui-action="start-configurator-station-create">+ New Station</button></div>${stations.length === 0 ? '<p class="start-copy">No stations yet.</p>' : `<ul class="configurator-gym-station-list">${stations.map((station) => `<li><button type="button" class="configurator-gym-station-row" data-ui-action="open-configurator-station-detail" data-station-id="${escapeHtml(station.id)}" aria-label="Open ${escapeHtml(station.name)} station"><span><strong>${escapeHtml(station.name)}</strong><small>${escapeHtml(station.load_profile.name)}</small></span><pb-configurator-status value="${escapeHtml(station.status)}"></pb-configurator-status></button></li>`).join('')}</ul>`}</section>`
        : ''
    const warning =
      this.#renameWarningOpen || this.#deleteWarningOpen
        ? '<pb-confirm-dialog></pb-confirm-dialog>'
        : ''
    this.innerHTML = `<div class="app-screen-shell"><button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-gym-detail" aria-label="Back"><span aria-hidden="true">←</span></button><section class="screen-panel configurator-gym-editor-screen" aria-label="Gym editor"><pb-configurator-header title="Gym" banner></pb-configurator-header>${form}${stationSection}</section>${warning}</div>`
    const dialog = this.querySelector<HTMLElement>('pb-confirm-dialog') as
      | (HTMLElement & {
          state: import('./pb-confirm-dialog').ConfirmDialogState
        })
      | null
    if (dialog) {
      dialog.state = this.#renameWarningOpen
        ? {
            accessibleName: 'Historical rename warning',
            message:
              'Renaming an active or inactive Gym can affect how historical workouts are understood. Save this name change?',
            dismissAction: 'dismiss-historical-rename-warning',
            dismissLabel: 'Keep Editing',
            confirmAction: 'save-gym',
            confirmLabel: 'Save Name',
          }
        : {
            accessibleName: 'Delete draft gym?',
            title: 'Delete draft gym?',
            message: `This will also delete ${stations.length} ${stations.length === 1 ? 'station' : 'stations'}.`,
            dismissAction: 'dismiss-delete-gym-warning',
            dismissLabel: 'Cancel',
            confirmAction: 'delete-gym',
            confirmLabel: 'Delete',
            intent: 'destructive',
          }
    }
  }
}

export const registerPbConfiguratorGymEditorScreen = (): void => {
  if (
    typeof customElements !== 'undefined' &&
    !customElements.get(pbConfiguratorGymEditorScreenTag)
  ) {
    customElements.define(
      pbConfiguratorGymEditorScreenTag,
      PbConfiguratorGymEditorScreenElement,
    )
  }
}
registerPbConfiguratorGymEditorScreen()
