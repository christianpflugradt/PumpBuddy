import './pb-side-menu'
import './pb-create-button'
import './pb-configurator-header'
import { ModalFocus } from './modal-focus'
import { TextInputBinding } from './text-input-binding'
import type {
  ConfiguratorExerciseVariant,
  ExerciseSummary,
  TrainingPlanDefinitionRequest,
  TrainingPlanSummary,
} from './workout-contract'
import { escapeHtml } from './escape-html'

export const pbConfiguratorTrainingPlansScreenTag =
  'pb-configurator-training-plans-screen'

export type ConfiguratorTrainingPlansScreenState = {
  trainingPlans: TrainingPlanSummary[]
  exercises: Array<
    ExerciseSummary & { variants: ConfiguratorExerciseVariant[] }
  >
  mode: 'list' | 'create'
  isLoading: boolean
  errorMessage: string | null
}

type SaveResult = { ok: boolean; errorMessage?: string }

type SelectableExercise =
  ConfiguratorTrainingPlansScreenState['exercises'][number]

type PickerSheet = {
  kind: 'exercise' | 'variant'
  title: string
  query: string
  searchLabel: string
  listLabel: string
  emptyMessage: string
  options: string
}

const nameMatches = (name: string, query: string): boolean =>
  !query ||
  name
    .trim()
    .toLocaleLowerCase('en-US')
    .includes(query.trim().toLocaleLowerCase('en-US'))

const renderPickerSheet = ({
  kind,
  title,
  query,
  searchLabel,
  listLabel,
  emptyMessage,
  options,
}: PickerSheet): string => {
  const titleCase = kind === 'exercise' ? 'Exercise' : 'Variant'
  return `<div class="secs-picker-layer" role="presentation"><button type="button" class="secs-picker-backdrop" data-ui-action="dismiss-create-plan-${kind}-picker" aria-label="Close ${titleCase} picker"></button><section class="secs-picker-sheet configurator-load-profile-picker" role="dialog" aria-modal="true" aria-labelledby="create-plan-${kind}-picker-title"><header class="configurator-load-profile-picker-header"><h2 id="create-plan-${kind}-picker-title" class="secs-picker-title">${title}</h2><input class="configurator-control" type="search" data-role="${kind}-search" data-field="${kind}-search" value="${escapeHtml(query)}" placeholder="${searchLabel}" aria-label="${searchLabel}" autocomplete="off" /></header><div class="configurator-load-profile-picker-options" role="listbox" aria-label="${listLabel}">${options || `<p class="start-copy">${emptyMessage}</p>`}</div></section></div>`
}

const renderPickerOption = (
  kind: 'exercise' | 'variant',
  item: { id: string; name: string },
): string =>
  `<button type="button" class="configurator-load-profile-picker-option" data-ui-action="select-create-plan-${kind}" data-${kind}-id="${escapeHtml(item.id)}" role="option"><span>${escapeHtml(item.name)}</span></button>`

const renderTrainingPlanRow = (plan: TrainingPlanSummary): string =>
  `<button type="button" class="configurator-entity-row" data-ui-action="open-configurator-training-plan-detail" data-training-plan-id="${escapeHtml(plan.id)}" aria-label="Open ${escapeHtml(plan.name)} training plan"><span class="configurator-entity-row-name">${escapeHtml(plan.name)}</span><span class="configurator-entity-row-metadata configurator-training-plan-card-exercise-count">${plan.exercise_count === 1 ? '1 exercise' : `${plan.exercise_count} exercises`}</span></button>`

const renderSelectedVariant = (variant: ConfiguratorExerciseVariant): string =>
  `<li class="configurator-training-plan-variant"><strong>${escapeHtml(variant.name)}</strong><button type="button" class="configurator-training-plan-remove" data-ui-action="remove-create-plan-variant" data-variant-id="${escapeHtml(variant.id)}" aria-label="Remove ${escapeHtml(variant.name)}"><span aria-hidden="true">×</span></button></li>`

const missingDefinitionError = (name: string, exerciseId: string): string => {
  if (!name) {
    return 'Plan name is required.'
  }
  return exerciseId
    ? 'Choose at least one allowed variant.'
    : 'Choose an initial exercise.'
}

const errorReference = (
  invalid: boolean,
  submitError: string | null,
): string =>
  invalid && submitError
    ? ' aria-describedby="configurator-training-plan-create-error"'
    : ''

