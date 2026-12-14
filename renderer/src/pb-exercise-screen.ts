import { html, nothing, render, type TemplateResult } from 'lit-html'
import { live } from 'lit-html/directives/live.js'
import { repeat } from 'lit-html/directives/repeat.js'
import type { AppState, StartScreenState, WorkoutPlan } from './workout-types'
import { formatLoadWithUnitDisplay } from './workout-load-display'
import { resolveCurrentSetPhase } from './current-set-phase'
import { buildCompletedSetHistoryModel } from './completed-set-history'
import { countCompletedExerciseLogicalSets } from './logical-set-count'
import {
  canPostponeExercise,
  canReopenFallbackOptionSelection,
  hasPendingUnilateralRightSide,
} from './workout-state'
import { dispatchUiAction, findClickedActionElement } from './ui-action-events'
import './pb-confirm-dialog'
import type { ConfirmDialogState } from './pb-confirm-dialog'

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

const formatSecondsToMinutesSeconds = (totalSeconds: number): string => {
  const normalized = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(normalized / 60)
  const seconds = normalized % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

const formatElapsedTime = (totalSeconds: number): string => {
  const normalized = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(normalized / 60)
  const seconds = normalized % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

const elapsedSecondsSince = (timestamp: string): number | null => {
  const completedAt = Date.parse(timestamp)
  if (!Number.isFinite(completedAt)) {
    return null
  }
  return Math.max(0, Math.floor((Date.now() - completedAt) / 1000))
}

const splitSecondsForPicker = (
  totalSeconds: number,
): { minutes: number; seconds: number } => {
  const normalized = Math.max(0, Math.floor(totalSeconds))
  return {
    minutes: Math.floor(normalized / 60),
    seconds: normalized % 60,
  }
}

const secsPickerRowHeightPx = 40
const minRepsPickerValue = 1
const maxRepsPickerValue = 99
const loadPickerFloatTolerance = 1e-9

const clampRepsForPicker = (value: number): number =>
  Math.max(minRepsPickerValue, Math.min(maxRepsPickerValue, Math.floor(value)))

const buildLoadPickerOptions = (
  profileLoadsKg: number[],
  fallbackLoadValue: number | null,
): number[] => {
  const options: number[] = []
  for (const loadValue of profileLoadsKg) {
    if (!Number.isFinite(loadValue)) {
      continue
    }
    if (
      options.some(
        (candidate) =>
          Math.abs(candidate - loadValue) <= loadPickerFloatTolerance,
      )
    ) {
      continue
    }
    options.push(loadValue)
  }

  if (options.length > 0) {
    return options
  }

  if (fallbackLoadValue !== null && Number.isFinite(fallbackLoadValue)) {
    return [fallbackLoadValue]
  }

  return []
}

const resolveLoadPickerValue = (
  options: number[],
  currentLoadValue: number | null,
): number => {
  const firstOption = options[0]
  if (firstOption === undefined) {
    return 0
  }

  if (currentLoadValue === null || !Number.isFinite(currentLoadValue)) {
    return firstOption
  }

  const exactMatch = options.find(
    (value) => Math.abs(value - currentLoadValue) <= loadPickerFloatTolerance,
  )
  if (exactMatch !== undefined) {
    return exactMatch
  }

  let closestValue = firstOption
  let closestDistance = Math.abs(firstOption - currentLoadValue)
  for (const option of options.slice(1)) {
    const distance = Math.abs(option - currentLoadValue)
    if (distance < closestDistance) {
      closestDistance = distance
      closestValue = option
    }
  }

  return closestValue
}

const resetIconSvg = html`
  <svg class="secs-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      d="M12 5a7 7 0 1 1-5.43 11.42"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path d="M6.5 4.5v5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`

const playIconSvg = html`
  <svg class="secs-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M8 6.5v11l9-5.5z" fill="currentColor" />
  </svg>
`

const pauseIconSvg = html`
  <svg class="secs-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <rect x="7" y="6.5" width="3.5" height="11" rx="1" fill="currentColor" />
    <rect x="13.5" y="6.5" width="3.5" height="11" rx="1" fill="currentColor" />
  </svg>
`

const postponeIconSvg = html`
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      d="M17 7.5a7.5 7.5 0 1 0-3.5 11.6M11 7.5v4l2.5 1.5m2 3h6m-2.5-2.5 2.5 2.5-2.5 2.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
`

const deleteIconSvg = html`
  <svg class="completed-set-delete-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      d="M7 7l10 10M17 7L7 17"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
`

const fallbackOptionKey = (
  optionId: string,
  stationId: string | null,
): string => `${optionId}::${stationId ?? ''}`

const findSelectedItem = <T extends { id: string }>(
  items: T[],
  selectedId: string,
): T | null => items.find((item) => item.id === selectedId) ?? null

const renderCompletedSetHistory = (
  exerciseStep: WorkoutPlan['exercises'][number],
): TemplateResult => {
  const historyModel = buildCompletedSetHistoryModel(
    exerciseStep.completedSets,
    exerciseStep.setTrackingMode,
    exerciseStep.repetitionKind,
  )

  return html`
  <section
    class="completed-set-list"
    aria-label="Completed set history"
    data-history-state="${historyModel.rows.length > 0 ? 'populated' : 'empty'}"
  >
    <h4 class="set-list-subtitle">History</h4>
    <div class="completed-set-header completed-set-grid--${historyModel.mode}" aria-hidden="true">
      ${historyModel.headerCells.map((cell) => html`<span class="completed-set-header-cell">${cell}</span>`)}
      <span class="completed-set-header-cell completed-set-header-cell-action" aria-hidden="true"></span>
    </div>
    ${
      historyModel.rows.length > 0
        ? html`<ol class="completed-set-rows">
        ${repeat(
          historyModel.rows,
          (row) => row.setIndex,
          (
            row,
          ) => html`<li class="completed-set-row completed-set-grid--${historyModel.mode}" aria-label="${row.ariaLabel}">
            ${row.cells.map(
              (cell, index) =>
                html`<span class="completed-set-cell${index === 0 ? ' completed-set-cell-index' : ''}">${cell}</span>`,
            )}
            ${
              row.canDelete
                ? html`<button type="button" class="completed-set-delete" data-ui-action="delete-latest-set" aria-label="Delete set ${row.setIndex}">${deleteIconSvg}</button>`
                : html`<span class="completed-set-delete-placeholder" aria-hidden="true"></span>`
            }
          </li>`,
        )}
      </ol>`
        : html`<p class="completed-set-empty" role="status">No completed sets yet.</p>`
    }
  </section>
`
}

const renderFallbackSelector = (
  fallbackOptions: WorkoutPlan['exercises'][number]['fallbackOptions'],
  selectedOptionId: string | null,
  selectedStationId: string | null,
  isSelectionConfirmed: boolean,
  controlsDisabled: boolean,
  isLockedAfterSetCompletion: boolean,
): TemplateResult | typeof nothing => {
  if (fallbackOptions.length === 0 || isSelectionConfirmed) {
    return nothing
  }

  const hasSelectedOption = fallbackOptions.some(
    (option) =>
      option.id === selectedOptionId && option.station_id === selectedStationId,
  )

  const selectorDisabled = controlsDisabled || isLockedAfterSetCompletion
  const confirmDisabled =
    controlsDisabled || isLockedAfterSetCompletion || !hasSelectedOption
  const renderFallbackOptionLabel = (
    option: WorkoutPlan['exercises'][number]['fallbackOptions'][number],
  ): string => {
    const stationLabel =
      option.station_name && option.station_name.trim().length > 0
        ? ` at ${option.station_name}`
        : ''
    return `${option.variant_name}${stationLabel}`
  }

  return html`
    <section class="fallback-option-panel" aria-label="Fallback exercise option">
      <div class="fallback-option-controls">
        <select
          id="fallback-option-select"
          class="start-select"
          data-input-action="switch-fallback-option"
          ?disabled=${selectorDisabled}
        >
          ${fallbackOptions.map(
            (option, index) => html`<option
              value="${fallbackOptionKey(option.id, option.station_id)}"
              .selected=${live(
                hasSelectedOption
                  ? option.id === selectedOptionId &&
                      option.station_id === selectedStationId
                  : index === 0,
              )}
            >${renderFallbackOptionLabel(option)}</option>`,
          )}
        </select>
        <button
          type="button"
          class="nav-button nav-button-primary fallback-option-select-button"
          data-ui-action="confirm-fallback-option"
          ?disabled=${confirmDisabled}
        >
          Select
        </button>
      </div>
      ${
        isLockedAfterSetCompletion
          ? html`<p class="fallback-option-copy">Locked after the first completed set.</p>`
          : nothing
      }
    </section>
  `
}

const renderFallbackSelectionBackButton = (
  controlsDisabled: boolean,
): TemplateResult => html`
  <div class="fallback-option-back">
    <button
      type="button"
      class="nav-button nav-button-secondary action-button action-button-secondary"
      data-ui-action="return-to-fallback-selection"
      ?disabled=${controlsDisabled}
    >
      Back to Selection
    </button>
  </div>
`

const renderEditableSetField = (
  fieldKey: 'load' | 'reps',
  displayLabel: string,
  controlsLabel: string,
  inputId: string,
  openPickerAction: 'open-load-picker' | 'open-reps-picker',
  decrementAction: 'decrement-load' | 'decrement-reps',
  incrementAction: 'increment-load' | 'increment-reps',
  value: string,
  ariaLabel: string,
  controlsDisabled: boolean,
  inputFeedbackClass: string,
  guidanceLabel: string | null = null,
): TemplateResult => html`
  <div class="set-row-field set-row-field-editable set-row-field-${fieldKey}">
    ${
      guidanceLabel
        ? html`<div class="set-row-field-heading">
            <label class="set-row-field-label" for="${inputId}">${displayLabel}</label>
            <span class="set-row-field-label set-row-field-guidance">${guidanceLabel}</span>
          </div>`
        : ''
    }
    ${guidanceLabel ? '' : html`<label class="set-row-field-label" for="${inputId}">${displayLabel}</label>`}
    <div class="weight-controls weight-controls-${fieldKey}" aria-label="${controlsLabel} controls">
      <button type="button" class="weight-button" data-ui-action="${decrementAction}" ?disabled=${controlsDisabled}>-</button>
      <button
        type="button"
        id="${inputId}"
        class="weight-input weight-input-${fieldKey}${inputFeedbackClass}"
        data-ui-action="${openPickerAction}"
        aria-label="${ariaLabel}"
        ?disabled=${controlsDisabled}
      >
        ${value}
      </button>
      <button type="button" class="weight-button" data-ui-action="${incrementAction}" ?disabled=${controlsDisabled}>+</button>
    </div>
  </div>
`

const renderReadOnlySetField = (
  label: string,
  value: string,
): TemplateResult => html`
  <div class="set-row-field">
    <span class="set-row-field-label">${label}</span>
    <span class="set-row-field-value">${value}</span>
  </div>
`

const renderSecsSetField = (
  totalSeconds: number,
  controlsDisabled: boolean,
  isRunning: boolean,
  guidanceLabel: string | null,
): TemplateResult => {
  const pickerDisabled = controlsDisabled || isRunning
  const label = guidanceLabel ?? 'SECS'
  const labelClassName = guidanceLabel
    ? 'set-row-field-label set-row-field-guidance'
    : 'set-row-field-label'

  return html`
  <div class="set-row-field set-row-field-editable set-row-field-secs">
    <span class="${labelClassName}">${label}</span>
    <div class="secs-control-row" aria-label="Timed set controls">
      <button
        type="button"
        class="weight-button secs-icon-button"
        data-ui-action="decrement-reps"
        aria-label="Reset timer"
        ?disabled=${controlsDisabled}
      >
        ${resetIconSvg}
      </button>
      <button
        type="button"
        id="exercise-secs"
        class="weight-input weight-input-secs secs-picker-trigger"
        data-ui-action="open-secs-picker"
        aria-label="Set timer value"
        ?disabled=${pickerDisabled}
        .textContent=${live(formatSecondsToMinutesSeconds(totalSeconds))}
      ></button>
      <button
        type="button"
        class="weight-button secs-icon-button"
        data-ui-action="increment-reps"
        aria-label="${isRunning ? 'Pause timer' : 'Start timer'}"
        ?disabled=${controlsDisabled}
      >
        ${isRunning ? pauseIconSvg : playIconSvg}
      </button>
    </div>
  </div>
`
}

const renderSecsPickerSheet = (
  minutes: number,
  seconds: number,
): TemplateResult => {
  const previewValue = `${minutes}:${String(seconds).padStart(2, '0')}`

  return html`
    <div class="secs-picker-layer" role="presentation">
      <button
        type="button"
        class="secs-picker-backdrop"
        data-ui-action="secs-picker-cancel"
        aria-label="Close timer picker"
      ></button>
      <section class="secs-picker-sheet" role="dialog" aria-modal="true" aria-label="Set time">
        <header class="secs-picker-header">
          <h4 class="secs-picker-title">Set time</h4>
          <p class="secs-picker-preview-value">${previewValue}</p>
        </header>

        <div class="secs-picker-wheels" aria-label="Minutes and seconds picker">
          <div class="secs-wheel" data-secs-wheel="minutes" role="listbox" aria-label="Minutes">
            <div class="secs-wheel-pad" aria-hidden="true"></div>
            ${Array.from({ length: 60 }, (_, value) => {
              const selectedClass =
                value === minutes ? ' secs-wheel-row-selected' : ''
              return html`<button type="button" class="secs-wheel-row${selectedClass}" data-ui-action="secs-picker-minute-row" data-secs-value="${value}" role="option" aria-selected="${value === minutes}">${value}</button>`
            })}
            <div class="secs-wheel-pad" aria-hidden="true"></div>
          </div>

          <span class="secs-wheel-colon" aria-hidden="true">:</span>

          <div class="secs-wheel" data-secs-wheel="seconds" role="listbox" aria-label="Seconds">
            <div class="secs-wheel-pad" aria-hidden="true"></div>
            ${Array.from({ length: 60 }, (_, value) => {
              const selectedClass =
                value === seconds ? ' secs-wheel-row-selected' : ''
              return html`<button type="button" class="secs-wheel-row${selectedClass}" data-ui-action="secs-picker-second-row" data-secs-value="${value}" role="option" aria-selected="${value === seconds}">${String(value).padStart(2, '0')}</button>`
            })}
            <div class="secs-wheel-pad" aria-hidden="true"></div>
          </div>
          <div class="secs-wheel-highlight" aria-hidden="true"></div>
        </div>

        <footer class="secs-picker-actions">
          <button type="button" class="nav-button nav-button-secondary" data-ui-action="secs-picker-cancel">Cancel</button>
          <button type="button" class="nav-button nav-button-tertiary" data-ui-action="secs-picker-reset">Reset</button>
          <button type="button" class="nav-button nav-button-primary" data-ui-action="secs-picker-apply">Apply</button>
        </footer>
      </section>
    </div>
  `
}

const renderRepsSetField = (
  repsValue: number,
  controlsDisabled: boolean,
  inputFeedbackClass: string,
  guidanceLabel: string | null,
): TemplateResult => html`
  <div class="set-row-field set-row-field-editable set-row-field-reps">
    ${
      guidanceLabel
        ? html`<div class="set-row-field-heading">
            <label class="set-row-field-label" for="exercise-reps">REPS</label>
            <span class="set-row-field-label set-row-field-guidance">${guidanceLabel}</span>
          </div>`
        : ''
    }
    ${guidanceLabel ? '' : html`<label class="set-row-field-label" for="exercise-reps">REPS</label>`}
    <div class="weight-controls weight-controls-reps" aria-label="Reps controls">
      <button type="button" class="weight-button" data-ui-action="decrement-reps" ?disabled=${controlsDisabled}>-</button>
      <button
        type="button"
        id="exercise-reps"
        class="weight-input weight-input-reps reps-picker-trigger${inputFeedbackClass}"
        data-ui-action="open-reps-picker"
        aria-label="Set reps value"
        ?disabled=${controlsDisabled}
      >
        ${clampRepsForPicker(repsValue)}
      </button>
      <button type="button" class="weight-button" data-ui-action="increment-reps" ?disabled=${controlsDisabled}>+</button>
    </div>
  </div>
`

const renderRepsPickerSheet = (repsValue: number): TemplateResult => html`
  <div class="secs-picker-layer" role="presentation">
    <button
      type="button"
      class="secs-picker-backdrop"
      data-ui-action="reps-picker-cancel"
      aria-label="Close reps picker"
    ></button>
    <section class="secs-picker-sheet" role="dialog" aria-modal="true" aria-label="Set reps">
      <header class="secs-picker-header">
        <h4 class="secs-picker-title">Set reps</h4>
        <p class="secs-picker-preview-value">${repsValue}</p>
      </header>

      <div class="secs-picker-wheels secs-picker-wheels-single" data-picker-layout="single-value" aria-label="Reps picker">
        <div class="secs-wheel secs-wheel-single" data-single-picker="reps" role="listbox" aria-label="Reps">
          <div class="secs-wheel-pad" aria-hidden="true"></div>
          ${Array.from({ length: maxRepsPickerValue }, (_, index) => {
            const value = index + minRepsPickerValue
            const isSelected = value === repsValue
            const selectedClass = isSelected
              ? ' secs-wheel-row-selected secs-wheel-row-selected-full-border'
              : ''
            return html`<button type="button" class="secs-wheel-row${selectedClass}" data-ui-action="reps-picker-row" data-reps-value="${value}" role="option" aria-selected="${isSelected}">${value}</button>`
          })}
          <div class="secs-wheel-pad" aria-hidden="true"></div>
        </div>
      </div>

      <footer class="secs-picker-actions secs-picker-actions-compact">
        <button type="button" class="nav-button nav-button-secondary" data-ui-action="reps-picker-cancel">Cancel</button>
        <button type="button" class="nav-button nav-button-primary" data-ui-action="reps-picker-apply">Apply</button>
      </footer>
    </section>
  </div>
`

const renderLoadPickerSheet = (
  options: number[],
  selectedLoadValue: number,
): TemplateResult => {
  const previewValue = formatLoadWithUnitDisplay(selectedLoadValue)

  return html`
  <div class="secs-picker-layer" role="presentation">
    <button
      type="button"
      class="secs-picker-backdrop"
      data-ui-action="load-picker-cancel"
      aria-label="Close load picker"
    ></button>
    <section class="secs-picker-sheet" role="dialog" aria-modal="true" aria-label="Set load">
      <header class="secs-picker-header">
        <h4 class="secs-picker-title">Set load</h4>
        <p class="secs-picker-preview-value">${previewValue}</p>
      </header>

      <div class="secs-picker-wheels secs-picker-wheels-single" data-picker-layout="single-value" aria-label="Load picker">
        <div class="secs-wheel secs-wheel-single" data-single-picker="load" role="listbox" aria-label="Load">
          <div class="secs-wheel-pad" aria-hidden="true"></div>
          ${options.map((loadValue) => {
            const isSelected =
              Math.abs(loadValue - selectedLoadValue) <=
              loadPickerFloatTolerance
            const selectedClass = isSelected
              ? ' secs-wheel-row-selected secs-wheel-row-selected-full-border'
              : ''
            return html`<button type="button" class="secs-wheel-row${selectedClass}" data-ui-action="load-picker-row" data-load-value="${loadValue}" role="option" aria-selected="${isSelected}">${formatLoadWithUnitDisplay(loadValue)}</button>`
          })}
          <div class="secs-wheel-pad" aria-hidden="true"></div>
        </div>
      </div>

      <footer class="secs-picker-actions secs-picker-actions-compact">
        <button type="button" class="nav-button nav-button-secondary" data-ui-action="load-picker-cancel">Cancel</button>
        <button type="button" class="nav-button nav-button-primary" data-ui-action="load-picker-apply">Apply</button>
      </footer>
    </section>
  </div>
`
}

const renderSetRow = (
  setIndex: number,
  fields: { loadValue: number | null; reps: number },
  loadInputValue: string,
  controlsDisabled: boolean,
  editable: boolean,
  showLoadField: boolean,
  loadLabel: string,
  inputFeedbackClasses: { load: string; reps: string },
  repetitionKind: 'REPS' | 'SECS',
  isSecsTimerRunning: boolean,
  repsFieldGuidance: string | null,
  secsFieldGuidance: string | null,
): TemplateResult => html`
  <li class="set-row ${editable ? 'set-row-editable' : 'set-row-readonly'}">
    ${editable ? '' : html`<span class="set-row-index">Set ${setIndex}</span>`}
    <div class="set-row-fields">
      ${
        showLoadField && editable
          ? renderEditableSetField(
              'load',
              loadLabel,
              loadLabel,
              'exercise-load',
              'open-load-picker',
              'decrement-load',
              'increment-load',
              loadInputValue,
              loadLabel === 'Load per Side'
                ? 'Exercise load per side in kilograms'
                : 'Exercise load in kilograms',
              controlsDisabled,
              inputFeedbackClasses.load,
            )
          : showLoadField
            ? renderReadOnlySetField(
                loadLabel,
                formatLoadWithUnitDisplay(fields.loadValue),
              )
            : ''
      }
      ${
        editable && repetitionKind === 'REPS'
          ? renderRepsSetField(
              fields.reps,
              controlsDisabled,
              inputFeedbackClasses.reps,
              repsFieldGuidance,
            )
          : editable
            ? renderSecsSetField(
                fields.reps,
                controlsDisabled,
                isSecsTimerRunning,
                secsFieldGuidance,
              )
            : renderReadOnlySetField(
                repetitionKind === 'SECS' ? 'Time' : 'Reps',
                repetitionKind === 'SECS'
                  ? formatSecondsToMinutesSeconds(fields.reps)
                  : String(fields.reps),
              )
      }
    </div>
  </li>
`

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

  set state(value: ExerciseScreenState | null) {
    this.#state = value
    this.#render()
    this.#syncElapsedTimer()
  }

  get state(): ExerciseScreenState | null {
    return this.#state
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

  readonly #onClick = (event: Event): void => {
    const actionElement = findClickedActionElement(this, event)
    if (!actionElement) {
      return
    }

    const rawAction = actionElement.dataset.uiAction
    if (!rawAction) {
      return
    }

    if (rawAction === 'open-secs-picker') {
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
      return
    }

    if (rawAction === 'open-reps-picker') {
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
      return
    }

    if (rawAction === 'open-load-picker') {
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
        value: resolveLoadPickerValue(
          options,
          exerciseStep.activeSet.loadValue,
        ),
      }
      this.#render()
      this.#syncSingleValuePickerScroll('load')
      return
    }

    if (rawAction === 'secs-picker-cancel') {
      this.#secsPicker.isOpen = false
      this.#render()
      return
    }

    if (rawAction === 'secs-picker-reset') {
      this.#secsPicker.minutes = 0
      this.#secsPicker.seconds = 0
      this.#render()
      this.#syncWheelScroll('minutes', 0)
      this.#syncWheelScroll('seconds', 0)
      return
    }

    if (rawAction === 'secs-picker-apply') {
      const value = `${this.#secsPicker.minutes}:${String(this.#secsPicker.seconds).padStart(2, '0')}`
      this.#secsPicker.isOpen = false
      this.#emitInputAction('secs-input', value)
      this.#render()
      return
    }

    if (rawAction === 'reps-picker-cancel') {
      this.#repsPicker.isOpen = false
      this.#render()
      return
    }

    if (rawAction === 'reps-picker-reset') {
      this.#repsPicker.value = minRepsPickerValue
      this.#render()
      this.#syncSingleValuePickerScroll('reps')
      return
    }

    if (rawAction === 'reps-picker-row') {
      const nextValue = Number.parseInt(
        actionElement.dataset.repsValue ?? '',
        10,
      )
      if (!Number.isFinite(nextValue)) {
        return
      }
      this.#repsPicker.value = clampRepsForPicker(nextValue)
      this.#render()
      this.#syncSingleValuePickerScroll('reps')
      return
    }

    if (rawAction === 'reps-picker-apply') {
      this.#repsPicker.isOpen = false
      this.#emitInputAction(
        'reps-input',
        String(clampRepsForPicker(this.#repsPicker.value)),
      )
      this.#render()
      return
    }

    if (rawAction === 'load-picker-cancel') {
      this.#loadPicker.isOpen = false
      this.#render()
      return
    }

    if (rawAction === 'load-picker-reset') {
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
      return
    }

    if (rawAction === 'load-picker-row') {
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
      return
    }

    if (rawAction === 'load-picker-apply') {
      if (this.#loadPicker.value === null) {
        return
      }
      this.#loadPicker.isOpen = false
      this.#emitInputAction('load-input', String(this.#loadPicker.value))
      this.#render()
      return
    }

    if (
      rawAction === 'secs-picker-minute-row' ||
      rawAction === 'secs-picker-second-row'
    ) {
      const nextValue = Number.parseInt(
        actionElement.dataset.secsValue ?? '',
        10,
      )
      if (!Number.isFinite(nextValue)) {
        return
      }
      this.#setPickerValue(
        rawAction === 'secs-picker-minute-row' ? 'minutes' : 'seconds',
        nextValue,
        true,
      )
      return
    }

    const action = rawAction as UiAction

    dispatchUiAction(this, action)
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
    secsValue.textContent = formatSecondsToMinutesSeconds(
      exerciseStep.activeSet.reps,
    )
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
    if (!state) {
      render(nothing, this)
      return
    }

    const {
      plan,
      exerciseIndex,
      startScreen,
      confirmDialog,
      activeWorkout,
      workoutSave,
      uiFeedback,
    } = state
    const exerciseStep = plan.exercises[exerciseIndex]
    if (!exerciseStep) {
      render(nothing, this)
      return
    }

    const stepNumber = exerciseIndex + 1
    const totalSteps = plan.exercises.length
    const isLastStep = exerciseIndex === totalSteps - 1
    const isFirstStep = exerciseIndex === 0
    const isReadMode = exerciseStep.isReadOnly
    const controlsDisabled = workoutSave.isSaving
    const postponeDisabled =
      controlsDisabled ||
      activeWorkout.id === null ||
      !canPostponeExercise(plan, exerciseIndex)
    const hasRunningSecsLockout =
      (exerciseStep.repetitionKind ?? 'REPS') === 'SECS' &&
      (exerciseStep.isSecsTimerRunning ?? false)
    const hasZeroSecsLockout =
      (exerciseStep.repetitionKind ?? 'REPS') === 'SECS' &&
      Math.max(0, exerciseStep.activeSet.reps) === 0
    const previousExerciseDisabled =
      isFirstStep || workoutSave.isSaving || hasRunningSecsLockout
    const completeSetDisabled =
      workoutSave.isSaving ||
      isReadMode ||
      hasRunningSecsLockout ||
      hasZeroSecsLockout
    const setListFeedbackClass =
      uiFeedback.completedSetPulseToken > 0 ? ' set-list-feedback-complete' : ''
    const loadInputFeedbackClass =
      uiFeedback.loadTickToken > 0 ? ' input-feedback-tick' : ''
    const repsInputFeedbackClass =
      uiFeedback.repsTickToken > 0 ? ' input-feedback-tick' : ''
    const selectedGym = findSelectedItem(
      startScreen.gyms,
      startScreen.selectedGymId,
    )
    const selectedFallbackOption =
      exerciseStep.fallbackOptions.find(
        (option) =>
          option.id === exerciseStep.selectedTrainingPlanExerciseVariantId &&
          option.station_id === exerciseStep.selectedStationId,
      ) ??
      exerciseStep.fallbackOptions.find(
        (option) =>
          option.id === exerciseStep.selectedTrainingPlanExerciseVariantId,
      ) ??
      null
    const isConfiguredGymMode =
      startScreen.selectedWorkoutMode === 'configured-gym'
    const requiresFallbackConfirmation =
      isConfiguredGymMode &&
      exerciseStep.fallbackOptions.length > 1 &&
      !exerciseStep.isFallbackOptionConfirmed
    const canReturnToFallbackSelection =
      isConfiguredGymMode &&
      !isReadMode &&
      canReopenFallbackOptionSelection(exerciseStep)
    const selectedGymName = isConfiguredGymMode
      ? (selectedGym?.name ?? 'Configured Gym')
      : null
    const workoutContextLine = selectedGymName
      ? `${plan.name} at ${selectedGymName}`
      : plan.name
    const planAndPositionLine = `${workoutContextLine} · ${stepNumber}/${totalSteps}`
    const canRenderSetControls = !requiresFallbackConfirmation
    const repetitionKind = exerciseStep.repetitionKind ?? 'REPS'
    const isSecsTimerRunning = exerciseStep.isSecsTimerRunning ?? false
    const isPendingUnilateralRightSide =
      hasPendingUnilateralRightSide(exerciseStep)
    const currentSetPhase = resolveCurrentSetPhase({
      completedSetsCount: exerciseStep.completedSets.length,
      setTrackingMode: exerciseStep.setTrackingMode,
      currentSetIndex: exerciseStep.currentSetIndex,
      currentSetSide: exerciseStep.currentSetSide,
    })
    const completedLogicalSets = countCompletedExerciseLogicalSets(
      exerciseStep.completedSets,
      exerciseStep.setTrackingMode,
    )
    const effectiveGuidance = exerciseStep.effectiveGuidance ?? {
      rep_min: selectedFallbackOption?.rep_min ?? null,
      rep_max: selectedFallbackOption?.rep_max ?? null,
      target_sets: selectedFallbackOption?.target_sets ?? null,
    }
    const targetSets =
      typeof effectiveGuidance.target_sets === 'number' &&
      effectiveGuidance.target_sets >= 1
        ? effectiveGuidance.target_sets
        : null
    const isStationlessSelection =
      exerciseStep.selectedTrainingPlanExerciseVariantId !== null &&
      exerciseStep.selectedStationId === null
    const isSetCompletionAction =
      currentSetPhase.actionLabel === 'Complete Set' ||
      currentSetPhase.actionLabel === 'Complete Left Side'
    const shouldOutlineCompleteSet =
      isSetCompletionAction &&
      targetSets !== null &&
      completedLogicalSets >= targetSets
    const repRangeGuidance =
      repetitionKind === 'REPS' &&
      typeof exerciseStep.activeSet.loadValue === 'number' &&
      typeof effectiveGuidance.rep_min === 'number' &&
      typeof effectiveGuidance.rep_max === 'number'
        ? `try ${effectiveGuidance.rep_min}-${effectiveGuidance.rep_max}`
        : null
    const hasStationlessFallbackLinkage =
      isStationlessSelection && selectedFallbackOption?.station_id === null
    const noLoadPriorGuidance =
      hasStationlessFallbackLinkage &&
      typeof exerciseStep.suggestedSet.reps === 'number' &&
      exerciseStep.suggestedSet.reps > 0
        ? repetitionKind === 'SECS'
          ? `try >=${formatSecondsToMinutesSeconds(exerciseStep.suggestedSet.reps)}`
          : `try >=${exerciseStep.suggestedSet.reps}`
        : null
    const repsFieldGuidance =
      repRangeGuidance ??
      (repetitionKind === 'REPS' ? noLoadPriorGuidance : null)
    const secsFieldGuidance =
      repetitionKind === 'SECS' ? noLoadPriorGuidance : null
    const completeSetButtonClass = shouldOutlineCompleteSet
      ? 'nav-button nav-button-primary action-button action-button-primary action-button-primary-outlined'
      : 'nav-button nav-button-primary action-button action-button-primary'
    const forwardNavigationDisabled =
      controlsDisabled || hasRunningSecsLockout || isPendingUnilateralRightSide
    const loadLabel =
      exerciseStep.loadInputMode === 'PER_SIDE' ? 'Load per Side' : 'Load'
    const canCancelWorkout =
      activeWorkout.id !== null && !workoutSave.isSaving && !isReadMode
    const currentExerciseIndex = plan.exercises.findIndex(
      (exercise) => !exercise.isReadOnly,
    )
    const jumpToCurrentExerciseDisabled =
      workoutSave.isSaving ||
      currentExerciseIndex < 0 ||
      currentExerciseIndex === exerciseIndex
    const completedSetHistory = renderCompletedSetHistory(exerciseStep)
    const elapsedSeconds = activeWorkout.lastSetCompletedAt
      ? elapsedSecondsSince(activeWorkout.lastSetCompletedAt)
      : null

    render(
      html`
      <div class="app-screen-shell">
        <section class="screen-panel exercise-step" aria-live="polite" aria-label="Workout exercise step">
        <div class="exercise-step-header">
          <h2 class="exercise-name">${exerciseStep.name}</h2>
          <button
            type="button"
            class="exercise-postpone-button"
            data-ui-action="postpone-exercise"
            aria-label="Postpone exercise"
            ?disabled=${postponeDisabled}
          >
            ${postponeIconSvg}
          </button>
          ${
            isConfiguredGymMode &&
            exerciseStep.isFallbackOptionConfirmed &&
            selectedFallbackOption
              ? html`<p class="exercise-variant-label">${selectedFallbackOption.variant_name}</p>`
              : ''
          }
          <p class="plan-label">${planAndPositionLine}</p>
        </div>

        ${isReadMode ? html`<p class="exercise-read-mode-indicator">Viewing previous exercise</p>` : ''}

        ${renderFallbackSelector(
          exerciseStep.fallbackOptions,
          exerciseStep.selectedTrainingPlanExerciseVariantId,
          exerciseStep.selectedStationId,
          exerciseStep.isFallbackOptionConfirmed,
          controlsDisabled,
          exerciseStep.completedSets.length > 0,
        )}

        ${canReturnToFallbackSelection ? renderFallbackSelectionBackButton(controlsDisabled) : ''}

        <div class="exercise-step-status" aria-live="polite">
          ${
            workoutSave.errorMessage
              ? html`<p class="save-error" role="alert">${workoutSave.errorMessage}</p>`
              : ''
          }
          ${
            workoutSave.isSaving
              ? html`<p class="save-status" role="status">Saving workout progress...</p>`
              : ''
          }
        </div>

        ${
          canRenderSetControls
            ? isReadMode
              ? html`<section class="set-list read-mode-set-list${setListFeedbackClass}" aria-label="Exercise sets">
                  ${completedSetHistory}
                </section>`
              : html`<section class="set-list${setListFeedbackClass}" aria-label="Exercise sets">
                  <div class="set-list-heading">
                    <h3 class="set-list-title">${currentSetPhase.headingLabel}</h3>
                    <p class="set-counter">Set ${currentSetPhase.setIndex}</p>
                  </div>
                  <ol class="set-rows">
                    ${renderSetRow(
                      currentSetPhase.setIndex,
                      exerciseStep.activeSet,
                      exerciseStep.activeSetInput.loadValue,
                      controlsDisabled,
                      !isReadMode,
                      !isStationlessSelection,
                      loadLabel,
                      {
                        load: loadInputFeedbackClass,
                        reps: repsInputFeedbackClass,
                      },
                      repetitionKind,
                      isSecsTimerRunning,
                      repsFieldGuidance,
                      secsFieldGuidance,
                    )}
                  </ol>
                  <button
                    type="button"
                    class="${completeSetButtonClass}"
                    data-ui-action="next-set"
                    ?disabled=${completeSetDisabled}
                  >
                    ${workoutSave.isSaving ? 'Saving...' : currentSetPhase.actionLabel}
                  </button>
                  ${completedSetHistory}
                </section>`
            : ''
        }

        ${
          elapsedSeconds === null
            ? ''
            : html`<p class="workout-rest-timer" aria-live="off"><span class="workout-rest-timer-value" .textContent=${live(formatElapsedTime(elapsedSeconds))}></span><span class="workout-rest-timer-label">since last set</span></p>`
        }

        ${
          isReadMode
            ? html`<div class="step-actions-read-primary">
                <button
                  type="button"
                  class="nav-button nav-button-primary action-button action-button-primary"
                  data-ui-action="jump-to-current-exercise"
                  ?disabled=${jumpToCurrentExerciseDisabled}
                >
                  Jump to Current Exercise
                </button>
              </div>`
            : ''
        }

        <div class="step-actions">
          <div class="step-actions-secondary">
            <button
              type="button"
              class="nav-button nav-button-secondary action-button action-button-secondary"
              data-ui-action="previous-exercise"
              ?disabled=${previousExerciseDisabled}
            >
              Back
            </button>
            ${
              isLastStep
                ? html`<button
                    type="button"
                    class="nav-button nav-button-secondary action-button action-button-secondary"
                    data-ui-action="finish-workout"
                    ?disabled=${forwardNavigationDisabled}
                  >
                    ${workoutSave.isSaving ? 'Saving...' : 'Finish Workout'}
                  </button>`
                : requiresFallbackConfirmation
                  ? ''
                  : html`<button
                      type="button"
                      class="nav-button nav-button-secondary action-button action-button-secondary"
                      data-ui-action="next-exercise"
                      ?disabled=${forwardNavigationDisabled}
                    >
                      ${workoutSave.isSaving ? 'Saving...' : 'Next'}
                    </button>`
            }
          </div>
        </div>

        ${
          canCancelWorkout
            ? html`<div class="step-actions-tertiary">
                <button
                  type="button"
                  class="nav-button nav-button-tertiary action-button action-button-tertiary cancel-button"
                  data-ui-action="cancel-workout"
                >
                  Cancel Workout
                </button>
              </div>`
            : ''
        }

        ${this.#secsPicker.isOpen ? renderSecsPickerSheet(this.#secsPicker.minutes, this.#secsPicker.seconds) : ''}
        ${this.#repsPicker.isOpen ? renderRepsPickerSheet(this.#repsPicker.value) : ''}
        ${
          this.#loadPicker.isOpen && this.#loadPicker.value !== null
            ? renderLoadPickerSheet(
                this.#loadPicker.options,
                this.#loadPicker.value,
              )
            : ''
        }

        <pb-confirm-dialog
          .state=${
            confirmDialog.message && confirmDialog.dismissActionLabel
              ? ({
                  accessibleName: 'Postpone exercise',
                  message: confirmDialog.message,
                  dismissAction: 'confirm-dialog-dismiss',
                  dismissLabel: confirmDialog.dismissActionLabel,
                  confirmAction: 'confirm-dialog-confirm',
                  confirmLabel: confirmDialog.confirmActionLabel ?? 'Confirm',
                  controlsDisabled,
                } satisfies ConfirmDialogState)
              : null
          }
        ></pb-confirm-dialog>
        ${
          confirmDialog.message && !confirmDialog.dismissActionLabel
            ? html`
              <div class="confirm-dialog-layer" role="presentation">
                <div class="confirm-dialog-backdrop" role="presentation"></div>
                <section
                  class="confirm-dialog"
                  role="alertdialog"
                  aria-modal="true"
                  aria-label="Confirmation dialog"
                >
                  <p class="confirm-dialog-message">${confirmDialog.message}</p>
                  <div class="confirm-dialog-actions">
                    <button
                      type="button"
                      class="nav-button nav-button-secondary"
                      data-ui-action="confirm-dialog-dismiss"
                      ?disabled=${controlsDisabled}
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      class="nav-button nav-button-primary"
                      data-ui-action="confirm-dialog-confirm"
                      ?disabled=${controlsDisabled}
                    >
                      ${confirmDialog.confirmActionLabel ?? 'Confirm'}
                    </button>
                  </div>
                </section>
              </div>
            `
            : ''
        }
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
