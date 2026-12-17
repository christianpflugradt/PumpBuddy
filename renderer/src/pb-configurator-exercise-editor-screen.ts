import type {
  ExerciseSummary,
  ConfiguratorExerciseVariant,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { formatConfiguratorLifecycleStatus } from './pb-configurator-status'
import { dispatchUiAction } from './ui-action-events'
import { escapeHtml } from './escape-html'
import { normalizeName } from './format-text'
import './pb-configurator-header'
import './pb-confirm-dialog'

export const pbConfiguratorExerciseEditorScreenTag =
  'pb-configurator-exercise-editor-screen'

export type ConfiguratorExerciseEditorScreenState = {
  mode: 'create' | 'edit'
  exercises: ExerciseSummary[]
  detail: ExerciseSummary | null
  isLoading: boolean
  errorMessage: string | null
  variants: ConfiguratorExerciseVariant[]
}

type ConfirmDialogElement = HTMLElement & {
  state: import('./pb-confirm-dialog').ConfirmDialogState
}

const draftKey = (value: ConfiguratorExerciseEditorScreenState): string => {
  if (value.mode === 'create') {
    return 'create'
  }
  return value.detail ? `edit:${value.detail.id}` : 'edit:loading'
}

const renderVariantCard = (variant: ConfiguratorExerciseVariant): string =>
  `<button type="button" class="configurator-exercise-card configurator-exercise-card--${variant.status}" data-ui-action="open-configurator-exercise-variant-detail" data-variant-id="${escapeHtml(variant.id)}"><span class="configurator-exercise-card-topline"><span class="configurator-exercise-name">${escapeHtml(variant.name)}</span><pb-configurator-status value="${variant.status}"></pb-configurator-status></span><span class="configurator-exercise-card-metadata">${variant.requires_station ? 'Station required' : 'Stationless'} · ${variant.repetition_kind === 'REPS' ? 'Reps' : 'Seconds'}</span></button>`

const renderVariantList = (variants: ConfiguratorExerciseVariant[]): string =>
  variants.length > 0
    ? `<div class="configurator-exercise-list">${variants.map(renderVariantCard).join('')}</div>`
    : '<p class="start-copy">No Variants yet.</p>'

const renderExerciseDetail = (
  detail: ExerciseSummary,
  variants: ConfiguratorExerciseVariant[],
): string =>
  `<dl class="configurator-metadata"><div><dt>Status</dt><dd>${formatConfiguratorLifecycleStatus(detail.status)}</dd></div><div><dt>Variants</dt><dd>${detail.variant_count === 1 ? '1 variant' : `${detail.variant_count} variants`}</dd></div></dl><section class="configurator-exercise-variants" aria-label="Variants"><div class="configurator-editor-actions"><button type="button" class="configurator-action-nested-add" data-ui-action="start-configurator-exercise-variant-create">+ New Variant</button></div>${renderVariantList(variants)}</section>`

const renameWarningDialogState = {
  accessibleName: 'Historical rename warning',
  message:
    'Renaming an active or inactive Exercise can affect how historical workouts are understood. Save this name change?',
  dismissAction: 'dismiss-historical-rename-warning',
  dismissLabel: 'Keep Editing',
  confirmAction: 'save-configurator-exercise',
  confirmLabel: 'Save Name',
}

const deleteWarningDialogState = (variantCount: number) => ({
  accessibleName: 'Delete draft exercise?',
  title: 'Delete draft exercise?',
  message: `This will also delete ${variantCount} ${variantCount === 1 ? 'variant' : 'variants'}.`,
  dismissAction: 'dismiss-delete-exercise-warning',
  dismissLabel: 'Cancel',
  confirmAction: 'delete-configurator-exercise',
  confirmLabel: 'Delete',
  intent: 'destructive' as const,
})

class PbConfiguratorExerciseEditorScreenElement extends HTMLElement {
  #state: ConfiguratorExerciseEditorScreenState = {
    mode: 'create',
    exercises: [],
    detail: null,
    isLoading: false,
    errorMessage: null,
    variants: [],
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

  get state(): ConfiguratorExerciseEditorScreenState {
    return this.#state
  }

  set state(value: ConfiguratorExerciseEditorScreenState) {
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
    return this.#state.exercises.some(
      (exercise) =>
        exercise.id !== currentId &&
        normalizeName(exercise.name) === normalizeName(name),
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
      source: 'configurator-exercise-detail',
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
        input.setAttribute(
          'aria-describedby',
          'configurator-exercise-name-error',
        )
      } else {
        input.removeAttribute('aria-describedby')
      }
    }
    if (error && fieldElement) {
      const message = document.createElement('span')
      message.id = 'configurator-exercise-name-error'
      message.className = 'configurator-field-error'
      message.textContent = error
      fieldElement.append(message)
    }
    const saveButton = this.querySelector<HTMLButtonElement>(
      '[data-ui-action="save-configurator-exercise"]',
    )
    if (saveButton) {
      saveButton.disabled = this.#isSaving || this.#isDeleting || Boolean(error)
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
      case 'navigate-back-from-configurator-exercise-detail':
        dispatchUiAction(this, action)
        return
      case 'start-configurator-exercise-variant-create':
        this.#startVariantCreate()
        return
      case 'open-configurator-exercise-variant-detail':
        this.#openVariantDetail(target)
        return
      case 'dismiss-historical-rename-warning':
        this.#renameWarningOpen = false
        this.#render()
        return
      case 'dismiss-delete-exercise-warning':
        this.#deleteWarningOpen = false
        this.#render()
        return
      case 'save-configurator-exercise':
        this.#save()
        return
      case 'delete-configurator-exercise':
        this.#delete()
        return
    }
  }

  #startVariantCreate(): void {
    if (this.#state.detail) {
      dispatchUiAction(this, 'start-configurator-exercise-variant-create', {
        exerciseId: this.#state.detail.id,
      })
    }
  }

  #openVariantDetail(target: Element): void {
    const variantId =
      target.closest<HTMLElement>('[data-variant-id]')?.dataset.variantId
    if (this.#state.detail && variantId) {
      dispatchUiAction(this, 'open-configurator-exercise-variant-detail', {
        exerciseId: this.#state.detail.id,
        variantId,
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
      'save-configurator-exercise',
      {
        mode: this.#state.mode,
        exerciseId: this.#state.detail?.id ?? null,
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
    const exercise = this.#state.detail
    if (exercise?.status !== 'new' || this.#isSaving || this.#isDeleting) {
      return
    }
    if ((this.#state.variants ?? []).length > 0 && !this.#deleteWarningOpen) {
      this.#deleteWarningOpen = true
      this.#render()
      return
    }
    this.#isDeleting = true
    this.#submitError = null
    this.#render()
    dispatchUiAction(
      this,
      'delete-configurator-exercise',
      { exerciseId: exercise.id },
      (result) => {
        this.#isDeleting = false
        this.#submitError = result.ok ? null : (result.errorMessage ?? null)
        this.#render()
      },
    )
  }

  #renderNameField(error: string | null): string {
    const showError = Boolean(error) && this.#touched
    return `<label class="configurator-field" for="configurator-exercise-name"><span class="configurator-field-label">Name</span><input id="configurator-exercise-name" class="configurator-control" data-field="name" value="${escapeHtml(this.#nameDraft)}" required aria-required="true" aria-invalid="${error ? 'true' : 'false'}"${showError ? ' aria-describedby="configurator-exercise-name-error"' : ''} ${this.#isSaving || this.#isDeleting ? 'disabled' : ''} />${showError ? `<span id="configurator-exercise-name-error" class="configurator-field-error">${escapeHtml(error ?? '')}</span>` : ''}</label>`
  }

  #saveLabel(isCreate: boolean): string {
    if (this.#isSaving) {
      return 'Saving...'
    }
    return isCreate ? 'Create Exercise' : 'Save Name'
  }

  #renderActions(error: string | null): string {
    const isCreate = this.#state.mode === 'create'
    const disabled =
      this.#isSaving ||
      this.#isDeleting ||
      Boolean(error) ||
      !(isCreate || this.#hasChanges())
    const deleteButton =
      this.#state.detail?.status === 'new'
        ? `<button type="button" class="configurator-action-danger" data-ui-action="delete-configurator-exercise" ${this.#isDeleting ? 'disabled' : ''}>${this.#isDeleting ? 'Deleting...' : 'Delete Draft'}</button>`
        : ''
    return `<div class="configurator-editor-actions"><button type="button" class="configurator-action-primary" data-ui-action="save-configurator-exercise" ${disabled ? 'disabled' : ''}>${this.#saveLabel(isCreate)}</button>${deleteButton}</div>`
  }

  #renderEditorCard(): string {
    const detail = this.#state.detail
    const error = this.#nameError()
    const submitError = this.#submitError
      ? `<p class="start-error" role="alert">${escapeHtml(this.#submitError)}</p>`
      : ''
    return `<div class="configurator-editor-card">${this.#renderNameField(error)}${detail ? renderExerciseDetail(detail, this.#state.variants ?? []) : ''}${submitError}${this.#renderActions(error)}</div>`
  }

  #renderBody(): string {
    if (this.#state.isLoading) {
      return '<p class="start-status" role="status">Loading exercise detail...</p>'
    }
    if (this.#state.errorMessage) {
      return `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage)}</p>`
    }
    if (this.#state.mode === 'create' || this.#state.detail) {
      return this.#renderEditorCard()
    }
    return '<p class="start-error" role="alert">Unable to find that Exercise right now.</p>'
  }

  #render(): void {
    const isCreate = this.#state.mode === 'create'
    const warning =
      this.#renameWarningOpen || this.#deleteWarningOpen
        ? '<pb-confirm-dialog></pb-confirm-dialog>'
        : ''
    this.innerHTML = `<div class="app-screen-shell"><button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-exercise-detail" aria-label="Back"><span aria-hidden="true">←</span></button><section class="screen-panel configurator-gym-editor-screen" aria-label="Exercise editor"><pb-configurator-header title="${isCreate ? 'New Exercise' : 'Exercise'}" banner></pb-configurator-header>${this.#renderBody()}</section>${warning}</div>`
    const dialog = this.querySelector<ConfirmDialogElement>('pb-confirm-dialog')
    if (dialog) {
      dialog.state = this.#renameWarningOpen
        ? renameWarningDialogState
        : deleteWarningDialogState((this.#state.variants ?? []).length)
    }
  }
}

export const registerPbConfiguratorExerciseEditorScreen = (): void => {
  if (
    typeof customElements !== 'undefined' &&
    !customElements.get(pbConfiguratorExerciseEditorScreenTag)
  ) {
    customElements.define(
      pbConfiguratorExerciseEditorScreenTag,
      PbConfiguratorExerciseEditorScreenElement,
    )
  }
}

registerPbConfiguratorExerciseEditorScreen()
