import { html, nothing, render } from 'lit-html'
import type { AppState, StartScreenState, WorkoutPlan } from './workout-types'
import { dispatchUiAction, findClickedActionElement } from './ui-action-events'
import './pb-confirm-dialog'
import {
  buildLoadPickerOptions,
  clampRepsForPicker,
  loadPickerFloatTolerance,
  minRepsPickerValue,
  renderPickerSheets,
  resolveLoadPickerValue,
  secsPickerRowHeightPx,
  splitSecondsForPicker,
} from './pb-exercise-screen-pickers'
import {
  renderExerciseHeader,
  renderFallbackSelectionBackButton,
  renderFallbackSelector,
  renderRestTimer,
  renderSaveStatus,
  renderSetList,
} from './pb-exercise-screen-sections'
import {
  renderConfirmDialogs,
  renderJumpToCurrentExercise,
  renderStepActions,
} from './pb-exercise-screen-step-controls'
import {
  elapsedSecondsSince,
  formatElapsedTime,
  formatSecondsToMinutesSeconds,
} from './pb-exercise-screen-time-format'
import { buildExerciseStepViewModel } from './pb-exercise-screen-view-model'

export const pbExerciseScreenTag = 'pb-exercise-screen'

export type ExerciseScreenState = {
  plan: WorkoutPlan
  exerciseIndex: number
  startScreen: Pick<
    StartScreenState,
    'selectedWorkoutMode' | 'selectedGymId' | 'gyms'
  >
  confirmDialog: AppState['confirmDialog']
  activeWorkout: AppState['activeWorkout']
  workoutSave: AppState['workoutSave']
  uiFeedback: AppState['uiFeedback']
}

type UiAction =
  | 'delete-latest-set'
  | 'decrement-load'
  | 'increment-load'
  | 'decrement-reps'
  | 'increment-reps'
  | 'apply-set-alternative'
  | 'next-set'
  | 'previous-exercise'
  | 'next-exercise'
  | 'postpone-exercise'
  | 'finish-workout'
  | 'cancel-workout'
  | 'confirm-dialog-dismiss'
  | 'confirm-dialog-confirm'
  | 'confirm-fallback-option'
  | 'return-to-fallback-selection'
  | 'jump-to-current-exercise'

type InputAction =
  | 'load-input'
  | 'reps-input'
  | 'secs-input'
  | 'switch-fallback-option'

