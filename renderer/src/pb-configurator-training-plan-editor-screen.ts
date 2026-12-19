import type {
  TrainingPlanDefinitionRequest,
  TrainingPlanDetailResponse,
  TrainingPlanGuidance,
  TrainingPlanGuidanceValues,
} from './workout-contract'
import { TextInputBinding } from './text-input-binding'
import { ModalFocus } from './modal-focus'
import { escapeHtml } from './escape-html'
import {
  emptyGuidance,
  type GuidanceDraft,
  type GuidanceField,
  type GuidanceOverlay,
  guidanceDraftDiffers,
  guidanceOverlayFor,
  guidanceSummary,
  parseGuidanceOverlay,
  renderGuidanceOverlay,
  variantOverridesOf,
} from './pb-configurator-training-plan-guidance'
import {
  type DraftExercise,
  type ExerciseOption,
  renderPlanExerciseCard,
  renderPlanExercisePicker,
  renderPlanVariantPicker,
  renderReorderRow,
} from './pb-configurator-training-plan-editor-markup'
import './pb-configurator-header'
import './pb-confirm-dialog'

export const pbConfiguratorTrainingPlanEditorScreenTag =
  'pb-configurator-training-plan-editor-screen'
export type ConfiguratorTrainingPlanEditorScreenState = {
  trainingPlanId: string
  detail: TrainingPlanDetailResponse | null
  exercises: ExerciseOption[]
  defaultSetDropPercent: number | null
  isLoading: boolean
  errorMessage: string | null
}
type SaveResult = {
  ok: boolean
  errorMessage?: string
  createsNewVersion?: boolean
}
type ConfirmDialogElement = HTMLElement & {
  state: import('./pb-confirm-dialog').ConfirmDialogState
}
const planNameRequired = 'Plan name is required.'
const norm = (v: string) => v.trim().toLocaleLowerCase('en-US')
const saveConfirmationMessage = (
  renamed: boolean,
  createsNewVersion: boolean,
  replacedOverrides: number,
): string =>
  [
    renamed
      ? 'Renaming a Training Plan can affect how historical workouts are understood.'
      : '',
    createsNewVersion
      ? 'Structural changes will create a new Training Plan Version. Previous versions remain unchanged.'
      : '',
    replacedOverrides > 0
      ? `This will replace ${replacedOverrides} existing variant exception${replacedOverrides === 1 ? '' : 's'}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ')

class PbConfiguratorTrainingPlanEditorScreenElement extends HTMLElement {
  #state: ConfiguratorTrainingPlanEditorScreenState = {
    trainingPlanId: '',
    detail: null,
    exercises: [],
    defaultSetDropPercent: null,
    isLoading: false,
    errorMessage: null,
  }
  #loaded = ''
  #loadedDetail: ConfiguratorTrainingPlanEditorScreenState['detail'] = null
  #name = ''
  #draft: DraftExercise[] = []
  #guidance: Record<string, GuidanceDraft> = {}
  #guidanceDirty = false
  #guidanceOverlay: GuidanceOverlay | null = null
  #reordering = false
  #dragging: { exerciseId: string; pointerId: number } | null = null
  #insertionExerciseId: string | null = null
  #insertionAfterExerciseId: string | null = null
  #exercisePickerOpen = false
  #exerciseQuery = ''
  #variantPickerExerciseId: string | null = null
  #variantPickerQuery = ''
  #error: string | null = null
  #saving = false
  #assessingSave = false
  #saveConfirmation: string | null = null
  #pendingSave: TrainingPlanDefinitionRequest | null = null
  readonly #modalFocus = new ModalFocus(this)
  readonly #textInput = new TextInputBinding(this, ({ field, value }) =>
    this.#onTextInput(field, value),
  )
  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
    this.addEventListener('keydown', this.#onKeyDown)
    this.addEventListener('pointerdown', this.#onPointerDown)
    document.addEventListener('pointermove', this.#onPointerMove)
    document.addEventListener('pointerup', this.#onPointerUp)
    document.addEventListener('pointercancel', this.#onPointerUp)
    this.#textInput.connect()
    this.#emitDraftState()
  }
  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.removeEventListener('keydown', this.#onKeyDown)
    this.removeEventListener('pointerdown', this.#onPointerDown)
    document.removeEventListener('pointermove', this.#onPointerMove)
    document.removeEventListener('pointerup', this.#onPointerUp)
    document.removeEventListener('pointercancel', this.#onPointerUp)
    this.#textInput.disconnect()
  }
  get state(): ConfiguratorTrainingPlanEditorScreenState {
    return this.#state
  }
  set state(value: ConfiguratorTrainingPlanEditorScreenState) {
    this.#state = value
    const detail = value.detail
    const key = detail
      ? `${value.trainingPlanId}:${detail.selected_version_number}`
      : ''
    if (detail && (key !== this.#loaded || detail !== this.#loadedDetail)) {
      this.#loaded = key
      this.#loadedDetail = detail
      this.#name = detail.name
      this.#draft = detail.exercises
        .map((item) => ({
          exerciseId: this.#exerciseFor(item.variants[0]?.variant_id ?? ''),
          variantIds: item.variants.map((variant) => variant.variant_id),
          position: item.exercise_position,
          original: true,
        }))
        .filter((item) => item.exerciseId)
      this.#guidance = Object.fromEntries(
        detail.exercises
          .map((item) => [
            this.#exerciseFor(item.variants[0]?.variant_id ?? ''),
            {
              defaults: { ...item.default_guidance },
              overrides: variantOverridesOf(item),
              setDropPercent: item.set_drop_percent ?? null,
            },
          ])
          .filter(([exerciseId]) => exerciseId),
      )
      this.#guidanceDirty = false
      this.#guidanceOverlay = null
      this.#reordering = false
      this.#dragging = null
      this.#insertionExerciseId = null
      this.#insertionAfterExerciseId = null
      this.#exercisePickerOpen = false
      this.#exerciseQuery = ''
      this.#variantPickerExerciseId = null
      this.#variantPickerQuery = ''
      this.#error = null
      this.#saving = false
      this.#saveConfirmation = null
      this.#pendingSave = null
      this.#emitDraftState()
    }
    this.#render()
  }
  #exerciseFor(variantId: string): string {
    return (
      this.#state.exercises.find((exercise) =>
        exercise.variants.some((variant) => variant.id === variantId),
      )?.id ?? ''
    )
  }
  #exercise(id: string) {
    return this.#state.exercises.find((item) => item.id === id) ?? null
  }
  #guidanceFor(exerciseId: string): GuidanceDraft {
    return (
      this.#guidance[exerciseId] ?? {
        defaults: emptyGuidance(),
        overrides: {},
        setDropPercent: null,
      }
    )
  }
  #effectiveGuidance(
    exerciseId: string,
    variantId: string,
  ): TrainingPlanGuidanceValues {
    const guidance = this.#guidanceFor(exerciseId)
    return guidance.overrides[variantId] ?? guidance.defaults
  }
  #existingOverrideCount(): number {
    return (
      this.#state.detail?.exercises.reduce(
        (count, exercise) =>
          count +
          exercise.variants.filter(
            (variant) => variant.guidance_override !== null,
          ).length,
        0,
      ) ?? 0
    )
  }
  #guidanceRequest(): TrainingPlanGuidance {
    return {
      exercises: this.#draft.map((draft) => {
        const guidance = this.#guidanceFor(draft.exerciseId)
        return {
          exercise_id: draft.exerciseId,
          defaults: { ...guidance.defaults },
          set_drop_percent: guidance.setDropPercent,
          variant_overrides: draft.variantIds.flatMap((variantId) =>
            guidance.overrides[variantId]
              ? [
                  {
                    variant_id: variantId,
                    guidance: { ...guidance.overrides[variantId] },
                  },
                ]
              : [],
          ),
        }
      }),
    }
  }
  #hasGuidanceChanges(): boolean {
    const detail = this.#state.detail
    if (!(detail && this.#guidanceDirty)) {
      return false
    }
    return detail.exercises.some((exercise) => {
      const exerciseId = this.#exerciseFor(
        exercise.variants[0]?.variant_id ?? '',
      )
      return (
        Boolean(exerciseId) &&
        guidanceDraftDiffers(this.#guidanceFor(exerciseId), exercise)
      )
    })
  }
  #hasDraftChanges(): boolean {
    const detail = this.#state.detail
    if (!detail || this.#name !== detail.name) {
      return Boolean(detail)
    }
    const original = detail.exercises.map((exercise) => ({
      exerciseId: this.#exerciseFor(exercise.variants[0]?.variant_id ?? ''),
      variantIds: exercise.variants
        .map((variant) => variant.variant_id)
        .sort((left, right) => left.localeCompare(right)),
    }))
    if (
      this.#draft.length !== original.length ||
      this.#draft.some((draft, index) => {
        const previous = original[index]
        return (
          !previous ||
          draft.exerciseId !== previous.exerciseId ||
          draft.variantIds.length !== previous.variantIds.length ||
          draft.variantIds.some((id) => !previous.variantIds.includes(id))
        )
      })
    ) {
      return true
    }
    return this.#hasGuidanceChanges()
  }
  #emitDraftState(): void {
    this.#emit('configurator-draft-state-changed', {
      source: 'configurator-training-plan-detail',
      isDirty: this.#hasDraftChanges(),
    })
  }
  #openGuidanceOverlay(
    exerciseId: string,
    variantId: string | null,
    invoker: HTMLElement,
  ): void {
    const guidance = this.#guidanceFor(exerciseId)
    const values = variantId
      ? this.#effectiveGuidance(exerciseId, variantId)
      : guidance.defaults
    this.#guidanceOverlay = guidanceOverlayFor(
      exerciseId,
      variantId,
      values,
      guidance.setDropPercent,
    )
    this.#render()
    this.#modalFocus.open(invoker, '[data-field="guidance-targetSets"]')
  }
  #dismissGuidanceOverlay(): void {
    this.#guidanceOverlay = null
    this.#render()
    this.#modalFocus.close()
  }
  #saveGuidanceOverlay(): void {
    const overlay = this.#guidanceOverlay
    if (!overlay) {
      return
    }
    const parsed = parseGuidanceOverlay(overlay)
    if ('error' in parsed) {
      overlay.error = parsed.error
      this.#render()
      return
    }
    const { values, setDropPercent } = parsed
    const current = this.#guidanceFor(overlay.exerciseId)
    const overrides = { ...current.overrides }
    if (overlay.variantId) {
      overrides[overlay.variantId] = values
    }
    this.#guidance = {
      ...this.#guidance,
      [overlay.exerciseId]: overlay.variantId
        ? { ...current, overrides }
        : { defaults: values, overrides, setDropPercent },
    }
    this.#guidanceDirty = true
    this.#guidanceOverlay = null
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close()
  }
  #clearVariantGuidance(): void {
    const overlay = this.#guidanceOverlay
    if (!overlay?.variantId) {
      return
    }
    const current = this.#guidanceFor(overlay.exerciseId)
    const overrides = { ...current.overrides }
    delete overrides[overlay.variantId]
    this.#guidance = {
      ...this.#guidance,
      [overlay.exerciseId]: { ...current, overrides },
    }
    this.#guidanceDirty = true
    this.#guidanceOverlay = null
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close()
  }
  #emit(
    action: string,
    payload?: Record<string, unknown>,
    respond?: (result: SaveResult) => void,
  ) {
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
  #assessSave(request: TrainingPlanDefinitionRequest): void {
    const guidanceChanged = this.#hasGuidanceChanges()
    this.#assessingSave = true
    this.#render()
    this.#emit(
      'assess-configurator-training-plan-save',
      { trainingPlanId: this.#state.trainingPlanId, request },
      (result) => {
        this.#assessingSave = false
        if (!result.ok) {
          this.#error =
            result.errorMessage ??
            'Unable to assess training plan changes right now.'
          this.#render()
          return
        }
        this.#confirmOrSave(request, guidanceChanged, result.createsNewVersion)
      },
    )
  }
  #confirmOrSave(
    request: TrainingPlanDefinitionRequest,
    guidanceChanged: boolean,
    createsNewVersion = false,
  ): void {
    const renamed = this.#state.detail?.name !== request.name
    const replacedOverrides = guidanceChanged
      ? this.#existingOverrideCount()
      : 0
    if (!(renamed || createsNewVersion || replacedOverrides > 0)) {
      this.#save(request)
      return
    }
    this.#pendingSave =
      replacedOverrides > 0
        ? {
            ...request,
            replace_existing_variant_override_count: replacedOverrides,
          }
        : request
    this.#saveConfirmation = saveConfirmationMessage(
      renamed,
      createsNewVersion,
      replacedOverrides,
    )
    this.#render()
  }
  #save(request: TrainingPlanDefinitionRequest): void {
    this.#saving = true
    this.#render()
    this.#emit(
      'save-configurator-training-plan',
      { trainingPlanId: this.#state.trainingPlanId, request },
      (result) => {
        this.#saving = false
        if (result.ok) {
          this.#guidanceDirty = false
        }
        this.#error = result.ok
          ? null
          : (result.errorMessage ?? 'Unable to save training plan right now.')
        this.#render()
      },
    )
  }
  #onTextInput(field: string, value: string): void {
    if (field === 'plan-name') {
      this.#name = value
      this.#emitDraftState()
    } else if (field === 'exercise-search') {
      this.#exerciseQuery = value
    } else if (field === 'variant-picker-search') {
      this.#variantPickerQuery = value
    } else if (field.startsWith('guidance-') && this.#guidanceOverlay) {
      /* Uncommitted guidance overlay values are not an exit draft. */ const name =
        field.slice('guidance-'.length) as GuidanceField
      this.#guidanceOverlay[name] = value
      this.#guidanceOverlay.error = null
    } else {
      return
    }
    this.#error = null
    this.#render()
  }
  readonly #onKeyDown = (event: KeyboardEvent) => {
    this.#modalFocus.handleKeyDown(
      event,
      this.querySelector<HTMLElement>('[role=dialog]'),
      () => {
        if (this.#guidanceOverlay) {
          this.#dismissGuidanceOverlay()
        } else if (this.#variantPickerExerciseId) {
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
    this.#modalFocus.open(invoker, '[data-field="exercise-search"]')
  }
  #dismissExercisePicker(): void {
    this.#exercisePickerOpen = false
    this.#exerciseQuery = ''
    this.#render()
    this.#modalFocus.close()
  }
  #openVariantPicker(exerciseId: string, invoker: HTMLElement): void {
    this.#variantPickerExerciseId = exerciseId
    this.#variantPickerQuery = ''
    this.#render()
    this.#modalFocus.open(invoker, '[data-field="variant-picker-search"]')
  }
  #dismissVariantPicker(): void {
    this.#variantPickerExerciseId = null
    this.#variantPickerQuery = ''
    this.#render()
    this.#modalFocus.close()
  }
  readonly #onPointerDown = (event: PointerEvent) => {
    const target = event.target
    if (!(this.#reordering && target instanceof Element)) {
      return
    }
    const handle = target.closest<HTMLElement>('[data-reorder-handle]')
    const exerciseId = handle?.dataset.exerciseId ?? ''
    if (
      !(
        handle &&
        this.contains(handle) &&
        this.#draft.some((item) => item.exerciseId === exerciseId)
      )
    ) {
      return
    }
    event.preventDefault()
    this.#dragging = { exerciseId, pointerId: event.pointerId }
    this.#insertionExerciseId = exerciseId
    this.#insertionAfterExerciseId = null
  }
  readonly #onPointerMove = (event: PointerEvent) => {
    const dragging = this.#dragging
    if (!dragging || event.pointerId !== dragging.pointerId) {
      return
    }
    const list = this.querySelector<HTMLElement>(
      '.configurator-training-plan-reorder-list',
    )
    const rows = [
      ...this.querySelectorAll<HTMLElement>(
        '.configurator-training-plan-reorder-row',
      ),
    ]
    if (!list || rows.length === 0) {
      return
    }
    const bounds = list.getBoundingClientRect()
    if (event.clientY < bounds.top + 48) {
      list.scrollBy?.({ top: -24 })
    } else if (event.clientY > bounds.bottom - 48) {
      list.scrollBy?.({ top: 24 })
    }
    const target = rows.find(
      (row) =>
        event.clientY <
        row.getBoundingClientRect().top +
          row.getBoundingClientRect().height / 2,
    )
    const targetId = target?.dataset.exerciseId ?? ''
    const from = this.#draft.findIndex(
      (item) => item.exerciseId === dragging.exerciseId,
    )
    const to = target
      ? this.#draft.findIndex((item) => item.exerciseId === targetId)
      : this.#draft.length
    if (from < 0 || to < 0) {
      return
    }
    this.#insertionExerciseId = targetId || null
    this.#insertionAfterExerciseId = target
      ? null
      : (rows.at(-1)?.dataset.exerciseId ?? null)
    if (from !== to) {
      const next = [...this.#draft]
      const [moved] = next.splice(from, 1)
      if (!moved) {
        return
      }
      next.splice(target && from < to ? to - 1 : to, 0, moved)
      this.#draft = next.map((item, index) => ({
        ...item,
        position: index + 1,
      }))
      this.#emitDraftState()
    }
    this.#render()
  }
  readonly #onPointerUp = (event: PointerEvent) => {
    if (!this.#dragging || event.pointerId !== this.#dragging.pointerId) {
      return
    }
    this.#dragging = null
    this.#insertionExerciseId = null
    this.#insertionAfterExerciseId = null
    this.#render()
  }
  readonly #onClick = (event: Event) => {
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const button = target.closest<HTMLElement>('[data-ui-action]')
    if (!(button && this.contains(button))) {
      return
    }
    const action = button.dataset.uiAction ?? ''
    if (action === 'navigate-back-from-configurator-training-plan-detail') {
      this.#emit(action)
      return
    }
    if (
      this.#handleStructureAction(action, button) ||
      this.#handleGuidanceAction(action, button)
    ) {
      return
    }
    this.#handleSaveAction(action)
  }
  #handleStructureAction(action: string, button: HTMLElement): boolean {
    const exerciseId = button.dataset.exerciseId ?? ''
    const variantId = button.dataset.variantId ?? ''
    switch (action) {
      case 'start-plan-exercise-reorder':
        this.#reordering = true
        this.#render()
        return true
      case 'finish-plan-exercise-reorder':
        this.#finishReorder()
        return true
      case 'open-plan-exercise-picker':
        this.#openExercisePicker(button)
        return true
      case 'dismiss-plan-exercise-picker':
        this.#dismissExercisePicker()
        return true
      case 'open-plan-variant-picker':
        if (this.#exercise(exerciseId)) {
          this.#openVariantPicker(exerciseId, button)
        }
        return true
      case 'dismiss-plan-variant-picker':
        this.#dismissVariantPicker()
        return true
      case 'add-plan-exercise':
        this.#addExercise(exerciseId)
        return true
      case 'remove-plan-exercise':
        this.#draft = this.#draft.filter(
          (item) => item.exerciseId !== exerciseId,
        )
        this.#emitDraftState()
        this.#render()
        return true
      case 'add-plan-variant':
        this.#addVariant(exerciseId, variantId)
        return true
      case 'remove-plan-variant':
        this.#removeVariant(exerciseId, variantId)
        return true
      default:
        return false
    }
  }
  #handleGuidanceAction(action: string, button: HTMLElement): boolean {
    const exerciseId = button.dataset.exerciseId ?? ''
    const variantId = button.dataset.variantId ?? ''
    switch (action) {
      case 'open-exercise-guidance':
        if (this.#exercise(exerciseId)) {
          this.#openGuidanceOverlay(exerciseId, null, button)
        }
        return true
      case 'open-variant-guidance':
        if (this.#exercise(exerciseId) && variantId) {
          this.#openGuidanceOverlay(exerciseId, variantId, button)
        }
        return true
      case 'dismiss-guidance-overlay':
        this.#dismissGuidanceOverlay()
        return true
      case 'save-guidance-overlay':
        this.#saveGuidanceOverlay()
        return true
      case 'clear-variant-guidance':
        this.#clearVariantGuidance()
        return true
      default:
        return false
    }
  }
  #handleSaveAction(action: string): void {
    switch (action) {
      case 'dismiss-training-plan-save-confirmation':
        this.#saveConfirmation = null
        this.#pendingSave = null
        this.#render()
        return
      case 'confirm-training-plan-save':
        this.#confirmSave()
        return
      case 'save-configurator-training-plan':
        this.#submit()
        return
    }
  }
  #finishReorder(): void {
    this.#reordering = false
    this.#dragging = null
    this.#insertionExerciseId = null
    this.#insertionAfterExerciseId = null
    this.#render()
  }
  #addExercise(id: string): void {
    if (
      !this.#exercise(id) ||
      this.#draft.some((item) => item.exerciseId === id)
    ) {
      return
    }
    this.#draft.push({
      exerciseId: id,
      variantIds: [],
      position: this.#draft.length + 1,
      original: false,
    })
    this.#exercisePickerOpen = false
    this.#exerciseQuery = ''
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close('[data-field="plan-name"]')
  }
  #addVariant(exerciseId: string, variantId: string): void {
    const item = this.#draft.find(
      (candidate) => candidate.exerciseId === exerciseId,
    )
    if (
      !item ||
      !this.#exercise(exerciseId)?.variants.some(
        (variant) => variant.id === variantId,
      ) ||
      item.variantIds.includes(variantId)
    ) {
      return
    }
    item.variantIds.push(variantId)
    this.#variantPickerExerciseId = null
    this.#variantPickerQuery = ''
    this.#emitDraftState()
    this.#render()
    this.#modalFocus.close('[data-field="plan-name"]')
  }
  #removeVariant(exerciseId: string, variantId: string): void {
    const item = this.#draft.find(
      (candidate) => candidate.exerciseId === exerciseId,
    )
    if (item && item.variantIds.length > 1) {
      item.variantIds = item.variantIds.filter((id) => id !== variantId)
      this.#emitDraftState()
      this.#render()
    }
  }
  #confirmSave(): void {
    const request = this.#pendingSave
    this.#saveConfirmation = null
    this.#pendingSave = null
    if (request) {
      this.#save(request)
    } else {
      this.#render()
    }
  }
  #definitionError(): string | null {
    if (!this.#name.trim()) {
      return planNameRequired
    }
    if (this.#draft.length === 0) {
      return 'Add at least one Exercise.'
    }
    if (this.#draft.some((item) => item.variantIds.length === 0)) {
      return 'Choose at least one Variant for every Exercise.'
    }
    return null
  }
  #submit(): void {
    if (this.#saving || this.#assessingSave) {
      return
    }
    const error = this.#definitionError()
    if (error) {
      this.#error = error
      this.#render()
      return
    }
    const request: TrainingPlanDefinitionRequest = {
      name: this.#name,
      exercises: this.#draft.map((item) => ({
        exercise_id: item.exerciseId,
        allowed_variant_ids: item.variantIds,
      })),
      ...(this.#hasGuidanceChanges()
        ? { guidance: this.#guidanceRequest() }
        : {}),
    }
    this.#assessSave(request)
  }
  #renderGuidanceOverlay(): string {
    const overlay = this.#guidanceOverlay
    if (!overlay) {
      return ''
    }
    const exercise = this.#exercise(overlay.exerciseId)
    const guidance = this.#guidanceFor(overlay.exerciseId)
    if (overlay.variantId === null) {
      return renderGuidanceOverlay({
        overlay,
        subject: exercise?.name ?? 'Exercise',
        inheritedSummary: '',
        hasVariantOverride: false,
        defaultSetDropPercent: this.#state.defaultSetDropPercent,
      })
    }
    const variant = exercise?.variants.find(
      (item) => item.id === overlay.variantId,
    )
    return renderGuidanceOverlay({
      overlay,
      subject: variant?.name ?? 'Variant',
      inheritedSummary: guidanceSummary(guidance.defaults),
      hasVariantOverride: guidance.overrides[overlay.variantId] !== undefined,
      defaultSetDropPercent: this.#state.defaultSetDropPercent,
    })
  }
  #renderExercisePicker(): string {
    if (!this.#exercisePickerOpen) {
      return ''
    }
    const available = this.#state.exercises.filter(
      (item) =>
        !this.#draft.some((draft) => draft.exerciseId === item.id) &&
        (!this.#exerciseQuery ||
          norm(item.name).includes(norm(this.#exerciseQuery))),
    )
    return renderPlanExercisePicker(this.#exerciseQuery, available)
  }
  #renderVariantPicker(): string {
    const exerciseId = this.#variantPickerExerciseId
    const draft = exerciseId
      ? this.#draft.find((item) => item.exerciseId === exerciseId)
      : null
    const exercise = exerciseId ? this.#exercise(exerciseId) : null
    if (!(draft && exercise)) {
      return ''
    }
    const choices = exercise.variants.filter(
      (variant) =>
        !draft.variantIds.includes(variant.id) &&
        (!this.#variantPickerQuery ||
          norm(variant.name).includes(norm(this.#variantPickerQuery))),
    )
    return renderPlanVariantPicker(this.#variantPickerQuery, exercise, choices)
  }
  #renderExerciseCards(): string {
    return this.#draft
      .map((draft) => {
        const exercise = this.#exercise(draft.exerciseId)
        return exercise
          ? renderPlanExerciseCard({
              draft,
              exercise,
              guidance: this.#guidanceFor(draft.exerciseId),
              variantPickerOpen:
                this.#variantPickerExerciseId === draft.exerciseId,
            })
          : ''
      })
      .join('')
  }
  #renderReorderRows(): string {
    return this.#draft
      .map((draft) => {
        const exercise = this.#exercise(draft.exerciseId)
        const moving = this.#dragging?.exerciseId === draft.exerciseId
        return exercise
          ? renderReorderRow({
              draft,
              exercise,
              moving,
              insertion:
                !moving && this.#insertionExerciseId === draft.exerciseId,
              insertionAfter:
                !moving && this.#insertionAfterExerciseId === draft.exerciseId,
            })
          : ''
      })
      .join('')
  }
  #renderReorder(): string {
    return `<section class="configurator-training-plan-reorder" aria-label="Reorder exercises"><header class="configurator-training-plan-section-header"><h2>Reorder Exercises · ${this.#draft.length}</h2></header><ol class="configurator-training-plan-reorder-list">${this.#renderReorderRows()}</ol><button type="button" class="configurator-action-primary" data-ui-action="finish-plan-exercise-reorder">Done</button></section>`
  }
  #renderError(): string {
    if (!this.#error) {
      return ''
    }
    const attributes =
      this.#error === planNameRequired
        ? ' id="configurator-training-plan-name-error" class="configurator-field-error"'
        : ' class="start-error"'
    return `<p${attributes} role="alert">${escapeHtml(this.#error)}</p>`
  }
  #saveLabel(): string {
    if (this.#saving) {
      return 'Saving...'
    }
    return this.#assessingSave ? 'Checking changes...' : 'Save Training Plan'
  }
  #renderForm(): string {
    const nameInvalid = this.#error === planNameRequired
    return `<form class="configurator-training-plan-editor-card" onsubmit="return false"><label class="configurator-field" for="configurator-training-plan-name"><span class="configurator-field-label">Plan name</span><input id="configurator-training-plan-name" class="configurator-control" data-field="plan-name" value="${escapeHtml(this.#name)}" required aria-required="true" aria-invalid="${nameInvalid ? 'true' : 'false'}"${nameInvalid ? ' aria-describedby="configurator-training-plan-name-error"' : ''} /></label><div class="configurator-training-plan-section-header"><h2>Exercises · ${this.#draft.length}</h2><button type="button" class="configurator-training-plan-reorder-action" data-ui-action="start-plan-exercise-reorder">Reorder</button></div>${this.#renderExerciseCards()}<button type="button" class="configurator-action-nested-add" data-ui-action="open-plan-exercise-picker" aria-haspopup="dialog" aria-expanded="${this.#exercisePickerOpen}">+ Add Exercise</button>${this.#renderError()}<button type="button" class="configurator-action-primary" data-ui-action="save-configurator-training-plan"${this.#saving || this.#assessingSave ? ' disabled' : ''}>${this.#saveLabel()}</button></form>`
  }
  #render(): void {
    const detail = this.#state.detail
    if (this.#state.isLoading) {
      this.innerHTML = '<p class="start-status">Loading training plan...</p>'
      return
    }
    if (this.#state.errorMessage || !detail) {
      this.innerHTML = `<p class="start-error" role="alert">${escapeHtml(this.#state.errorMessage ?? 'Training plan unavailable.')}</p>`
      return
    }
    const confirmation = this.#saveConfirmation
      ? '<pb-confirm-dialog></pb-confirm-dialog>'
      : ''
    const editor = this.#reordering ? this.#renderReorder() : this.#renderForm()
    this.innerHTML = `<div class="app-screen-shell"><button type="button" class="side-menu-toggle detail-back-button" data-ui-action="navigate-back-from-configurator-training-plan-detail" aria-label="Back to Training Plans"><span aria-hidden="true">←</span></button><section class="screen-panel configurator-training-plan-editor-screen" aria-label="Edit current training plan"><pb-configurator-header title="${escapeHtml(detail.name)}" context="Current plan definition"></pb-configurator-header>${editor}</section>${this.#renderExercisePicker()}${this.#renderVariantPicker()}${this.#renderGuidanceOverlay()}${confirmation}</div>`
    const dialog = this.querySelector<ConfirmDialogElement>('pb-confirm-dialog')
    if (dialog && this.#saveConfirmation) {
      dialog.state = {
        accessibleName: 'Save training plan changes',
        message: this.#saveConfirmation,
        dismissAction: 'dismiss-training-plan-save-confirmation',
        dismissLabel: 'Keep Editing',
        confirmAction: 'confirm-training-plan-save',
        confirmLabel: 'Save Changes',
      }
    }
  }
}
export const registerPbConfiguratorTrainingPlanEditorScreen = (): void => {
  if (!customElements.get(pbConfiguratorTrainingPlanEditorScreenTag)) {
    customElements.define(
      pbConfiguratorTrainingPlanEditorScreenTag,
      PbConfiguratorTrainingPlanEditorScreenElement,
    )
  }
}
