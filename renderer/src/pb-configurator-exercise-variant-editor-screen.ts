import type {
  ConfiguratorExerciseVariant,
  ConfiguratorExerciseVariantCompatibilityResponse,
  ConfiguratorExerciseVariantCreateRequest,
  ConfiguratorExerciseVariantUpdateRequest,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { ModalFocus } from './modal-focus'
import { formatConfiguratorLifecycleStatus } from './pb-configurator-status'
import { dispatchUiAction } from './ui-action-events'
import { escapeHtml } from './escape-html'
import {
  renderCompatibilityPicker,
  renderCompatibilitySection,
} from './pb-configurator-exercise-variant-compatibility'
import './pb-configurator-header'
import './pb-confirm-dialog'
export const pbConfiguratorExerciseVariantEditorScreenTag =
  'pb-configurator-exercise-variant-editor-screen'
export type ConfiguratorExerciseVariantEditorScreenState = {
  exerciseId: string
  exerciseName: string
  variant: ConfiguratorExerciseVariant | null
  isLoading: boolean
  errorMessage: string | null
  compatibility?: ConfiguratorExerciseVariantCompatibilityResponse | null
  isCompatibilityLoading?: boolean
  compatibilityError?: string | null
}
type Result = { ok: boolean; errorMessage?: string }
type ConfirmDialogElement = HTMLElement & {
  state: import('./pb-confirm-dialog').ConfirmDialogState
}
type StructuralDraft = {
  requires: boolean
  load: 'TOTAL' | 'PER_SIDE'
  tracking: 'BILATERAL' | 'UNILATERAL'
  reps: 'REPS' | 'SECS'
}
const renameWarningDialogState = {
  accessibleName: 'Historical variant rename warning',
  message:
    'Renaming an active or inactive Variant can affect how historical workouts are understood. Save this name change?',
  dismissAction: 'dismiss-historical-variant-rename-warning',
  dismissLabel: 'Keep Editing',
  confirmAction: 'save-configurator-exercise-variant',
  confirmLabel: 'Save Name',
  backdrop: false,
}
const renderField = (label: string, body: string, id: string) =>
  `<label class="configurator-field" for="${id}"><span class="configurator-field-label">${label}</span>${body}</label>`
const renderChoice = (
  label: string,
  name: string,
  value: string,
  checked: boolean,
) =>
  `<label class="configurator-option-choice"><input id="configurator-exercise-variant-${name}-${value.toLocaleLowerCase().replaceAll('_', '-')}" type="radio" data-field="${name}" name="${name}" value="${value}" aria-required="false" aria-invalid="false" ${checked ? 'checked' : ''}/> ${label}</label>`
const renderOptionGroup = (label: string, choices: string) =>
  `<fieldset class="configurator-field configurator-option-group" aria-required="false"><legend class="configurator-field-label">${label}</legend><div class="configurator-option-choices">${choices}</div></fieldset>`
const renderStructuralFields = (
  draft: StructuralDraft,
  historical: boolean,
): string => {
  if (historical) {
    return `<dl class="configurator-metadata"><div><dt>Requires station</dt><dd>${draft.requires ? 'Yes' : 'No'}</dd></div></dl>`
  }
  const requiresStation = renderField(
    'Requires station',
    `<input id="configurator-exercise-variant-requires-station" type="checkbox" data-field="requires-station" aria-required="false" aria-invalid="false" ${draft.requires ? 'checked' : ''}/>`,
    'configurator-exercise-variant-requires-station',
  )
  const loadInput = renderOptionGroup(
    'Load input',
    renderChoice('Total', 'load-input-mode', 'TOTAL', draft.load === 'TOTAL') +
      renderChoice(
        'Per side',
        'load-input-mode',
        'PER_SIDE',
        draft.load === 'PER_SIDE',
      ),
  )
  const setTracking = renderOptionGroup(
    'Set tracking',
    renderChoice(
      'Bilateral',
      'set-tracking-mode',
      'BILATERAL',
      draft.tracking === 'BILATERAL',
    ) +
      renderChoice(
        'Unilateral',
        'set-tracking-mode',
        'UNILATERAL',
        draft.tracking === 'UNILATERAL',
      ),
  )
  const repetitionKind = renderOptionGroup(
    'Repetition kind',
    renderChoice('Reps', 'repetition-kind', 'REPS', draft.reps === 'REPS') +
      renderChoice('Seconds', 'repetition-kind', 'SECS', draft.reps === 'SECS'),
  )
  return `${requiresStation}${loadInput}${setTracking}${repetitionKind}`
}
class PbConfiguratorExerciseVariantEditorScreenElement extends HTMLElement {
  #state: ConfiguratorExerciseVariantEditorScreenState = {
    exerciseId: '',
    exerciseName: '',
    variant: null,
    isLoading: false,
    errorMessage: null,
  }
  #key: string | null = null
  #name = ''
  #requires = true
  #load: 'TOTAL' | 'PER_SIDE' = 'TOTAL'
  #tracking: 'BILATERAL' | 'UNILATERAL' = 'BILATERAL'
  #reps: 'REPS' | 'SECS' = 'REPS'
  #saving = false
  #deleting = false
  #warning = false
  #error: string | null = null
  #touched = false
  #picker = false
  #search = ''
  #selected = new Set<string>()
  #compatSaving = false
  #compatError: string | null = null
  readonly #modalFocus = new ModalFocus(this)
  readonly #text = new TextInputBinding(this, ({ field, value }) =>
    this.#input(field, value),
  )
  connectedCallback() {
    this.#render()
    this.addEventListener('click', this.#click)
    this.addEventListener('change', this.#change)
    this.addEventListener('keydown', this.#keyDown)
    this.#text.connect()
    this.#emitDraftState()
  }
  disconnectedCallback() {
    this.removeEventListener('click', this.#click)
    this.removeEventListener('change', this.#change)
    this.removeEventListener('keydown', this.#keyDown)
    this.#text.disconnect()
  }
  get state() {
    return this.#state
  }
  set state(v: ConfiguratorExerciseVariantEditorScreenState) {
    this.#state = v
    const key = v.variant ? `edit:${v.variant.id}` : `create:${v.exerciseId}`
    if (key !== this.#key) {
      this.#key = key
      const x = v.variant
      this.#name = x?.name ?? ''
      this.#requires = x?.requires_station ?? true
      this.#load = x?.load_input_mode ?? 'TOTAL'
      this.#tracking = x?.set_tracking_mode ?? 'BILATERAL'
      this.#reps = x?.repetition_kind ?? 'REPS'
      this.#saving = false
      this.#deleting = false
      this.#warning = false
      this.#error = null
      this.#touched = false
      this.#picker = false
      this.#search = ''
      this.#selected = new Set()
      this.#compatSaving = false
      this.#compatError = null
    }
    this.#render()
  }
  readonly #historical = () =>
    this.#state.variant?.status === 'active' ||
    this.#state.variant?.status === 'inactive'
  readonly #hasChanges = () => {
    const variant = this.#state.variant
    const fieldsChanged = variant
      ? this.#name.trim() !== variant.name.trim() ||
        (!this.#historical() &&
          (this.#requires !== variant.requires_station ||
            this.#load !== variant.load_input_mode ||
            this.#tracking !== variant.set_tracking_mode ||
            this.#reps !== variant.repetition_kind))
      : this.#name.trim().length > 0 ||
        !this.#requires ||
        this.#load !== 'TOTAL' ||
        this.#tracking !== 'BILATERAL' ||
        this.#reps !== 'REPS'
    const enabled = new Set(
      (this.#state.compatibility?.enabled_stations ?? []).map(
        (station) => station.station_id,
      ),
    )
    const compatibilityChanged =
      this.#picker &&
      (enabled.size !== this.#selected.size ||
        [...enabled].some((stationId) => !this.#selected.has(stationId)))
    return fieldsChanged || compatibilityChanged
  }
  readonly #emitDraftState = () =>
    this.#emit('configurator-draft-state-changed', {
      source: 'configurator-exercise-variant-detail',
      isDirty: this.#hasChanges(),
    })
  #emit(action: string, payload?: object) {
    this.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: { action, ...(payload ? { payload } : {}) },
      }),
    )
  }
  #input(field: string, value: string) {
    if (field === 'compatibility-search') {
      this.#search = value
      this.#render()
    } else if (field === 'name') {
      this.#name = value
      this.#touched = true
      this.#error = null
      this.#emitDraftState()
      this.querySelector('.configurator-field-error, .start-error')?.remove()
      const input = this.querySelector<HTMLInputElement>('[data-field="name"]')
      if (input) {
        const invalid = !this.#name.trim()
        input.setAttribute('aria-invalid', `${invalid}`)
        if (invalid) {
          input.setAttribute(
            'aria-describedby',
            'configurator-exercise-variant-name-error',
          )
        } else {
          input.removeAttribute('aria-describedby')
        }
      }
      if (!this.#name.trim()) {
        const fieldElement = input?.closest('.configurator-field')
        if (fieldElement) {
          const message = document.createElement('span')
          message.id = 'configurator-exercise-variant-name-error'
          message.className = 'configurator-field-error'
          message.textContent = 'Name is required.'
          fieldElement.append(message)
        }
      }
      const button = this.querySelector<HTMLButtonElement>(
        '[data-ui-action="save-configurator-exercise-variant"]',
      )
      if (button) {
        button.disabled = this.#saving || this.#deleting || !this.#name.trim()
      }
    }
  }
  readonly #change = (e: Event) => {
    if (this.#historical() || !(e.target instanceof HTMLInputElement)) {
      return
    }
    const t = e.target
    if (t.dataset.field === 'requires-station') {
      this.#requires = t.checked
    }
    if (
      t.dataset.field === 'load-input-mode' &&
      (t.value === 'TOTAL' || t.value === 'PER_SIDE')
    ) {
      this.#load = t.value
    }
    if (
      t.dataset.field === 'set-tracking-mode' &&
      (t.value === 'BILATERAL' || t.value === 'UNILATERAL')
    ) {
      this.#tracking = t.value
    }
    if (
      t.dataset.field === 'repetition-kind' &&
      (t.value === 'REPS' || t.value === 'SECS')
    ) {
      this.#reps = t.value
    }
    this.#touched = true
    this.#emitDraftState()
    this.#render()
  }
  readonly #keyDown = (e: KeyboardEvent) => {
    this.#modalFocus.handleKeyDown(
      e,
      this.querySelector<HTMLElement>('[role=dialog]'),
      () => this.#dismissPicker(),
    )
  }
  #openPicker(invoker: HTMLElement) {
    this.#selected = new Set(
      (this.#state.compatibility?.enabled_stations ?? []).map(
        (x) => x.station_id,
      ),
    )
    this.#search = ''
    this.#compatError = null
    this.#picker = true
    this.#render()
    this.#modalFocus.open(invoker, '[data-field="compatibility-search"]')
  }
  #dismissPicker() {
    if (this.#compatSaving) {
      return
    }
    this.#picker = false
    this.#search = ''
    this.#compatError = null
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close()
  }
  #toggle(stationId: string) {
    if (
      this.#compatSaving ||
      !(this.#state.compatibility?.eligible_stations ?? []).some(
        (x) => x.station_id === stationId,
      )
    ) {
      return
    }
    const scrollTop =
      this.querySelector<HTMLElement>(
        '.configurator-exercise-variant-compatibility-picker-options',
      )?.scrollTop ?? 0
    if (this.#selected.has(stationId)) {
      this.#selected.delete(stationId)
    } else {
      this.#selected.add(stationId)
    }
    this.#compatError = null
    this.#emitDraftState()
    this.#render()
    const options = this.querySelector<HTMLElement>(
      '.configurator-exercise-variant-compatibility-picker-options',
    )
    if (options) {
      options.scrollTop = scrollTop
    }
    this.#modalFocus.focusInitial(
      `[data-station-id="${CSS.escape(stationId)}"]`,
    )
  }
  readonly #click = (e: Event) => {
    const target = e.target instanceof Element ? e.target : null
    const actionTarget = target?.closest<HTMLElement>('[data-ui-action]')
    const action = actionTarget?.dataset.uiAction
    if (!(target && actionTarget && action)) {
      return
    }
    switch (action) {
      case 'navigate-back-from-configurator-exercise-variant-detail':
        this.#emit(action)
        return
      case 'open-configurator-exercise-variant-compatibility-picker':
        this.#openPicker(actionTarget)
        return
      case 'dismiss-configurator-exercise-variant-compatibility-picker':
        this.#dismissPicker()
        return
      case 'open-configurator-exercise-variant-compatible-station':
        this.#openCompatibleStation(target)
        return
      case 'toggle-configurator-exercise-variant-compatibility':
        this.#toggleFromTarget(target)
        return
      case 'save-configurator-exercise-variant-compatibilities':
        this.#saveCompatibilities()
        return
      case 'dismiss-historical-variant-rename-warning':
        this.#warning = false
        this.#render()
        return
      case 'save-configurator-exercise-variant':
        this.#save()
        return
      case 'delete-configurator-exercise-variant':
        this.#delete()
        return
    }
  }
  #openCompatibleStation(target: Element) {
    const row = target.closest<HTMLElement>('[data-gym-id][data-station-id]')
    const gymId = row?.dataset.gymId
    const stationId = row?.dataset.stationId
    if (gymId && stationId) {
      this.#emit('open-configurator-exercise-variant-compatible-station', {
        gymId,
        stationId,
      })
    }
  }
  #toggleFromTarget(target: Element) {
    const id =
      target.closest<HTMLElement>('[data-station-id]')?.dataset.stationId
    if (id) {
      this.#toggle(id)
    }
  }
  #saveCompatibilities() {
    const variantId = this.#state.variant?.id
    if (!variantId || this.#compatSaving) {
      return
    }
    this.#compatSaving = true
    this.#compatError = null
    this.#render()
    this.#modalFocus.focusInitial('[data-field="compatibility-search"]')
    dispatchUiAction(
      this,
      'save-configurator-exercise-variant-compatibilities',
      {
        exerciseId: this.#state.exerciseId,
        variantId,
        stationIds: [...this.#selected],
      },
      (r: Result) => {
        this.#compatSaving = false
        if (r.ok) {
          this.#dismissPicker()
        } else {
          this.#compatError =
            r.errorMessage ?? 'Unable to save compatible Stations right now.'
          this.#render()
          this.#modalFocus.focusInitial('[data-field="compatibility-search"]')
        }
      },
    )
  }
  #saveRequest():
    | ConfiguratorExerciseVariantCreateRequest
    | ConfiguratorExerciseVariantUpdateRequest {
    const request =
      this.#state.variant && this.#historical()
        ? { name: this.#name.trim() }
        : {
            name: this.#name.trim(),
            requires_station: this.#requires,
            load_input_mode: this.#load,
            set_tracking_mode: this.#tracking,
            repetition_kind: this.#reps,
          }
    return request as
      | ConfiguratorExerciseVariantCreateRequest
      | ConfiguratorExerciseVariantUpdateRequest
  }
  #save() {
    if (!this.#name.trim()) {
      this.#touched = true
      this.#error = 'Name is required.'
      this.#render()
      return
    }
    if (
      this.#historical() &&
      this.#name.trim() !== this.#state.variant?.name &&
      !this.#warning
    ) {
      this.#warning = true
      this.#render()
      return
    }
    if (this.#saving || this.#deleting) {
      return
    }
    const request = this.#saveRequest()
    this.#saving = true
    this.#warning = false
    this.#render()
    dispatchUiAction(
      this,
      'save-configurator-exercise-variant',
      {
        exerciseId: this.#state.exerciseId,
        variantId: this.#state.variant?.id ?? null,
        request,
      },
      (r: Result) => {
        this.#saving = false
        this.#error = r.ok ? null : (r.errorMessage ?? null)
        this.#render()
      },
    )
  }
  #delete() {
    const v = this.#state.variant
    if (v?.status !== 'new' || this.#saving || this.#deleting) {
      return
    }
    this.#deleting = true
    this.#render()
    dispatchUiAction(
      this,
      'delete-configurator-exercise-variant',
      { exerciseId: this.#state.exerciseId, variantId: v.id },
      (r: Result) => {
        this.#deleting = false
        this.#error = r.ok ? null : (r.errorMessage ?? null)
        this.#render()
      },
    )
  }
  #compatibility() {
    if (!this.#state.variant?.requires_station) {
      return ''
    }
    return renderCompatibilitySection({
      isLoading: this.#state.isCompatibilityLoading,
      error: this.#state.compatibilityError,
      compatibility: this.#state.compatibility,
    })
  }
  #pickerMarkup() {
    if (!this.#picker) {
      return ''
    }
    return renderCompatibilityPicker({
      compatibility: this.#state.compatibility,
      search: this.#search,
      selected: this.#selected,
      error: this.#compatError,
      isSaving: this.#compatSaving,
    })
  }
  #renderNameField() {
    const showError = this.#touched && !this.#name.trim()
    return renderField(
      'Name',
      `<input id="configurator-exercise-variant-name" class="configurator-control" data-field="name" value="${escapeHtml(this.#name)}" required aria-required="true" aria-invalid="${this.#name.trim() ? 'false' : 'true'}"${showError ? ' aria-describedby="configurator-exercise-variant-name-error"' : ''}/>${showError ? '<span id="configurator-exercise-variant-name-error" class="configurator-field-error">Name is required.</span>' : ''}`,
      'configurator-exercise-variant-name',
    )
  }
  #saveLabel() {
    if (this.#saving) {
      return 'Saving...'
    }
    return this.#state.variant ? 'Save Variant' : 'Create Variant'
  }
  #renderActions() {
    const disabled = this.#saving || this.#deleting || !this.#name.trim()
    const deleteButton =
      this.#state.variant?.status === 'new'
        ? `<button type="button" class="configurator-action-danger" data-ui-action="delete-configurator-exercise-variant">${this.#deleting ? 'Deleting...' : 'Delete Draft'}</button>`
        : ''
    return `<div class="configurator-editor-actions"><button type="button" class="configurator-action-primary" data-ui-action="save-configurator-exercise-variant" ${disabled ? 'disabled' : ''}>${this.#saveLabel()}</button>${deleteButton}</div>`
  }
  #renderBody() {
    if (this.#state.isLoading) {
      return '<p class="start-status">Loading Variant...</p>'
    }
    if (this.#state.errorMessage) {
      return `<p class="start-error">${escapeHtml(this.#state.errorMessage)}</p>`
    }
    const v = this.#state.variant
    const status = v
      ? `<dl class="configurator-metadata"><div><dt>Status</dt><dd>${formatConfiguratorLifecycleStatus(v.status)}</dd></div></dl>`
      : ''
    const structural = renderStructuralFields(
      {
        requires: this.#requires,
        load: this.#load,
        tracking: this.#tracking,
        reps: this.#reps,
      },
      this.#historical(),
    )
    const error = this.#error
      ? `<p class="start-error">${escapeHtml(this.#error)}</p>`
      : ''
    return `<div class="configurator-editor-card">${this.#renderNameField()}${status}${structural}${this.#compatibility()}${error}${this.#renderActions()}</div>`
  }
  #render() {
    const v = this.#state.variant
    const warning = this.#warning
      ? '<pb-confirm-dialog></pb-confirm-dialog>'
      : ''
    this.innerHTML = `<div class="app-screen-shell"><button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-exercise-variant-detail" aria-label="Back">←</button><section class="screen-panel configurator-gym-editor-screen" aria-label="Variant editor"><pb-configurator-header title="${v ? 'Variant' : 'New Variant'}" context="${escapeHtml(this.#state.exerciseName)}" banner></pb-configurator-header>${this.#renderBody()}</section>${warning}${this.#pickerMarkup()}</div>`
    const dialog = this.querySelector<ConfirmDialogElement>('pb-confirm-dialog')
    if (dialog) {
      dialog.state = renameWarningDialogState
    }
  }
}
export const registerPbConfiguratorExerciseVariantEditorScreen = () => {
  if (
    typeof customElements !== 'undefined' &&
    !customElements.get(pbConfiguratorExerciseVariantEditorScreenTag)
  ) {
    customElements.define(
      pbConfiguratorExerciseVariantEditorScreenTag,
      PbConfiguratorExerciseVariantEditorScreenElement,
    )
  }
}
registerPbConfiguratorExerciseVariantEditorScreen()