class PbExerciseScreenElement extends HTMLElement {
  #state: ExerciseScreenState | null = null
  #secsPicker = { isOpen: false, minutes: 0, seconds: 0 }
  #repsPicker = { isOpen: false, value: minRepsPickerValue }
  #loadPicker = {
    isOpen: false,
    options: [] as number[],
    value: null as number | null,
  }
  #elapsedTimer: number | null = null

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
    this.addEventListener('change', this.#onChange)
    this.addEventListener('input', this.#onInput)
    this.addEventListener('scroll', this.#onScroll, true)
    this.#syncElapsedTimer()
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.removeEventListener('change', this.#onChange)
    this.removeEventListener('input', this.#onInput)
    this.removeEventListener('scroll', this.#onScroll, true)
    this.#stopElapsedTimer()
  }

  get state(): ExerciseScreenState | null {
    return this.#state
  }

  set state(value: ExerciseScreenState | null) {
    this.#state = value
    this.#render()
    this.#syncElapsedTimer()
  }

  #emitInputAction(action: InputAction, value: string): void {
    this.dispatchEvent(
      new CustomEvent('pb-ui-input', {
        bubbles: true,
        composed: true,
        detail: { action, value },
      }),
    )
  }

  readonly #pickerActions: Record<
    string,
    (actionElement: HTMLElement) => void
  > = {
    'open-secs-picker': () => this.#openSecsPicker(),
    'open-reps-picker': () => this.#openRepsPicker(),
    'open-load-picker': () => this.#openLoadPicker(),
    'secs-picker-cancel': () => this.#closeSecsPicker(),
    'secs-picker-reset': () => this.#resetSecsPicker(),
    'secs-picker-apply': () => this.#applySecsPicker(),
    'secs-picker-minute-row': (actionElement) =>
      this.#selectSecsPickerRow('minutes', actionElement),
    'secs-picker-second-row': (actionElement) =>
      this.#selectSecsPickerRow('seconds', actionElement),
    'reps-picker-cancel': () => this.#closeRepsPicker(),
    'reps-picker-reset': () => this.#resetRepsPicker(),
    'reps-picker-row': (actionElement) =>
      this.#selectRepsPickerRow(actionElement),
    'reps-picker-apply': () => this.#applyRepsPicker(),
    'load-picker-cancel': () => this.#closeLoadPicker(),
    'load-picker-reset': () => this.#resetLoadPicker(),
    'load-picker-row': (actionElement) =>
      this.#selectLoadPickerRow(actionElement),
    'load-picker-apply': () => this.#applyLoadPicker(),
  }

  readonly #onClick = (event: Event): void => {
    const actionElement = findClickedActionElement(this, event)
    if (!actionElement) {
      return
    }

    const rawAction = actionElement.dataset.uiAction
    if (!rawAction) {
      return
    }

    const pickerAction = this.#pickerActions[rawAction]
    if (pickerAction) {
      pickerAction(actionElement)
      return
    }

    dispatchUiAction(this, rawAction as UiAction)
  }

  #openSecsPicker(): void {
    if (!this.#state) {
      return
    }
    const exerciseStep = this.#getCurrentExerciseStep()
    if (
      exerciseStep?.repetitionKind !== 'SECS' ||
      exerciseStep.isSecsTimerRunning
    ) {
      return
    }
    const split = splitSecondsForPicker(exerciseStep.activeSet.reps)
    this.#secsPicker = {
      isOpen: true,
      minutes: split.minutes,
      seconds: split.seconds,
    }
    this.#render()
    this.#syncWheelScroll('minutes', split.minutes)
    this.#syncWheelScroll('seconds', split.seconds)
  }

  #openRepsPicker(): void {
    if (!this.#state) {
      return
    }
    const exerciseStep = this.#getCurrentExerciseStep()
    if (exerciseStep?.repetitionKind !== 'REPS') {
      return
    }
    this.#repsPicker = {
      isOpen: true,
      value: clampRepsForPicker(exerciseStep.activeSet.reps),
    }
    this.#render()
    this.#syncSingleValuePickerScroll('reps')
  }

  #openLoadPicker(): void {
    if (!this.#state) {
      return
    }
    const exerciseStep = this.#getCurrentExerciseStep()
    if (!exerciseStep) {
      return
    }
    const options = buildLoadPickerOptions(
      exerciseStep.selectedStationProfileLoadsKg,
      exerciseStep.activeSet.loadValue,
    )
    if (options.length === 0) {
      return
    }
    this.#loadPicker = {
      isOpen: true,
      options,
      value: resolveLoadPickerValue(options, exerciseStep.activeSet.loadValue),
    }
    this.#render()
    this.#syncSingleValuePickerScroll('load')
  }

  #closeSecsPicker(): void {
    this.#secsPicker.isOpen = false
    this.#render()
  }

  #resetSecsPicker(): void {
    this.#secsPicker.minutes = 0
    this.#secsPicker.seconds = 0
    this.#render()
    this.#syncWheelScroll('minutes', 0)
    this.#syncWheelScroll('seconds', 0)
  }

  #applySecsPicker(): void {
    const value = `${this.#secsPicker.minutes}:${String(this.#secsPicker.seconds).padStart(2, '0')}`
    this.#secsPicker.isOpen = false
    this.#emitInputAction('secs-input', value)
    this.#render()
  }

  #selectSecsPickerRow(
    wheel: 'minutes' | 'seconds',
    actionElement: HTMLElement,
  ): void {
    const nextValue = Number.parseInt(actionElement.dataset.secsValue ?? '', 10)
    if (!Number.isFinite(nextValue)) {
      return
    }
    this.#setPickerValue(wheel, nextValue, true)
  }

  #closeRepsPicker(): void {
    this.#repsPicker.isOpen = false
    this.#render()
  }

  #resetRepsPicker(): void {
    this.#repsPicker.value = minRepsPickerValue
    this.#render()
    this.#syncSingleValuePickerScroll('reps')
  }

  #selectRepsPickerRow(actionElement: HTMLElement): void {
    const nextValue = Number.parseInt(actionElement.dataset.repsValue ?? '', 10)
    if (!Number.isFinite(nextValue)) {
      return
    }
    this.#repsPicker.value = clampRepsForPicker(nextValue)
    this.#render()
    this.#syncSingleValuePickerScroll('reps')
  }

  #applyRepsPicker(): void {
    this.#repsPicker.isOpen = false
    this.#emitInputAction(
      'reps-input',
      String(clampRepsForPicker(this.#repsPicker.value)),
    )
    this.#render()
  }

  #closeLoadPicker(): void {
    this.#loadPicker.isOpen = false
    this.#render()
  }

  #resetLoadPicker(): void {
    const exerciseStep = this.#getCurrentExerciseStep()
    if (!exerciseStep || this.#loadPicker.options.length === 0) {
      return
    }
    this.#loadPicker.value = resolveLoadPickerValue(
      this.#loadPicker.options,
      exerciseStep.suggestedSet.loadValue,
    )
    this.#render()
    this.#syncSingleValuePickerScroll('load')
  }

  #selectLoadPickerRow(actionElement: HTMLElement): void {
    const nextValue = Number.parseFloat(actionElement.dataset.loadValue ?? '')
    if (!Number.isFinite(nextValue)) {
      return
    }
    const matchedValue = this.#loadPicker.options.find(
      (candidate) =>
        Math.abs(candidate - nextValue) <= loadPickerFloatTolerance,
    )
    if (matchedValue === undefined) {
      return
    }
    this.#loadPicker.value = matchedValue
    this.#render()
    this.#syncSingleValuePickerScroll('load')
  }

  #applyLoadPicker(): void {
    if (this.#loadPicker.value === null) {
      return
    }
    this.#loadPicker.isOpen = false
    this.#emitInputAction('load-input', String(this.#loadPicker.value))
    this.#render()
  }

  readonly #onScroll = (event: Event): void => {
    if (!this.#secsPicker.isOpen) {
      return
    }

    const target = event.target
    if (!(target instanceof HTMLElement)) {
      return
    }

    const wheel = target.dataset.secsWheel
    if (wheel !== 'minutes' && wheel !== 'seconds') {
      return
    }

    const nextValue = Math.max(
      0,
      Math.min(59, Math.round(target.scrollTop / secsPickerRowHeightPx)),
    )
    this.#setPickerValue(wheel, nextValue, false)
  }

  readonly #onChange = (event: Event): void => {
    const target = event.target
    if (!(target instanceof HTMLSelectElement)) {
      return
    }

    const action = target.dataset.inputAction as InputAction | undefined
    if (!action) {
      return
    }

    this.#emitInputAction(action, target.value)
  }

  readonly #onInput = (event: Event): void => {
    const target = event.target
    if (!(target instanceof HTMLInputElement)) {
      return
    }

    const action = target.dataset.inputAction as InputAction | undefined
    if (!action) {
      return
    }

    this.#emitInputAction(action, target.value)
  }

  #getCurrentExerciseStep(): WorkoutPlan['exercises'][number] | null {
    if (!this.#state) {
      return null
    }
    const { plan, exerciseIndex } = this.#state
    return plan.exercises[exerciseIndex] ?? null
  }

  #stopElapsedTimer(): void {
    if (this.#elapsedTimer !== null) {
      window.clearInterval(this.#elapsedTimer)
      this.#elapsedTimer = null
    }
  }

  refreshSecsValue(): void {
    const exerciseStep = this.#getCurrentExerciseStep()
    const secsValue = this.querySelector<HTMLElement>('#exercise-secs')
    if (exerciseStep?.repetitionKind !== 'SECS' || !secsValue) {
      return
    }
    secsValue.textContent = exerciseStep.activeSetInput.reps
      ? formatSecondsToMinutesSeconds(exerciseStep.activeSet.reps)
      : ''
  }

  #refreshElapsedTimer(): void {
    const completedAt = this.#state?.activeWorkout.lastSetCompletedAt
    const value = completedAt ? elapsedSecondsSince(completedAt) : null
    const timerValue = this.querySelector<HTMLElement>(
      '.workout-rest-timer-value',
    )
    if (value === null || !timerValue) {
      return
    }
    timerValue.textContent = formatElapsedTime(value)
  }

  #syncElapsedTimer(): void {
    const completedAt = this.#state?.activeWorkout.lastSetCompletedAt
    if (!completedAt || elapsedSecondsSince(completedAt) === null) {
      this.#stopElapsedTimer()
      return
    }
    if (this.#elapsedTimer === null) {
      this.#elapsedTimer = window.setInterval(
        () => this.#refreshElapsedTimer(),
        1000,
      )
    }
  }

  #setPickerValue(
    wheel: 'minutes' | 'seconds',
    value: number,
    syncScroll: boolean,
  ): void {
    const bounded = Math.max(0, Math.min(59, Math.floor(value)))
    if (this.#secsPicker[wheel] !== bounded) {
      this.#secsPicker[wheel] = bounded
      this.#render()
    }
    if (syncScroll) {
      this.#syncWheelScroll(wheel, bounded)
    }
  }

  #syncWheelScroll(wheel: 'minutes' | 'seconds', value: number): void {
    const wheelElement = this.querySelector<HTMLElement>(
      `.secs-wheel[data-secs-wheel="${wheel}"]`,
    )
    if (wheelElement) {
      wheelElement.scrollTop = value * secsPickerRowHeightPx
    }
  }

  #syncSingleValuePickerScroll(picker: 'reps' | 'load'): void {
    const wheelElement = this.querySelector<HTMLElement>(
      `.secs-wheel[data-single-picker="${picker}"]`,
    )
    if (!wheelElement) {
      return
    }

    const rows = Array.from(
      wheelElement.querySelectorAll<HTMLElement>('.secs-wheel-row'),
    )
    const selectedIndex = rows.findIndex(
      (row) => row.getAttribute('aria-selected') === 'true',
    )
    if (selectedIndex < 0) {
      return
    }

    const nextTop = selectedIndex * secsPickerRowHeightPx
    if (typeof wheelElement.scrollTo === 'function') {
      wheelElement.scrollTo({ top: nextTop, behavior: 'smooth' })
      return
    }

    wheelElement.scrollTop = nextTop
  }

  #render(): void {
    const state = this.#state
    const exerciseStep = state?.plan.exercises[state.exerciseIndex]
    if (!(state && exerciseStep)) {
      render(nothing, this)
      return
    }

    const view = buildExerciseStepViewModel(state, exerciseStep)

    render(
      html`
      <div class="app-screen-shell">
        <section class="screen-panel exercise-step" aria-live="polite" aria-label="Workout exercise step">
        ${renderExerciseHeader(exerciseStep, view)}

        ${view.isReadMode ? html`<p class="exercise-read-mode-indicator">Viewing previous exercise</p>` : ''}

        ${renderFallbackSelector({
          fallbackOptions: exerciseStep.fallbackOptions,
          selectedOptionId: exerciseStep.selectedTrainingPlanExerciseVariantId,
          selectedStationId: exerciseStep.selectedStationId,
          isSelectionConfirmed: exerciseStep.isFallbackOptionConfirmed,
          controlsDisabled: view.controlsDisabled,
          isLockedAfterSetCompletion: exerciseStep.completedSets.length > 0,
        })}

        ${view.canReturnToFallbackSelection ? renderFallbackSelectionBackButton(view.controlsDisabled) : ''}

        ${renderSaveStatus(state.workoutSave)}

        ${renderSetList(exerciseStep, view)}

        ${renderRestTimer(view.elapsedSeconds)}

        ${renderJumpToCurrentExercise(view)}

        ${renderStepActions(view)}

        ${renderPickerSheets({
          secs: this.#secsPicker,
          reps: this.#repsPicker,
          load: this.#loadPicker,
        })}

        ${renderConfirmDialogs(state.confirmDialog, view.controlsDisabled)}
        </section>
      </div>
    `,
      this,
    )
  }
}

export const registerPbExerciseScreen = (): void => {
  if (!customElements.get(pbExerciseScreenTag)) {
    customElements.define(pbExerciseScreenTag, PbExerciseScreenElement)
  }
}
