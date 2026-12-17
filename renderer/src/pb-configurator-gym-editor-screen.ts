import type {
  ConfiguratorStation,
  GymDetailResponse,
  GymSummary,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { formatConfiguratorLifecycleStatus } from './pb-configurator-status'
import { dispatchUiAction } from './ui-action-events'
import { escapeHtml } from './escape-html'
import { normalizeName } from './format-text'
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

type ConfirmDialogElement = HTMLElement & {
  state: import('./pb-confirm-dialog').ConfirmDialogState
}

const draftKey = (value: ConfiguratorGymEditorScreenState): string => {
  if (value.mode === 'create') {
    return 'create'
  }
  return value.detail ? `edit:${value.detail.id}` : 'edit:loading'
}

const pluralize = (count: number, singular: string, plural: string): string =>
  count === 1 ? `1 ${singular}` : `${count} ${plural}`

const renderStationRow = (station: ConfiguratorStation): string =>
  `<li><button type="button" class="configurator-gym-station-row" data-ui-action="open-configurator-station-detail" data-station-id="${escapeHtml(station.id)}" aria-label="Open ${escapeHtml(station.name)} station"><span><strong>${escapeHtml(station.name)}</strong><small>${escapeHtml(station.load_profile.name)}</small></span><pb-configurator-status value="${escapeHtml(station.status)}"></pb-configurator-status></button></li>`

const renderStationList = (stations: ConfiguratorStation[]): string =>
  stations.length === 0
    ? '<p class="start-copy">No stations yet.</p>'
    : `<ul class="configurator-gym-station-list">${stations.map(renderStationRow).join('')}</ul>`

const renameWarningDialogState = {
  accessibleName: 'Historical rename warning',
  message:
    'Renaming an active or inactive Gym can affect how historical workouts are understood. Save this name change?',
  dismissAction: 'dismiss-historical-rename-warning',
  dismissLabel: 'Keep Editing',
  confirmAction: 'save-gym',
  confirmLabel: 'Save Name',
}

const deleteWarningDialogState = (stationCount: number) => ({
  accessibleName: 'Delete draft gym?',
  title: 'Delete draft gym?',
  message: `This will also delete ${stationCount} ${stationCount === 1 ? 'station' : 'stations'}.`,
  dismissAction: 'dismiss-delete-gym-warning',
  dismissLabel: 'Cancel',
  confirmAction: 'delete-gym',
  confirmLabel: 'Delete',
  intent: 'destructive' as const,
})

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
  get state(): ConfiguratorGymEditorScreenState {
    return this.#state
  }
  set state(value: ConfiguratorGymEditorScreenState) {
    this.#state = value
    const key = draftKey(value)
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
    dispatchUiAction(this, 'configurator-draft-state-changed', {
      source: 'configurator-gym-detail',
      isDirty: this.#hasChanges(),
    })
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
    switch (action) {
      case 'navigate-back-from-configurator-gym-detail':
        dispatchUiAction(this, action)
        return
      case 'start-configurator-station-create':
        this.#startStationCreate()
        return
      case 'open-configurator-station-detail':
        this.#openStationDetail(target)
        return
      case 'dismiss-historical-rename-warning':
        this.#renameWarningOpen = false
        this.#render()
        return
      case 'dismiss-delete-gym-warning':
        this.#deleteWarningOpen = false
        this.#render()
        return
      case 'save-gym':
        this.#save()
        return
      case 'delete-gym':
        this.#delete()
        return
    }
  }
  #startStationCreate(): void {
    const gymId = this.#state.detail?.id
    if (gymId) {
      dispatchUiAction(this, 'start-configurator-station-create', { gymId })
    }
  }
  #openStationDetail(target: Element): void {
    const gymId = this.#state.detail?.id
    const stationId = target
      .closest<HTMLElement>('[data-station-id]')
      ?.dataset.stationId?.trim()
    if (gymId && stationId) {
      dispatchUiAction(this, 'open-configurator-station-detail', {
        gymId,
        stationId,
      })
    }
  }
  #save(): void {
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
    dispatchUiAction(
      this,
      'save-configurator-gym',
      {
        mode: this.#state.mode,
        gymId: this.#state.detail?.id ?? null,
        request: { name: this.#nameDraft.trim() },
      },
      (result) => {
        this.#isSaving = false
        this.#submitError = result.ok ? null : (result.errorMessage ?? null)
        this.#render()
      },
    )
  }
  #delete(): void {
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
    dispatchUiAction(this, 'delete-configurator-gym', { gymId }, (result) => {
      this.#isDeleting = false
      this.#submitError = result.ok ? null : (result.errorMessage ?? null)
      this.#render()
    })
  }
  #renderNameField(error: string | null): string {
    const showError = Boolean(error) && this.#touched
    return `<label class="configurator-field" for="configurator-gym-name"><span class="configurator-field-label">Name</span><input id="configurator-gym-name" class="configurator-control" data-field="name" value="${escapeHtml(this.#nameDraft)}" required aria-required="true" aria-invalid="${error ? 'true' : 'false'}"${showError ? ' aria-describedby="configurator-gym-name-error"' : ''} ${this.#isSaving || this.#isDeleting ? 'disabled' : ''} />${showError ? `<span id="configurator-gym-name-error" class="configurator-field-error">${escapeHtml(error ?? '')}</span>` : ''}</label>`
  }
  #renderMetadata(detail: GymDetailResponse): string {
    const stationCount = (this.#state.stations ?? []).length
    return `<dl class="configurator-metadata"><div><dt>Status</dt><dd>${formatConfiguratorLifecycleStatus(detail.status)}</dd></div><div><dt>Stations</dt><dd>${pluralize(stationCount, 'station', 'stations')}</dd></div></dl>`
  }
  #saveLabel(isCreate: boolean): string {
    if (this.#isSaving) {
      return 'Saving...'
    }
    return isCreate ? 'Create Gym' : 'Save Name'
  }
  #renderActions(error: string | null): string {
    const isCreate = this.#state.mode === 'create'
    const canDelete = !isCreate && this.#state.detail?.status === 'new'
    const disabled =
      this.#isSaving ||
      this.#isDeleting ||
      Boolean(error) ||
      !(isCreate || this.#hasChanges())
    const deleteButton = canDelete
      ? `<button type="button" class="configurator-action-danger" data-ui-action="delete-gym" ${this.#isDeleting ? 'disabled' : ''}>${this.#isDeleting ? 'Deleting...' : 'Delete Draft'}</button>`
      : ''
    return `<div class="configurator-editor-actions"><button type="button" class="configurator-action-primary" data-ui-action="save-gym" ${disabled ? 'disabled' : ''}>${this.#saveLabel(isCreate)}</button>${deleteButton}</div>`
  }
  #renderEditorCard(): string {
    const detail = this.#state.detail
    const error = this.#nameError()
    return `
      <div class="configurator-editor-card">${this.#renderNameField(error)}
      ${detail ? this.#renderMetadata(detail) : ''}
      ${this.#submitError ? `<p class="start-error" role="alert">${escapeHtml(this.#submitError)}</p>` : ''}
      ${this.#renderActions(error)}</div>`
  }
  #renderForm(): string {
    if (this.#state.isLoading) {
      return '<p class="start-status" role="status">Loading gym detail...</p>'
    }
    if (this.#state.errorMessage) {
      return `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage)}</p>`
    }
    if (this.#state.mode === 'create' || this.#state.detail) {
      return this.#renderEditorCard()
    }
    return '<p class="start-error" role="alert">Unable to find that Gym right now.</p>'
  }
  #renderStationSection(): string {
    if (this.#state.mode === 'create' || !this.#state.detail) {
      return ''
    }
    return `<section class="configurator-gym-stations" aria-label="Stations"><div class="configurator-gym-stations-header"><h2>Stations</h2><button type="button" class="configurator-action-nested-add" data-ui-action="start-configurator-station-create">+ New Station</button></div>${renderStationList(this.#state.stations ?? [])}</section>`
  }
  #render(): void {
    const warning =
      this.#renameWarningOpen || this.#deleteWarningOpen
        ? '<pb-confirm-dialog></pb-confirm-dialog>'
        : ''
    this.innerHTML = `<div class="app-screen-shell"><button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-gym-detail" aria-label="Back"><span aria-hidden="true">←</span></button><section class="screen-panel configurator-gym-editor-screen" aria-label="Gym editor"><pb-configurator-header title="Gym" banner></pb-configurator-header>${this.#renderForm()}${this.#renderStationSection()}</section>${warning}</div>`
    const dialog = this.querySelector<ConfirmDialogElement>('pb-confirm-dialog')
    if (dialog) {
      dialog.state = this.#renameWarningOpen
        ? renameWarningDialogState
        : deleteWarningDialogState((this.#state.stations ?? []).length)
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
