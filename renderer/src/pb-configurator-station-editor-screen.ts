import type {
  ConfiguratorStation,
  ConfiguratorStationCompatibilityResponse,
  LoadProfileSummary,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { ModalFocus } from './modal-focus'
import { formatConfiguratorLifecycleStatus } from './pb-configurator-status'
import { dispatchUiAction } from './ui-action-events'
import { escapeHtml } from './escape-html'
import { normalizeName } from './format-text'
import {
  renderStationCompatibilityPicker,
  renderStationCompatibilitySummary,
} from './pb-configurator-station-compatibility'
import './pb-configurator-header'
import './pb-confirm-dialog'

export const pbConfiguratorStationEditorScreenTag =
  'pb-configurator-station-editor-screen'
export type ConfiguratorStationEditorScreenState = {
  gymId: string
  gymName: string | null
  station: ConfiguratorStation | null
  loadProfiles: LoadProfileSummary[]
  compatibility?: ConfiguratorStationCompatibilityResponse | null
  isCompatibilityLoading?: boolean
  compatibilityError?: string | null
}
type ConfirmDialogElement = HTMLElement & {
  state: import('./pb-confirm-dialog').ConfirmDialogState
}
const renameWarningDialogState = {
  accessibleName: 'Historical rename warning',
  message:
    'Renaming an active or inactive Station can affect how historical workouts are understood. Save this name change?',
  dismissAction: 'dismiss-historical-rename-warning',
  dismissLabel: 'Keep Editing',
  confirmAction: 'save-configurator-station',
  confirmLabel: 'Save Name',
}
const renderLoadProfileOption = (
  profile: LoadProfileSummary,
  selectedId: string,
): string => {
  const isSelected = profile.id === selectedId
  return `<button type="button" class="configurator-load-profile-picker-option${isSelected ? ' configurator-load-profile-picker-option--selected' : ''}" data-ui-action="choose-load-profile" data-profile-id="${escapeHtml(profile.id)}" role="option" aria-selected="${isSelected ? 'true' : 'false'}"><span>${escapeHtml(profile.name)}</span><small>${formatConfiguratorLifecycleStatus(profile.status)}</small></button>`
}
class PbConfiguratorStationEditorScreenElement extends HTMLElement {
  #state: ConfiguratorStationEditorScreenState = {
    gymId: '',
    gymName: null,
    station: null,
    loadProfiles: [],
    compatibility: null,
    isCompatibilityLoading: false,
    compatibilityError: null,
  }
  #loadedKey: string | null = null
  #nameDraft = ''
  #loadProfileIdDraft = ''
  #initialLoadProfileId = ''
  #submitError: string | null = null
  #isSaving = false
  #isDeleting = false
  #renameWarningOpen = false
  #touched = false
  #loadProfilePickerOpen = false
  #loadProfileSearch = ''
  #compatibilityPickerOpen = false
  #compatibilitySearch = ''
  #compatibilitySelectionDraft = new Set<string>()
  #isCompatibilitySaving = false
  #compatibilitySubmitError: string | null = null
  readonly #modalFocus = new ModalFocus(this)
  readonly #textInput = new TextInputBinding(this, ({ field, value }) =>
    this.#onTextInput(field, value),
  )

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
    this.#textInput.connect()
    this.addEventListener('keydown', this.#onKeyDown)
    this.#emitDraftState()
  }
  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.#textInput.disconnect()
    this.removeEventListener('keydown', this.#onKeyDown)
  }
  get state(): ConfiguratorStationEditorScreenState {
    return this.#state
  }
  set state(value: ConfiguratorStationEditorScreenState) {
    this.#state = value
    const key = value.station
      ? `edit:${value.station.id}`
      : `create:${value.gymId}`
    if (key === this.#loadedKey) {
      this.#adoptLateLoadProfile(value)
    } else {
      this.#loadedKey = key
      this.#nameDraft = value.station?.name ?? ''
      this.#loadProfileIdDraft = this.#initialLoadProfileDraft(value)
      this.#initialLoadProfileId = this.#loadProfileIdDraft
      this.#submitError = null
      this.#isSaving = false
      this.#isDeleting = false
      this.#renameWarningOpen = false
      this.#touched = false
      this.#loadProfilePickerOpen = false
      this.#loadProfileSearch = ''
      this.#compatibilityPickerOpen = false
      this.#compatibilitySearch = ''
      this.#compatibilitySelectionDraft = new Set()
      this.#isCompatibilitySaving = false
      this.#compatibilitySubmitError = null
    }
    this.#render()
  }

  #initialLoadProfileDraft(
    value: ConfiguratorStationEditorScreenState,
  ): string {
    const currentProfileId = value.station?.load_profile.id
    if (
      currentProfileId &&
      this.#availableProfiles().some(
        (profile) => profile.id === currentProfileId,
      )
    ) {
      return currentProfileId
    }
    if (value.station) {
      return ''
    }
    return this.#availableProfiles()[0]?.id ?? ''
  }
  #adoptLateLoadProfile(value: ConfiguratorStationEditorScreenState): void {
    const profileId = value.station?.load_profile.id
    if (
      profileId &&
      this.#loadProfileIdDraft === '' &&
      this.#initialLoadProfileId === '' &&
      this.#availableProfiles().some((profile) => profile.id === profileId)
    ) {
      this.#loadProfileIdDraft = profileId
      this.#initialLoadProfileId = profileId
    }
  }
  #isHistorical(): boolean {
    return (
      this.#state.station?.status === 'active' ||
      this.#state.station?.status === 'inactive'
    )
  }
  #availableProfiles(): LoadProfileSummary[] {
    return this.#state.loadProfiles.filter(
      (profile) => profile.status === 'new' || profile.status === 'active',
    )
  }
  #nameError(): string | null {
    return this.#nameDraft.trim() ? null : 'Name is required.'
  }
  #loadProfileError(): string | null {
    return this.#loadProfileIdDraft &&
      this.#availableProfiles().some(
        (profile) => profile.id === this.#loadProfileIdDraft,
      )
      ? null
      : 'Load Profile is required.'
  }
  #hasChanges(): boolean {
    const station = this.#state.station
    return station
      ? normalizeName(this.#nameDraft) !== normalizeName(station.name) ||
          (!this.#isHistorical() &&
            this.#loadProfileIdDraft !== station.load_profile.id)
      : normalizeName(this.#nameDraft) !== '' ||
          this.#loadProfileIdDraft !== this.#initialLoadProfileId
  }
  #hasCompatibilityChanges(): boolean {
    if (!this.#compatibilityPickerOpen) {
      return false
    }
    const enabled = new Set(
      (this.#state.compatibility?.enabled_variants ?? []).map(
        (variant) => variant.variant_id,
      ),
    )
    return (
      enabled.size !== this.#compatibilitySelectionDraft.size ||
      [...enabled].some(
        (variantId) => !this.#compatibilitySelectionDraft.has(variantId),
      )
    )
  }
  #emitDraftState(): void {
    dispatchUiAction(this, 'configurator-draft-state-changed', {
      source: 'configurator-station-detail',
      isDirty: this.#hasChanges() || this.#hasCompatibilityChanges(),
    })
  }
  readonly #onTextInput = (field: string, value: string): void => {
    if (field === 'load-profile-search') {
      this.#loadProfileSearch = value
      this.#render()
      return
    }
    if (field === 'compatibility-search') {
      this.#compatibilitySearch = value
      this.#render()
      return
    }
    if (field !== 'name') {
      return
    }
    this.#nameDraft = value
    this.#touched = true
    this.#submitError = null
    this.#emitDraftState()
    this.#render()
  }
  readonly #onKeyDown = (event: KeyboardEvent): void => {
    const dialog = this.querySelector<HTMLElement>('[role=dialog]')
    this.#modalFocus.handleKeyDown(event, dialog, () => {
      if (this.#compatibilityPickerOpen) {
        this.#dismissCompatibilityPicker()
      } else if (this.#loadProfilePickerOpen) {
        this.#dismissLoadProfilePicker()
      }
    })
  }
  #openCompatibilityPicker(invoker: HTMLElement): void {
    const enabled = this.#state.compatibility?.enabled_variants ?? []
    this.#compatibilitySelectionDraft = new Set(
      enabled.map((variant) => variant.variant_id),
    )
    this.#compatibilitySearch = ''
    this.#compatibilitySubmitError = null
    this.#compatibilityPickerOpen = true
    this.#render()
    this.#modalFocus.open(invoker, '[data-field="compatibility-search"]')
  }
  #dismissCompatibilityPicker(): void {
    if (this.#isCompatibilitySaving) {
      return
    }
    this.#compatibilityPickerOpen = false
    this.#compatibilitySearch = ''
    this.#compatibilitySubmitError = null
    this.#isCompatibilitySaving = false
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close()
  }
  #openLoadProfilePicker(invoker: HTMLElement): void {
    this.#loadProfilePickerOpen = true
    this.#loadProfileSearch = ''
    this.#render()
    this.#modalFocus.open(invoker, '[data-field="load-profile-search"]')
  }
  #dismissLoadProfilePicker(): void {
    this.#loadProfilePickerOpen = false
    this.#render()
    this.#modalFocus.close()
  }
  #rerenderCompatibilityPickerPreservingScroll(focusSelector?: string): void {
    const scrollTop =
      this.querySelector<HTMLElement>(
        '.configurator-station-compatibility-picker-options',
      )?.scrollTop ?? 0
    this.#render()
    const options = this.querySelector<HTMLElement>(
      '.configurator-station-compatibility-picker-options',
    )
    if (options) {
      options.scrollTop = scrollTop
    }
    if (focusSelector) {
      this.#modalFocus.focusInitial(focusSelector)
    }
  }
  readonly #onClick = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const actionTarget = target.closest<HTMLElement>('[data-ui-action]')
    const action = actionTarget?.dataset.uiAction
    if (!(actionTarget && action)) {
      return
    }
    switch (action) {
      case 'navigate-back-from-configurator-station-detail':
        dispatchUiAction(this, action)
        return
      case 'open-configurator-station-compatibility-picker':
        this.#openCompatibilityPicker(actionTarget)
        return
      case 'dismiss-configurator-station-compatibility-picker':
        this.#dismissCompatibilityPicker()
        return
      case 'toggle-configurator-station-compatibility':
        this.#toggleCompatibility(target)
        return
      case 'save-configurator-station-compatibilities':
        this.#saveCompatibilities()
        return
      case 'dismiss-historical-rename-warning':
        this.#renameWarningOpen = false
        this.#render()
        return
      case 'open-load-profile-picker':
        this.#openLoadProfilePicker(actionTarget)
        return
      case 'dismiss-load-profile-picker':
        this.#dismissLoadProfilePicker()
        return
      case 'choose-load-profile':
        this.#chooseLoadProfile(target)
        return
      case 'save-configurator-station':
        this.#save()
        return
      case 'delete-configurator-station':
        this.#delete()
        return
    }
  }
  #toggleCompatibility(target: Element): void {
    if (this.#isCompatibilitySaving) {
      return
    }
    const variantId =
      target.closest<HTMLElement>('[data-variant-id]')?.dataset.variantId
    if (
      !(
        variantId &&
        (this.#state.compatibility?.eligible_variants ?? []).some(
          (variant) => variant.variant_id === variantId,
        )
      )
    ) {
      return
    }
    if (this.#compatibilitySelectionDraft.has(variantId)) {
      this.#compatibilitySelectionDraft.delete(variantId)
    } else {
      this.#compatibilitySelectionDraft.add(variantId)
    }
    this.#compatibilitySubmitError = null
    this.#emitDraftState()
    this.#rerenderCompatibilityPickerPreservingScroll(
      `[data-variant-id="${CSS.escape(variantId)}"]`,
    )
  }
  #saveCompatibilities(): void {
    const stationId = this.#state.station?.id
    if (!stationId || this.#isCompatibilitySaving) {
      return
    }
    this.#isCompatibilitySaving = true
    this.#compatibilitySubmitError = null
    this.#render()
    this.#modalFocus.focusInitial('[data-field="compatibility-search"]')
    dispatchUiAction(
      this,
      'save-configurator-station-compatibilities',
      {
        gymId: this.#state.gymId,
        stationId,
        exerciseVariantIds: [...this.#compatibilitySelectionDraft],
      },
      (result) => {
        this.#isCompatibilitySaving = false
        if (result.ok) {
          this.#dismissCompatibilityPicker()
        } else {
          this.#compatibilitySubmitError =
            result.errorMessage ??
            'Unable to save compatible Exercise Variants right now.'
          this.#render()
          this.#modalFocus.focusInitial('[data-field="compatibility-search"]')
        }
      },
    )
  }
  #chooseLoadProfile(target: Element): void {
    const profileId =
      target.closest<HTMLElement>('[data-profile-id]')?.dataset.profileId
    if (
      !(
        profileId &&
        this.#availableProfiles().some((profile) => profile.id === profileId)
      )
    ) {
      return
    }
    this.#loadProfileIdDraft = profileId
    this.#touched = true
    this.#submitError = null
    this.#loadProfilePickerOpen = false
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close()
  }
  #saveRequest(): { name: string; load_profile_id?: string } {
    const name = this.#nameDraft.trim()
    if (this.#state.station && this.#isHistorical()) {
      return { name }
    }
    return { name, load_profile_id: this.#loadProfileIdDraft }
  }
  #save(): void {
    const nameError = this.#nameError()
    const loadProfileError = this.#isHistorical()
      ? null
      : this.#loadProfileError()
    if (nameError || loadProfileError) {
      this.#touched = true
      this.#submitError = nameError ?? loadProfileError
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
    const request = this.#saveRequest()
    this.#isSaving = true
    this.#renameWarningOpen = false
    this.#submitError = null
    this.#render()
    dispatchUiAction(
      this,
      'save-configurator-station',
      {
        gymId: this.#state.gymId,
        stationId: this.#state.station?.id ?? null,
        request,
      },
      (result) => {
        this.#isSaving = false
        this.#submitError = result.ok ? null : (result.errorMessage ?? null)
        this.#render()
      },
    )
  }
  #delete(): void {
    const station = this.#state.station
    if (station?.status !== 'new' || this.#isSaving || this.#isDeleting) {
      return
    }
    this.#isDeleting = true
    this.#submitError = null
    this.#render()
    dispatchUiAction(
      this,
      'delete-configurator-station',
      { gymId: this.#state.gymId, stationId: station.id },
      (result) => {
        this.#isDeleting = false
        this.#submitError = result.ok ? null : (result.errorMessage ?? null)
        this.#render()
      },
    )
  }
  #renderLoadProfilePicker(profiles: LoadProfileSummary[]): string {
    if (!this.#loadProfilePickerOpen) {
      return ''
    }
    const query = this.#loadProfileSearch.trim().toLocaleLowerCase('en-US')
    const matches = profiles.filter((profile) =>
      profile.name.toLocaleLowerCase('en-US').includes(query),
    )
    const options =
      matches.length === 0
        ? '<p class="start-copy">No matching Load Profiles.</p>'
        : matches
            .map((profile) =>
              renderLoadProfileOption(profile, this.#loadProfileIdDraft),
            )
            .join('')
    return `<div class="secs-picker-layer" role="presentation"><button type="button" class="secs-picker-backdrop" data-ui-action="dismiss-load-profile-picker" aria-label="Close Load Profile picker"></button><section class="secs-picker-sheet configurator-load-profile-picker" role="dialog" aria-modal="true" aria-labelledby="configurator-load-profile-picker-title"><header class="configurator-load-profile-picker-header"><h2 id="configurator-load-profile-picker-title" class="secs-picker-title">Choose Load Profile</h2><input class="configurator-control" data-field="load-profile-search" type="search" value="${escapeHtml(this.#loadProfileSearch)}" placeholder="Search Load Profiles" aria-label="Search Load Profiles" autocomplete="off" /></header><div class="configurator-load-profile-picker-options" role="listbox" aria-label="Available Load Profiles">${options}</div></section></div>`
  }
  #renderCompatibilitySummary(): string {
    if (!this.#state.station) {
      return ''
    }
    return renderStationCompatibilitySummary({
      isLoading: this.#state.isCompatibilityLoading,
      error: this.#state.compatibilityError,
      compatibility: this.#state.compatibility,
    })
  }
  #renderCompatibilityPicker(): string {
    if (!this.#compatibilityPickerOpen) {
      return ''
    }
    return renderStationCompatibilityPicker({
      compatibility: this.#state.compatibility,
      search: this.#compatibilitySearch,
      selected: this.#compatibilitySelectionDraft,
      error: this.#compatibilitySubmitError,
      isSaving: this.#isCompatibilitySaving,
    })
  }
  #controlDisabled(): string {
    return this.#isSaving || this.#isDeleting ? 'disabled' : ''
  }
  #renderNameField(): string {
    const nameError = this.#nameError()
    const showError = Boolean(nameError) && this.#touched
    return `<label class="configurator-field" for="configurator-station-name"><span class="configurator-field-label">Name</span><input id="configurator-station-name" class="configurator-control" data-field="name" value="${escapeHtml(this.#nameDraft)}" required aria-required="true" aria-invalid="${nameError ? 'true' : 'false'}"${showError ? ' aria-describedby="configurator-station-name-error"' : ''} ${this.#controlDisabled()} />${showError ? `<span id="configurator-station-name-error" class="configurator-field-error">${escapeHtml(nameError ?? '')}</span>` : ''}</label>`
  }
  #renderLoadProfileField(profiles: LoadProfileSummary[]): string {
    if (this.#isHistorical()) {
      return ''
    }
    const loadProfileError = this.#loadProfileError()
    const showError = Boolean(loadProfileError) && this.#touched
    const selectedProfile = profiles.find(
      (profile) => profile.id === this.#loadProfileIdDraft,
    )
    return `<div class="configurator-field"><span id="configurator-station-load-profile-label" class="configurator-field-label">Load Profile</span><button id="configurator-station-load-profile" type="button" class="configurator-control configurator-load-profile-picker-trigger" data-ui-action="open-load-profile-picker" aria-labelledby="configurator-station-load-profile-label" aria-required="true" aria-invalid="${loadProfileError ? 'true' : 'false'}"${showError ? ' aria-describedby="configurator-station-load-profile-error"' : ''} aria-haspopup="dialog" aria-expanded="${this.#loadProfilePickerOpen ? 'true' : 'false'}" ${this.#controlDisabled()}>${escapeHtml(selectedProfile?.name ?? 'Choose a Load Profile')}</button>${showError ? `<span id="configurator-station-load-profile-error" class="configurator-field-error">${escapeHtml(loadProfileError ?? '')}</span>` : ''}</div>`
  }
  #renderHistoricalMetadata(): string {
    const station = this.#state.station
    if (!(station && this.#isHistorical())) {
      return ''
    }
    return `<dl class="configurator-metadata"><div><dt>Gym</dt><dd>${escapeHtml(this.#state.gymName ?? this.#state.gymId)}</dd></div><div><dt>Load Profile</dt><dd>${escapeHtml(station.load_profile.name)}</dd></div><div><dt>Status</dt><dd>${formatConfiguratorLifecycleStatus(station.status)}</dd></div></dl>`
  }
  #isSaveDisabled(): boolean {
    const loadProfileError = this.#isHistorical()
      ? null
      : this.#loadProfileError()
    return (
      this.#isSaving ||
      this.#isDeleting ||
      Boolean(this.#nameError()) ||
      Boolean(loadProfileError) ||
      (Boolean(this.#state.station) && !this.#hasChanges())
    )
  }
  #saveLabel(): string {
    if (this.#isSaving) {
      return 'Saving...'
    }
    if (!this.#state.station) {
      return 'Create Station'
    }
    return this.#isHistorical() ? 'Save Name' : 'Save Changes'
  }
  #renderActions(): string {
    const deleteButton =
      this.#state.station?.status === 'new'
        ? `<button type="button" class="configurator-action-danger" data-ui-action="delete-configurator-station" ${this.#isDeleting ? 'disabled' : ''}>${this.#isDeleting ? 'Deleting...' : 'Delete Draft'}</button>`
        : ''
    return `<div class="configurator-editor-actions"><button type="button" class="configurator-action-primary" data-ui-action="save-configurator-station" ${this.#isSaveDisabled() ? 'disabled' : ''}>${this.#saveLabel()}</button>${deleteButton}</div>`
  }
  #render(): void {
    const profiles = this.#availableProfiles()
    const submitError = this.#submitError
      ? `<p class="start-error" role="alert">${escapeHtml(this.#submitError)}</p>`
      : ''
    const warning = this.#renameWarningOpen
      ? '<pb-confirm-dialog></pb-confirm-dialog>'
      : ''
    this.innerHTML = `<div class="app-screen-shell"><button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-station-detail" aria-label="Back"><span aria-hidden="true">←</span></button><section class="screen-panel configurator-gym-editor-screen" aria-label="Station editor"><pb-configurator-header title="${this.#state.station ? 'Station' : 'New Station'}" banner></pb-configurator-header><div class="configurator-editor-card">${this.#renderNameField()}${this.#renderLoadProfileField(profiles)}${this.#renderHistoricalMetadata()}${this.#renderCompatibilitySummary()}${submitError}${this.#renderActions()}</div></section>${warning}${this.#renderLoadProfilePicker(profiles)}${this.#renderCompatibilityPicker()}</div>`
    const dialog = this.querySelector<ConfirmDialogElement>('pb-confirm-dialog')
    if (dialog) {
      dialog.state = renameWarningDialogState
    }
  }
}

export const registerPbConfiguratorStationEditorScreen = (): void => {
  if (
    typeof customElements !== 'undefined' &&
    !customElements.get(pbConfiguratorStationEditorScreenTag)
  ) {
    customElements.define(
      pbConfiguratorStationEditorScreenTag,
      PbConfiguratorStationEditorScreenElement,
    )
  }
}
registerPbConfiguratorStationEditorScreen()
