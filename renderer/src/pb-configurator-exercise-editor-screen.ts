import type {
  ExerciseCreateRequest,
  ExerciseSummary,
  ExerciseUpdateRequest,
  ConfiguratorExerciseVariant,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { formatConfiguratorLifecycleStatus } from './pb-configurator-status'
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

type SaveResult = { ok: boolean; errorMessage?: string }
type SaveDetail = {
  action: 'save-configurator-exercise'
  payload: {
    mode: 'create' | 'edit'
    exerciseId: string | null
    request: ExerciseCreateRequest | ExerciseUpdateRequest
  }
  respond: (result: SaveResult) => void
}
type DeleteDetail = {
  action: 'delete-configurator-exercise'
  payload: { exerciseId: string }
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

  set state(value: ConfiguratorExerciseEditorScreenState) {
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

  get state(): ConfiguratorExerciseEditorScreenState {
    return this.#state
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
    this.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'configurator-draft-state-changed',
          payload: {
            source: 'configurator-exercise-detail',
            isDirty: this.#hasChanges(),
          },
        },
      }),
    )
  }

  #emit(action: string): void {
    this.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: { action },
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
    if (!action) {
      return
    }

    if (action === 'navigate-back-from-configurator-exercise-detail') {
      this.#emit(action)
      return
    }
    if (action === 'start-configurator-exercise-variant-create') {
      if (this.#state.detail) {
        this.dispatchEvent(
          new CustomEvent('pb-ui-action', {
            bubbles: true,
            composed: true,
            detail: { action, payload: { exerciseId: this.#state.detail.id } },
          }),
        )
      }
      return
    }
    if (action === 'open-configurator-exercise-variant-detail') {
      const variantId =
        target.closest<HTMLElement>('[data-variant-id]')?.dataset.variantId
      if (this.#state.detail && variantId) {
        this.dispatchEvent(
          new CustomEvent('pb-ui-action', {
            bubbles: true,
            composed: true,
            detail: {
              action,
              payload: { exerciseId: this.#state.detail.id, variantId },
            },
          }),
        )
      }
      return
    }
    if (action === 'dismiss-historical-rename-warning') {
      this.#renameWarningOpen = false
      this.#render()
      return
    }
    if (action === 'dismiss-delete-exercise-warning') {
      this.#deleteWarningOpen = false
      this.#render()
      return
    }
    if (action === 'save-configurator-exercise') {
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
            action,
            payload: {
              mode: this.#state.mode,
              exerciseId: this.#state.detail?.id ?? null,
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
    if (action === 'delete-configurator-exercise') {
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
      this.dispatchEvent(
        new CustomEvent<DeleteDetail>('pb-ui-action', {
          bubbles: true,
          composed: true,
          detail: {
            action,
            payload: { exerciseId: exercise.id },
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
    const isCreate = this.#state.mode === 'create'
    const error = this.#nameError()
    const disabled =
      this.#isSaving ||
      this.#isDeleting ||
      Boolean(error) ||
      !(isCreate || this.#hasChanges())
    const body = this.#state.isLoading
      ? '<p class="start-status" role="status">Loading exercise detail...</p>'
      : this.#state.errorMessage
        ? `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage)}</p>`
        : isCreate || detail
          ? (() => {
              const variants = this.#state.variants ?? []
              return `<div class="configurator-editor-card"><label class="configurator-field" for="configurator-exercise-name"><span class="configurator-field-label">Name</span><input id="configurator-exercise-name" class="configurator-control" data-field="name" value="${escapeHtml(this.#nameDraft)}" required aria-required="true" aria-invalid="${error ? 'true' : 'false'}"${error && this.#touched ? ' aria-describedby="configurator-exercise-name-error"' : ''} ${this.#isSaving || this.#isDeleting ? 'disabled' : ''} />${error && this.#touched ? `<span id="configurator-exercise-name-error" class="configurator-field-error">${escapeHtml(error)}</span>` : ''}</label>${detail ? `<dl class="configurator-metadata"><div><dt>Status</dt><dd>${formatConfiguratorLifecycleStatus(detail.status)}</dd></div><div><dt>Variants</dt><dd>${detail.variant_count === 1 ? '1 variant' : `${detail.variant_count} variants`}</dd></div></dl><section class="configurator-exercise-variants" aria-label="Variants"><div class="configurator-editor-actions"><button type="button" class="configurator-action-nested-add" data-ui-action="start-configurator-exercise-variant-create">+ New Variant</button></div>${variants.length > 0 ? `<div class="configurator-exercise-list">${variants.map((variant) => `<button type="button" class="configurator-exercise-card configurator-exercise-card--${variant.status}" data-ui-action="open-configurator-exercise-variant-detail" data-variant-id="${escapeHtml(variant.id)}"><span class="configurator-exercise-card-topline"><span class="configurator-exercise-name">${escapeHtml(variant.name)}</span><pb-configurator-status value="${variant.status}"></pb-configurator-status></span><span class="configurator-exercise-card-metadata">${variant.requires_station ? 'Station required' : 'Stationless'} · ${variant.repetition_kind === 'REPS' ? 'Reps' : 'Seconds'}</span></button>`).join('')}</div>` : '<p class="start-copy">No Variants yet.</p>'}</section>` : ''}${this.#submitError ? `<p class="start-error" role="alert">${escapeHtml(this.#submitError)}</p>` : ''}<div class="configurator-editor-actions"><button type="button" class="configurator-action-primary" data-ui-action="save-configurator-exercise" ${disabled ? 'disabled' : ''}>${this.#isSaving ? 'Saving...' : isCreate ? 'Create Exercise' : 'Save Name'}</button>${detail?.status === 'new' ? `<button type="button" class="configurator-action-danger" data-ui-action="delete-configurator-exercise" ${this.#isDeleting ? 'disabled' : ''}>${this.#isDeleting ? 'Deleting...' : 'Delete Draft'}</button>` : ''}</div></div>`
            })()
          : '<p class="start-error" role="alert">Unable to find that Exercise right now.</p>'
    const warning =
      this.#renameWarningOpen || this.#deleteWarningOpen
        ? '<pb-confirm-dialog></pb-confirm-dialog>'
        : ''
    this.innerHTML = `<div class="app-screen-shell"><button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-exercise-detail" aria-label="Back"><span aria-hidden="true">←</span></button><section class="screen-panel configurator-gym-editor-screen" aria-label="Exercise editor"><pb-configurator-header title="${isCreate ? 'New Exercise' : 'Exercise'}" banner></pb-configurator-header>${body}</section>${warning}</div>`
    const dialog = this.querySelector<HTMLElement>('pb-confirm-dialog') as
      | (HTMLElement & {
          state: import('./pb-confirm-dialog').ConfirmDialogState
        })
      | null
    const variants = this.#state.variants ?? []
    if (dialog) {
      dialog.state = this.#renameWarningOpen
        ? {
            accessibleName: 'Historical rename warning',
            message:
              'Renaming an active or inactive Exercise can affect how historical workouts are understood. Save this name change?',
            dismissAction: 'dismiss-historical-rename-warning',
            dismissLabel: 'Keep Editing',
            confirmAction: 'save-configurator-exercise',
            confirmLabel: 'Save Name',
          }
        : {
            accessibleName: 'Delete draft exercise?',
            title: 'Delete draft exercise?',
            message: `This will also delete ${variants.length} ${variants.length === 1 ? 'variant' : 'variants'}.`,
            dismissAction: 'dismiss-delete-exercise-warning',
            dismissLabel: 'Cancel',
            confirmAction: 'delete-configurator-exercise',
            confirmLabel: 'Delete',
            intent: 'destructive',
          }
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