class PbConfiguratorTrainingPlansScreenElement extends HTMLElement {
  #state: ConfiguratorTrainingPlansScreenState = {
    trainingPlans: [],
    exercises: [],
    mode: 'list',
    isLoading: false,
    errorMessage: null,
  }
  #name = ''
  #exerciseId = ''
  readonly #variantIds = new Set<string>()
  #exercisePickerOpen = false
  #exerciseQuery = ''
  #variantPickerOpen = false
  #variantQuery = ''
  #submitError: string | null = null
  #isSaving = false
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
  get state(): ConfiguratorTrainingPlansScreenState {
    return this.#state
  }
  set state(value: ConfiguratorTrainingPlansScreenState) {
    this.#state = value
    this.#render()
  }

  #emit(
    action: string,
    payload?: Record<string, unknown>,
    respond?: (result: SaveResult) => void,
  ): void {
    this.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action,
          ...(payload ? { payload } : {}),
          ...(respond ? { respond } : {}),
        },
      }),
    )
  }
  #emitDraftState(): void {
    // Picker search is transient UI state; only the create definition can make this draft dirty.
    this.#emit('configurator-draft-state-changed', {
      source: 'configurator-training-plan-create',
      isDirty:
        this.#name !== '' ||
        this.#exerciseId !== '' ||
        this.#variantIds.size > 0,
    })
  }
  #selectedExercise(): SelectableExercise | null {
    return (
      this.#state.exercises.find(
        (exercise) => exercise.id === this.#exerciseId,
      ) ?? null
    )
  }
  #onTextInput(field: string, value: string): void {
    if (field === 'plan-name') {
      this.#name = value
      this.#emitDraftState()
    } else if (field === 'exercise-search') {
      this.#exerciseQuery = value
    } else if (field === 'variant-search') {
      this.#variantQuery = value
    } else {
      return
    }
    this.#submitError = null
    this.#render()
  }
  readonly #onKeyDown = (event: KeyboardEvent): void => {
    this.#modalFocus.handleKeyDown(
      event,
      this.querySelector<HTMLElement>('[role=dialog]'),
      () => {
        if (this.#variantPickerOpen) {
          this.#dismissVariantPicker()
        } else if (this.#exercisePickerOpen) {
          this.#dismissExercisePicker()
        }
      },
    )
  }
  #openExercisePicker(invoker: HTMLElement): void {
    this.#exercisePickerOpen = true
    this.#exerciseQuery = ''
    this.#render()
    this.#modalFocus.open(invoker, '[data-role="exercise-search"]')
  }
  #dismissExercisePicker(): void {
    this.#exercisePickerOpen = false
    this.#exerciseQuery = ''
    this.#render()
    this.#modalFocus.close()
  }
  #openVariantPicker(invoker: HTMLElement): void {
    this.#variantPickerOpen = true
    this.#variantQuery = ''
    this.#render()
    this.#modalFocus.open(invoker, '[data-role="variant-search"]')
  }
  #dismissVariantPicker(): void {
    this.#variantPickerOpen = false
    this.#variantQuery = ''
    this.#render()
    this.#modalFocus.close()
  }
  readonly #onClick = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const button = target.closest<HTMLElement>('[data-ui-action]')
    if (!(button && this.contains(button))) {
      return
    }
    const action = button.dataset.uiAction
    switch (action) {
      case 'start-configurator-training-plan-create':
        this.#startCreate()
        return
      case 'navigate-back-from-configurator-training-plan-create':
        this.#emit(action)
        return
      case 'open-configurator-training-plan-detail':
        this.#openDetail(button)
        return
      case 'open-create-plan-exercise-picker':
        this.#openExercisePicker(button)
        return
      case 'dismiss-create-plan-exercise-picker':
        this.#dismissExercisePicker()
        return
      case 'select-create-plan-exercise':
        this.#selectExercise(button.dataset.exerciseId ?? '')
        return
      case 'open-create-plan-variant-picker':
        if (this.#selectedExercise()) {
          this.#openVariantPicker(button)
        }
        return
      case 'dismiss-create-plan-variant-picker':
        this.#dismissVariantPicker()
        return
      case 'select-create-plan-variant':
        this.#selectVariant(button.dataset.variantId ?? '')
        return
      case 'remove-create-plan-variant':
        this.#removeVariant(button.dataset.variantId ?? '')
        return
      case 'save-configurator-training-plan':
        this.#save()
        return
    }
  }
  #startCreate(): void {
    this.#state = { ...this.#state, mode: 'create' }
    this.#name = ''
    this.#exerciseId = ''
    this.#variantIds.clear()
    this.#exercisePickerOpen = false
    this.#exerciseQuery = ''
    this.#variantPickerOpen = false
    this.#variantQuery = ''
    this.#submitError = null
    this.#emitDraftState()
    this.#render()
  }
  #openDetail(button: HTMLElement): void {
    const trainingPlanId = button.dataset.trainingPlanId?.trim()
    if (trainingPlanId) {
      this.#emit('open-configurator-training-plan-detail', { trainingPlanId })
    }
  }
  #selectExercise(exerciseId: string): void {
    if (!this.#state.exercises.some((exercise) => exercise.id === exerciseId)) {
      return
    }
    this.#exerciseId = exerciseId
    this.#variantIds.clear()
    this.#exercisePickerOpen = false
    this.#exerciseQuery = ''
    this.#submitError = null
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close('[data-field="plan-name"]')
  }
  #selectVariant(variantId: string): void {
    const exercise = this.#selectedExercise()
    if (
      !exercise?.variants.some((variant) => variant.id === variantId) ||
      this.#variantIds.has(variantId)
    ) {
      return
    }
    this.#variantIds.add(variantId)
    this.#variantPickerOpen = false
    this.#variantQuery = ''
    this.#submitError = null
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close('[data-field="plan-name"]')
  }
  #removeVariant(variantId: string): void {
    if (this.#variantIds.delete(variantId)) {
      this.#submitError = null
      this.#emitDraftState()
      this.#render()
    }
  }
  #save(): void {
    if (this.#isSaving) {
      return
    }
    const name = this.#name.trim()
    if (!(name && this.#exerciseId) || this.#variantIds.size === 0) {
      this.#submitError = missingDefinitionError(name, this.#exerciseId)
      this.#render()
      return
    }
    const request: TrainingPlanDefinitionRequest = {
      name,
      exercises: [
        {
          exercise_id: this.#exerciseId,
          allowed_variant_ids: [...this.#variantIds],
        },
      ],
    }
    this.#isSaving = true
    this.#submitError = null
    this.#render()
    this.#emit('save-configurator-training-plan', { request }, (result) => {
      this.#isSaving = false
      if (!result.ok) {
        this.#submitError =
          result.errorMessage ?? 'Unable to create training plan right now.'
        this.#render()
      }
    })
  }
  #renderList(): string {
    if (this.#state.isLoading) {
      return '<p class="start-status" role="status">Loading training plans...</p>'
    }
    if (this.#state.errorMessage) {
      return `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage)}</p>`
    }
    if (this.#state.trainingPlans.length === 0) {
      return '<p class="start-copy">No training plans available yet. Create one with an Exercise and allowed Variant.</p>'
    }
    return `<div class="configurator-entity-list" aria-label="Training plans">${this.#state.trainingPlans.map(renderTrainingPlanRow).join('')}</div>`
  }
  #renderExercisePicker(): string {
    if (!this.#exercisePickerOpen) {
      return ''
    }
    return renderPickerSheet({
      kind: 'exercise',
      title: 'Choose Exercise',
      query: this.#exerciseQuery,
      searchLabel: 'Search Exercises',
      listLabel: 'Available Exercises',
      emptyMessage: 'No Exercises available.',
      options: this.#state.exercises
        .filter((item) => nameMatches(item.name, this.#exerciseQuery))
        .map((item) => renderPickerOption('exercise', item))
        .join(''),
    })
  }
  #renderVariantPicker(exercise: SelectableExercise | null): string {
    if (!this.#variantPickerOpen) {
      return ''
    }
    return renderPickerSheet({
      kind: 'variant',
      title: 'Choose Variant',
      query: this.#variantQuery,
      searchLabel: 'Search Variants',
      listLabel: 'Available Variants',
      emptyMessage: 'No Variants available to add.',
      options: (exercise?.variants ?? [])
        .filter(
          (variant) =>
            !this.#variantIds.has(variant.id) &&
            nameMatches(variant.name, this.#variantQuery),
        )
        .map((variant) => renderPickerOption('variant', variant))
        .join(''),
    })
  }
  #renderNameField(): string {
    const nameInvalid = this.#submitError === 'Plan name is required.'
    return `<label class="configurator-field" for="configurator-training-plan-create-name"><span class="configurator-field-label">Plan name</span><input id="configurator-training-plan-create-name" class="configurator-control" data-role="plan-name" data-field="plan-name" value="${escapeHtml(this.#name)}" autocomplete="off" required aria-required="true" aria-invalid="${nameInvalid}"${errorReference(nameInvalid, this.#submitError)} /></label>`
  }
  #renderExerciseSection(exercise: SelectableExercise | null): string {
    const exerciseInvalid = this.#submitError === 'Choose an initial exercise.'
    return `<section class="configurator-training-plan-exercise-card" aria-label="Initial exercise"><p id="configurator-training-plan-create-exercise-label" class="configurator-training-plan-variants-heading">Initial Exercise</p>${exercise ? `<p class="start-copy">${escapeHtml(exercise.name)}</p>` : '<p class="start-copy">Choose the first Exercise for this Training Plan.</p>'}<button id="configurator-training-plan-create-exercise" type="button" class="configurator-action-nested-add" data-ui-action="open-create-plan-exercise-picker" aria-labelledby="configurator-training-plan-create-exercise-label" aria-required="true" aria-invalid="${exerciseInvalid}"${errorReference(exerciseInvalid, this.#submitError)} aria-haspopup="dialog" aria-expanded="${this.#exercisePickerOpen}">${exercise ? 'Change Exercise' : 'Choose Exercise'}</button></section>`
  }
  #renderVariantsSection(exercise: SelectableExercise): string {
    const selectedVariants = exercise.variants.filter((variant) =>
      this.#variantIds.has(variant.id),
    )
    const variantsInvalid =
      this.#submitError === 'Choose at least one allowed variant.'
    const selectedList =
      selectedVariants.length > 0
        ? `<ul class="configurator-training-plan-variant-list">${selectedVariants.map(renderSelectedVariant).join('')}</ul>`
        : '<p class="start-copy">Choose at least one allowed Variant.</p>'
    const addButton =
      exercise.variants.length > selectedVariants.length
        ? `<button id="configurator-training-plan-create-variants" type="button" class="configurator-action-nested-add" data-ui-action="open-create-plan-variant-picker" aria-labelledby="configurator-training-plan-create-variants-label" aria-required="true" aria-invalid="${variantsInvalid}"${errorReference(variantsInvalid, this.#submitError)} aria-haspopup="dialog" aria-expanded="${this.#variantPickerOpen}">+ Add Variant</button>`
        : ''
    const noVariants =
      exercise.variants.length === 0
        ? '<p class="start-copy">This Exercise has no available Variants yet.</p>'
        : ''
    return `<section class="configurator-training-plan-exercise-card" aria-label="Allowed variants"><p id="configurator-training-plan-create-variants-label" class="configurator-training-plan-variants-heading">Allowed Variants</p>${selectedList}${addButton}${noVariants}</section>`
  }
  #renderCreate(): string {
    const exercise = this.#selectedExercise()
    const submitError = this.#submitError
      ? `<p id="configurator-training-plan-create-error" class="start-error" role="alert">${escapeHtml(this.#submitError)}</p>`
      : ''
    return `<button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-training-plan-create" aria-label="Back to Training Plans"><span aria-hidden="true">←</span></button><form class="configurator-training-plan-editor-card" aria-label="New training plan" onsubmit="return false">${this.#renderNameField()}${this.#renderExerciseSection(exercise)}${exercise ? this.#renderVariantsSection(exercise) : ''}${submitError}<button type="button" class="configurator-action-primary" data-ui-action="save-configurator-training-plan"${this.#isSaving ? ' disabled' : ''}>${this.#isSaving ? 'Creating...' : 'Create Training Plan'}</button></form>${this.#renderExercisePicker()}${this.#renderVariantPicker(exercise)}`
  }
  #render(): void {
    const isList = this.#state.mode === 'list'
    this.innerHTML = `<div class="app-screen-shell"><pb-side-menu mode="configurator" active-screen="configurator-training-plans" menu-id="configurator-training-plans-side-menu"></pb-side-menu><section class="screen-panel configurator-training-plans-screen" aria-label="Configurator training plans screen"><pb-configurator-header title="${isList ? 'Training Plans' : 'New Training Plan'}" context="${isList ? 'Manage the current definitions for your workouts.' : 'Choose an initial Exercise and one or more allowed Variants.'}" banner></pb-configurator-header>${isList ? `<pb-create-button action="start-configurator-training-plan-create" label="New Training Plan"></pb-create-button>${this.#renderList()}` : this.#renderCreate()}</section></div>`
  }
}
export const registerPbConfiguratorTrainingPlansScreen = (): void => {
  if (!customElements.get(pbConfiguratorTrainingPlansScreenTag)) {
    customElements.define(
      pbConfiguratorTrainingPlansScreenTag,
      PbConfiguratorTrainingPlansScreenElement,
    )
  }
}
registerPbConfiguratorTrainingPlansScreen()
