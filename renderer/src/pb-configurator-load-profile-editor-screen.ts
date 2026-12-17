import type {
  LoadProfileCreateRequest,
  LoadProfileDetailResponse,
  LoadProfileSummary,
  LoadProfileUpdateRequest,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { dispatchUiAction, findClickedActionElement } from './ui-action-events'
import { escapeHtml } from './escape-html'
import { pluralize } from './format-text'
import './pb-configurator-header'
import './pb-confirm-dialog'

export const pbConfiguratorLoadProfileEditorScreenTag =
  'pb-configurator-load-profile-editor-screen'

export type ConfiguratorLoadProfileEditorScreenState = {
  mode: 'create' | 'edit'
  loadProfiles: LoadProfileSummary[]
  detail: LoadProfileDetailResponse | null
  isLoading: boolean
  errorMessage: string | null
}

type WeightUnit = 'KG' | 'LBS'
type DefinitionKind = 'fixed_list' | 'formula'
type UiAction =
  | 'toggle-side-menu'
  | 'close-side-menu'
  | 'navigate-workout'
  | 'navigate-configurator-load-profiles'
  | 'navigate-settings'
  | 'navigate-about'
  | 'logout'
  | 'navigate-back-from-configurator-load-profile-detail'

type SaveResult = {
  ok: boolean
  errorMessage?: string
}

type SaveDetail = {
  action: 'save-configurator-load-profile'
  payload: {
    mode: 'create' | 'edit'
    loadProfileId: string | null
    request: LoadProfileCreateRequest | LoadProfileUpdateRequest
  }
  respond: (result: SaveResult) => void
}

type DeleteDetail = {
  action: 'delete-configurator-load-profile'
  payload: {
    loadProfileId: string
  }
  respond: (result: SaveResult) => void
}

const formatValues = (values: number[], weightUnit: WeightUnit): string =>
  values.length === 0
    ? 'No values'
    : values.map((value) => `${value} ${weightUnit}`).join(' · ')

const formatLoadRange = (loads: number[], weightUnit: WeightUnit): string => {
  const sortedLoads = [...loads].sort((left, right) => left - right)
  const first = sortedLoads[0]
  const last = sortedLoads.at(-1)
  if (first === undefined || last === undefined) {
    return ''
  }
  if (first === last) {
    return `${first} ${weightUnit}`
  }

  return `${first}–${last} ${weightUnit}`
}

const parseNumericDraft = (value: string): number | null => {
  const trimmed = value.trim()
  if (trimmed.length === 0) {
    return null
  }

  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

const parseFixedListDraft = (
  value: string,
): { values: number[]; invalidToken: string | null } => {
  const tokens = value
    .split(/[\s,]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)

  if (tokens.length === 0) {
    return { values: [], invalidToken: null }
  }

  const values: number[] = []
  for (const token of tokens) {
    const parsed = Number(token)
    if (!Number.isFinite(parsed)) {
      return { values: [], invalidToken: token }
    }
    values.push(parsed)
  }

  return { values, invalidToken: null }
}

const optionalNumberText = (value: number | undefined): string =>
  value === undefined ? '' : String(value)

const draftKey = (value: ConfiguratorLoadProfileEditorScreenState): string => {
  if (value.mode === 'create') {
    return 'create'
  }
  return value.detail ? `edit:${value.detail.id}` : 'edit:loading'
}

type ConfirmDialogElement = HTMLElement & {
  state: import('./pb-confirm-dialog').ConfirmDialogState
}

class PbConfiguratorLoadProfileEditorScreenElement extends HTMLElement {
  #state: ConfiguratorLoadProfileEditorScreenState = {
    mode: 'create',
    loadProfiles: [],
    detail: null,
    isLoading: false,
    errorMessage: null,
  }

  #loadedKey: string | null = null
  #nameDraft = ''
  #weightUnitDraft: WeightUnit = 'KG'
  #definitionKindDraft: DefinitionKind = 'fixed_list'
  #fixedListDraft = ''
  #formulaMinDraft = ''
  #formulaStepDraft = ''
  #submitError: string | null = null
  #isSaving = false
  #isDeleting = false
  #renameWarningOpen = false
  readonly #touchedFields = new Set<string>()
  #saveAttempted = false
  readonly #textInput = new TextInputBinding(this, ({ field, value }) =>
    this.#onTextInput(field, value),
  )

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
    this.#textInput.connect()
    this.addEventListener('change', this.#onChange)
    this.#emitDraftState()
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.#textInput.disconnect()
    this.removeEventListener('change', this.#onChange)
  }

  get state(): ConfiguratorLoadProfileEditorScreenState {
    return this.#state
  }

  set state(value: ConfiguratorLoadProfileEditorScreenState) {
    this.#state = value
    const nextKey = draftKey(value)
    if (
      nextKey !== this.#loadedKey &&
      (value.mode === 'create' || value.detail)
    ) {
      this.#loadedKey = nextKey
      this.#submitError = null
      this.#isSaving = false
      this.#isDeleting = false
      this.#renameWarningOpen = false
      this.#touchedFields.clear()
      this.#saveAttempted = false
      if (value.mode === 'create') {
        this.#nameDraft = ''
        this.#weightUnitDraft = 'KG'
        this.#definitionKindDraft = 'fixed_list'
        this.#fixedListDraft = ''
        this.#formulaMinDraft = ''
        this.#formulaStepDraft = ''
      } else if (value.detail) {
        this.#nameDraft = value.detail.name
        this.#weightUnitDraft = value.detail.weight_unit
        this.#definitionKindDraft = value.detail.definition.kind
        this.#fixedListDraft = (value.detail.definition.values ?? []).join('\n')
        this.#formulaMinDraft = optionalNumberText(value.detail.definition.min)
        this.#formulaStepDraft = optionalNumberText(
          value.detail.definition.step,
        )
      }
    }
    this.#render()
  }

  #getNameError(): string | null {
    const trimmedName = this.#nameDraft.trim()
    if (trimmedName.length === 0) {
      return 'Name is required.'
    }

    const normalizedName = trimmedName.toLocaleLowerCase('en-US')
    const currentId = this.#state.detail?.id ?? null
    const duplicate = this.#state.loadProfiles.some(
      (profile) =>
        profile.id !== currentId &&
        profile.name.trim().toLocaleLowerCase('en-US') === normalizedName,
    )

    return duplicate ? 'Name must be unique.' : null
  }

  #getDefinitionError(): string | null {
    if (this.#definitionKindDraft === 'fixed_list') {
      const parsed = parseFixedListDraft(this.#fixedListDraft)
      if (parsed.invalidToken) {
        return `Could not read '${parsed.invalidToken}' as a weight.`
      }
      if (parsed.values.length === 0) {
        return 'Add at least one fixed value.'
      }
      return null
    }

    const min = parseNumericDraft(this.#formulaMinDraft)
    const step = parseNumericDraft(this.#formulaStepDraft)
    if (min === null) {
      return 'Formula minimum must be a number.'
    }
    if (step === null || step <= 0) {
      return 'Formula step must be a positive number.'
    }
    return null
  }

  #isDraftEditable(): boolean {
    return this.#state.mode === 'create' || this.#state.detail?.status === 'new'
  }

  #isHistoricalProfile(): boolean {
    return (
      this.#state.detail?.status === 'active' ||
      this.#state.detail?.status === 'inactive'
    )
  }

  #hasHistoricalRenameChange(): boolean {
    if (!(this.#isHistoricalProfile() && this.#state.detail)) {
      return false
    }

    return this.#nameDraft.trim() !== this.#state.detail.name.trim()
  }

  #hasDraftChanges(): boolean {
    if (this.#state.mode === 'create') {
      return (
        this.#nameDraft.trim().length > 0 ||
        this.#weightUnitDraft !== 'KG' ||
        this.#definitionKindDraft !== 'fixed_list' ||
        this.#fixedListDraft.trim().length > 0 ||
        this.#formulaMinDraft.trim().length > 0 ||
        this.#formulaStepDraft.trim().length > 0
      )
    }
    const detail = this.#state.detail
    if (!detail) {
      return false
    }
    if (this.#nameDraft.trim() !== detail.name.trim()) {
      return true
    }
    if (!this.#isDraftEditable()) {
      return false
    }
    return (
      this.#weightUnitDraft !== detail.weight_unit ||
      this.#definitionKindDraft !== detail.definition.kind ||
      this.#fixedListDraft !== (detail.definition.values ?? []).join('\n') ||
      this.#formulaMinDraft !== optionalNumberText(detail.definition.min) ||
      this.#formulaStepDraft !== optionalNumberText(detail.definition.step)
    )
  }

  #emitDraftState(): void {
    dispatchUiAction(this, 'configurator-draft-state-changed', {
      source: 'configurator-load-profile-detail',
      isDirty: this.#hasDraftChanges(),
    })
  }

  #shouldShowFieldError(field: 'name' | 'definition'): boolean {
    return this.#saveAttempted || this.#touchedFields.has(field)
  }

  #buildRequest(): LoadProfileCreateRequest | LoadProfileUpdateRequest | null {
    const nameError = this.#getNameError()
    const definitionError = this.#getDefinitionError()
    if (nameError || definitionError) {
      return null
    }

    let definition: LoadProfileCreateRequest['definition']
    if (this.#definitionKindDraft === 'fixed_list') {
      definition = {
        kind: 'fixed_list',
        values: parseFixedListDraft(this.#fixedListDraft).values,
      }
    } else {
      const min = parseNumericDraft(this.#formulaMinDraft)
      const step = parseNumericDraft(this.#formulaStepDraft)
      if (min === null || step === null) {
        return null
      }
      definition = { kind: 'formula', min, step }
    }

    if (this.#state.mode === 'create') {
      return {
        name: this.#nameDraft.trim(),
        weight_unit: this.#weightUnitDraft,
        definition,
      }
    }

    return {
      name: this.#nameDraft.trim(),
      ...(this.#isDraftEditable()
        ? {
            weight_unit: this.#weightUnitDraft,
            definition,
          }
        : {}),
    }
  }

  readonly #onClick = (event: Event): void => {
    const actionElement = findClickedActionElement(this, event)
    if (!actionElement) {
      return
    }

    const action = actionElement.dataset.uiAction
    if (action === 'save-load-profile') {
      if (this.#isSaving || this.#isDeleting) {
        return
      }
      const request = this.#buildRequest()
      if (!request) {
        this.#saveAttempted = true
        this.#submitError = this.#getNameError() ?? this.#getDefinitionError()
        this.#render()
        return
      }

      if (
        this.#isHistoricalProfile() &&
        this.#hasHistoricalRenameChange() &&
        !this.#renameWarningOpen
      ) {
        this.#renameWarningOpen = true
        this.#submitError = null
        this.#render()
        return
      }

      this.#isSaving = true
      this.#renameWarningOpen = false
      this.#submitError = null
      this.#render()

      const saveEvent = new CustomEvent<SaveDetail>('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'save-configurator-load-profile',
          payload: {
            mode: this.#state.mode,
            loadProfileId: this.#state.detail?.id ?? null,
            request,
          },
          respond: (result) => {
            this.#isSaving = false
            this.#submitError = result.ok ? null : (result.errorMessage ?? null)
            this.#render()
          },
        },
      })
      this.dispatchEvent(saveEvent)
      return
    }

    if (action === 'delete-load-profile') {
      const loadProfileId = this.#state.detail?.id ?? null
      if (!loadProfileId || this.#isSaving || this.#isDeleting) {
        return
      }

      this.#isDeleting = true
      this.#submitError = null
      this.#render()

      const deleteEvent = new CustomEvent<DeleteDetail>('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'delete-configurator-load-profile',
          payload: { loadProfileId },
          respond: (result) => {
            this.#isDeleting = false
            this.#submitError = result.ok ? null : (result.errorMessage ?? null)
            this.#render()
          },
        },
      })
      this.dispatchEvent(deleteEvent)
      return
    }

    if (action === 'dismiss-historical-rename-warning') {
      this.#renameWarningOpen = false
      this.#render()
      return
    }

    if (action === 'navigate-back-from-configurator-load-profile-detail') {
      dispatchUiAction(this, action)
      return
    }

    dispatchUiAction(this, action as UiAction)
  }

  readonly #onTextInput = (field: string, value: string): void => {
    if (field === 'name') {
      this.#nameDraft = value
      this.#touchedFields.add('name')
    } else if (field === 'fixed-list') {
      this.#fixedListDraft = value
      this.#touchedFields.add('definition')
    } else if (field === 'formula-min') {
      this.#formulaMinDraft = value
      this.#touchedFields.add('definition')
    } else if (field === 'formula-step') {
      this.#formulaStepDraft = value
      this.#touchedFields.add('definition')
    } else {
      return
    }

    this.#submitError = null
    this.#emitDraftState()
    this.#render()
  }

  readonly #onChange = (event: Event): void => {
    const target = event.target
    if (!(target instanceof HTMLSelectElement)) {
      return
    }

    const field = target.dataset.field
    if (
      field === 'weight-unit' &&
      (target.value === 'KG' || target.value === 'LBS')
    ) {
      this.#weightUnitDraft = target.value
      this.#touchedFields.add('definition')
    }
    if (
      field === 'definition-kind' &&
      (target.value === 'fixed_list' || target.value === 'formula')
    ) {
      this.#definitionKindDraft = target.value
      this.#touchedFields.add('definition')
    }

    this.#submitError = null
    this.#emitDraftState()
    this.#render()
  }

  #renderForm(): string {
    if (this.#state.isLoading) {
      return `<p class="start-status" role="status">Loading load profile detail...</p>`
    }

    if (this.#state.errorMessage) {
      return `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage)}</p>`
    }

    if (this.#state.mode === 'edit' && !this.#state.detail) {
      return `<p class="start-error" role="alert">Unable to find that draft load profile right now.</p>`
    }

    const definitionError = this.#getDefinitionError()
    const isEditable = this.#isDraftEditable()

    return `
      <div class="configurator-editor-card">
        ${this.#renderNameField()}

        ${isEditable ? this.#renderUnitAndKindControls() : this.#renderUnitAndKindMetadata()}

        ${this.#renderDefinitionFields(isEditable, definitionError)}

        ${this.#renderDefinitionError(definitionError)}

        ${isEditable ? this.#renderParsedSummary() : ''}

        ${
          this.#submitError
            ? `<p class="start-error" role="alert">${escapeHtml(this.#submitError)}</p>`
            : ''
        }

        ${this.#renderActions(definitionError)}
      </div>
    `
  }

  #controlDisabled(): string {
    return this.#isSaving || this.#isDeleting ? 'disabled' : ''
  }

  #showsDefinitionError(definitionError: string | null): boolean {
    return Boolean(definitionError) && this.#shouldShowFieldError('definition')
  }

  #renderNameField(): string {
    const nameError = this.#getNameError()
    const showError = Boolean(nameError) && this.#shouldShowFieldError('name')
    return `
        <label class="configurator-field" for="configurator-load-profile-name">
          <span class="configurator-field-label">Name</span>
          <input
            id="configurator-load-profile-name"
            class="configurator-control"
            data-field="name"
            value="${escapeHtml(this.#nameDraft)}"
            required
            aria-required="true"
            aria-invalid="${nameError ? 'true' : 'false'}"
            ${showError ? 'aria-describedby="configurator-load-profile-name-error"' : ''}
            ${this.#controlDisabled()}
          />
          ${
            showError
              ? `<span id="configurator-load-profile-name-error" class="configurator-field-error">${escapeHtml(nameError ?? '')}</span>`
              : ''
          }
        </label>`
  }

  #renderUnitAndKindControls(): string {
    return `
              <div class="configurator-field-grid">
                <label class="configurator-field" for="configurator-load-profile-weight-unit">
                  <span class="configurator-field-label">Weight Unit</span>
                  <select id="configurator-load-profile-weight-unit" class="configurator-control" data-field="weight-unit" aria-required="false" ${this.#controlDisabled()}>
                    <option value="KG" ${this.#weightUnitDraft === 'KG' ? 'selected' : ''}>KG</option>
                    <option value="LBS" ${this.#weightUnitDraft === 'LBS' ? 'selected' : ''}>LBS</option>
                  </select>
                </label>
                <label class="configurator-field" for="configurator-load-profile-definition-kind">
                  <span class="configurator-field-label">Definition</span>
                  <select id="configurator-load-profile-definition-kind" class="configurator-control" data-field="definition-kind" aria-required="false" ${this.#controlDisabled()}>
                    <option value="fixed_list" ${this.#definitionKindDraft === 'fixed_list' ? 'selected' : ''}>Fixed list</option>
                    <option value="formula" ${this.#definitionKindDraft === 'formula' ? 'selected' : ''}>Formula</option>
                  </select>
                </label>
              </div>`
  }

  #renderUnitAndKindMetadata(): string {
    return `
              <dl class="configurator-metadata">
                <div><dt>Weight unit</dt><dd>${escapeHtml(this.#weightUnitDraft)}</dd></div>
                <div><dt>Definition</dt><dd>${this.#definitionKindDraft === 'fixed_list' ? 'Fixed list' : 'Formula'}</dd></div>
              </dl>`
  }

  #renderDefinitionFields(
    isEditable: boolean,
    definitionError: string | null,
  ): string {
    if (this.#definitionKindDraft === 'fixed_list') {
      return isEditable
        ? this.#renderFixedListField(definitionError)
        : this.#renderFixedListValues()
    }
    return isEditable
      ? this.#renderFormulaFields(definitionError)
      : this.#renderFormulaMetadata()
  }

  #renderFixedListField(definitionError: string | null): string {
    return `
                    <label class="configurator-field" for="configurator-load-profile-fixed-list">
                      <span class="configurator-field-label">Values</span>
                      <textarea id="configurator-load-profile-fixed-list" class="configurator-control" data-field="fixed-list" placeholder="2.5 5 7.5 10 12.5" required aria-required="true" aria-invalid="${definitionError ? 'true' : 'false'}" aria-describedby="configurator-load-profile-fixed-list-helper${this.#showsDefinitionError(definitionError) ? ' configurator-load-profile-definition-error' : ''}" ${this.#controlDisabled()}>${escapeHtml(this.#fixedListDraft)}</textarea>
                      <span id="configurator-load-profile-fixed-list-helper" class="configurator-field-helper">Separate values with spaces, commas, or line breaks.</span>
                    </label>`
  }

  #renderFixedListValues(): string {
    const values = this.#state.detail?.definition.values ?? []
    return `
                    <section class="configurator-load-profile-read-only-values" aria-label="Values">
                      <span class="configurator-field-label">Values · ${this.#state.detail?.definition.values?.length ?? 0}</span>
                      <p>${escapeHtml(formatValues(values, this.#weightUnitDraft))}</p>
                    </section>`
  }

  #renderFormulaInput(
    field: 'min' | 'step',
    label: string,
    value: string,
    definitionError: string | null,
  ): string {
    return `
                <label class="configurator-field" for="configurator-load-profile-formula-${field}">
                  <span class="configurator-field-label">${label}</span>
                  <input
                    id="configurator-load-profile-formula-${field}"
                    class="configurator-control"
                    data-field="formula-${field}"
                    value="${escapeHtml(value)}"
                    required aria-required="true" aria-invalid="${definitionError ? 'true' : 'false'}"${this.#showsDefinitionError(definitionError) ? ' aria-describedby="configurator-load-profile-definition-error"' : ''}
                    ${this.#controlDisabled()}
                  />
                </label>`
  }

  #renderFormulaFields(definitionError: string | null): string {
    return `
              <div class="configurator-field-grid">${this.#renderFormulaInput('min', 'Minimum', this.#formulaMinDraft, definitionError)}${this.#renderFormulaInput('step', 'Step', this.#formulaStepDraft, definitionError)}
              </div>`
  }

  #renderFormulaMetadata(): string {
    const unit = escapeHtml(this.#weightUnitDraft)
    return `
                <dl class="configurator-metadata configurator-load-profile-formula-metadata">
                  <div><dt>Minimum</dt><dd>${escapeHtml(this.#formulaMinDraft)} ${unit}</dd></div>
                  <div><dt>Step</dt><dd>${escapeHtml(this.#formulaStepDraft)} ${unit}</dd></div>
                </dl>`
  }

  #renderDefinitionError(definitionError: string | null): string {
    if (!this.#showsDefinitionError(definitionError)) {
      return ''
    }
    return `<p id="configurator-load-profile-definition-error" class="configurator-field-error">${escapeHtml(definitionError ?? '')}</p>`
  }

  #renderParsedSummary(): string {
    if (this.#definitionKindDraft !== 'fixed_list') {
      return ''
    }
    const values = parseFixedListDraft(this.#fixedListDraft).values
    if (values.length === 0) {
      return ''
    }
    return `<p class="configurator-load-profile-parsed-summary">${escapeHtml(
      `${pluralize(values.length, 'value')} · ${formatLoadRange(values, this.#weightUnitDraft)}`,
    )}</p>`
  }

  #isSaveDisabled(definitionError: string | null): boolean {
    return (
      Boolean(this.#getNameError()) ||
      Boolean(definitionError) ||
      this.#isSaving ||
      this.#isDeleting ||
      (this.#isHistoricalProfile() && !this.#hasHistoricalRenameChange()) ||
      (this.#state.mode === 'edit' && !this.#hasDraftChanges())
    )
  }

  #saveLabel(): string {
    if (this.#isSaving) {
      return 'Saving...'
    }
    if (this.#isHistoricalProfile()) {
      return 'Save Name'
    }
    return this.#state.mode === 'create' ? 'Create Profile' : 'Save Changes'
  }

  #renderDeleteButton(): string {
    if (
      !(this.#state.mode === 'edit' && this.#state.detail?.status === 'new')
    ) {
      return ''
    }
    return `
                <button
                  type="button"
                  class="configurator-action-danger"
                  data-ui-action="delete-load-profile"
                  ${this.#isDeleting ? 'disabled' : ''}
                >
                  ${this.#isDeleting ? 'Deleting...' : 'Delete Draft'}
                </button>
              `
  }

  #renderActions(definitionError: string | null): string {
    return `
        <div class="configurator-editor-actions">
          <button
            type="button"
            class="configurator-action-primary"
            data-ui-action="save-load-profile"
            ${this.#isSaveDisabled(definitionError) ? 'disabled' : ''}
          >
            ${this.#saveLabel()}
          </button>
          ${this.#renderDeleteButton()}
        </div>`
  }

  #renderHistoricalRenameWarning(): string {
    if (!(this.#renameWarningOpen && this.#isHistoricalProfile())) {
      return ''
    }

    return '<pb-confirm-dialog></pb-confirm-dialog>'
  }

  #render(): void {
    const title =
      this.#state.mode === 'create' ? 'New Load Profile' : 'Load Profile'

    this.innerHTML = `
      <div class="app-screen-shell">
        <button
          type="button"
          class="side-menu-toggle detail-back-button"
          data-ui-action="navigate-back-from-configurator-load-profile-detail"
          aria-label="Back"
        >
          <span aria-hidden="true">←</span>
        </button>
        <section
          class="screen-panel configurator-load-profile-editor-screen"
          aria-label="Load profile editor"
        >
          <pb-configurator-header title="${escapeHtml(title)}" banner></pb-configurator-header>
          ${this.#renderForm()}
        </section>
        ${this.#renderHistoricalRenameWarning()}
      </div>
    `
    const dialog = this.querySelector<ConfirmDialogElement>('pb-confirm-dialog')
    if (dialog) {
      dialog.state = {
        accessibleName: 'Historical rename warning',
        message:
          'Renaming an active or inactive load profile can affect how historical workouts are understood. Save this name change?',
        dismissAction: 'dismiss-historical-rename-warning',
        dismissLabel: 'Keep Editing',
        confirmAction: 'save-load-profile',
        confirmLabel: 'Save Name',
      }
    }
  }
}

export const registerPbConfiguratorLoadProfileEditorScreen = (): void => {
  if (
    typeof customElements !== 'undefined' &&
    !customElements.get(pbConfiguratorLoadProfileEditorScreenTag)
  ) {
    customElements.define(
      pbConfiguratorLoadProfileEditorScreenTag,
      PbConfiguratorLoadProfileEditorScreenElement,
    )
  }
}

registerPbConfiguratorLoadProfileEditorScreen()
