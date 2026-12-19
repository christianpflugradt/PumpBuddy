import { html, nothing, type TemplateResult } from 'lit-html'
import { live } from 'lit-html/directives/live.js'
import { repeat } from 'lit-html/directives/repeat.js'
import type { AppState, WorkoutPlan } from './workout-types'
import { buildCompletedSetHistoryModel } from './completed-set-history'
import type { ExerciseStepViewModel } from './pb-exercise-screen-view-model'
import { renderSetRow } from './pb-exercise-screen-set-row'
import {
  formatElapsedTime,
  formatSecondsToMinutesSeconds,
} from './pb-exercise-screen-time-format'
import { formatLoadWithUnitDisplay } from './workout-load-display'

type ExerciseStep = WorkoutPlan['exercises'][number]
type FallbackOption = ExerciseStep['fallbackOptions'][number]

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

const renderCompletedSetRow = (
  row: ReturnType<typeof buildCompletedSetHistoryModel>['rows'][number],
  mode: string,
): TemplateResult => html`<li class="completed-set-row completed-set-grid--${mode}" aria-label="${row.ariaLabel}">
            ${row.cells.map(
              (cell, index) =>
                html`<span class="completed-set-cell${index === 0 ? ' completed-set-cell-index' : ''}">${cell}</span>`,
            )}
            ${
              row.canDelete
                ? html`<button type="button" class="completed-set-delete" data-ui-action="delete-latest-set" aria-label="Delete set ${row.setIndex}">${deleteIconSvg}</button>`
                : html`<span class="completed-set-delete-placeholder" aria-hidden="true"></span>`
            }
          </li>`

const renderCompletedSetHistory = (
  exerciseStep: ExerciseStep,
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
          (row) => renderCompletedSetRow(row, historyModel.mode),
        )}
      </ol>`
        : html`<p class="completed-set-empty" role="status">No completed sets yet.</p>`
    }
  </section>
`
}

const fallbackOptionKey = (
  optionId: string,
  stationId: string | null,
): string => `${optionId}::${stationId ?? ''}`

const renderFallbackOptionLabel = (option: FallbackOption): string => {
  const stationLabel =
    option.station_name && option.station_name.trim().length > 0
      ? ` at ${option.station_name}`
      : ''
  return `${option.variant_name}${stationLabel}`
}

export type FallbackSelector = {
  fallbackOptions: FallbackOption[]
  selectedOptionId: string | null
  selectedStationId: string | null
  isSelectionConfirmed: boolean
  controlsDisabled: boolean
  isLockedAfterSetCompletion: boolean
}

export const renderFallbackSelector = ({
  fallbackOptions,
  selectedOptionId,
  selectedStationId,
  isSelectionConfirmed,
  controlsDisabled,
  isLockedAfterSetCompletion,
}: FallbackSelector): TemplateResult | typeof nothing => {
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

export const renderFallbackSelectionBackButton = (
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

export const renderExerciseHeader = (
  exerciseStep: ExerciseStep,
  view: ExerciseStepViewModel,
): TemplateResult => html`
        <div class="exercise-step-header">
          <h2 class="exercise-name">${exerciseStep.name}</h2>
          <button
            type="button"
            class="exercise-postpone-button"
            data-ui-action="postpone-exercise"
            aria-label="Postpone exercise"
            ?disabled=${view.postponeDisabled}
          >
            ${postponeIconSvg}
          </button>
          ${
            view.isConfiguredGymMode &&
            exerciseStep.isFallbackOptionConfirmed &&
            view.selectedFallbackOption
              ? html`<p class="exercise-variant-label">${view.selectedFallbackOption.variant_name}</p>`
              : ''
          }
          <p class="plan-label">${view.planAndPositionLine}</p>
        </div>
`

export const renderSaveStatus = (
  workoutSave: AppState['workoutSave'],
): TemplateResult => html`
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
`

const renderSetSuggestion = (
  exerciseStep: ExerciseStep,
  view: ExerciseStepViewModel,
): TemplateResult | typeof nothing => {
  const {
    explanation,
    alternative,
    other_station_hint: hint,
  } = exerciseStep.setSuggestion ?? {}
  if (!explanation && !alternative && !hint) {
    return nothing
  }
  const hintLoad =
    hint && hint.load_input_kg !== null
      ? formatLoadWithUnitDisplay(hint.load_input_kg) +
        (exerciseStep.loadInputMode === 'PER_SIDE' ? ' per side' : '')
      : null
  let hintRepetitions: string | null = null
  if (hint?.repetition_value != null) {
    hintRepetitions =
      view.repetitionKind === 'SECS'
        ? formatSecondsToMinutesSeconds(hint.repetition_value)
        : `${hint.repetition_value} reps`
  }
  return html`<div class="set-suggestion">
    ${explanation ? html`<p>${explanation}</p>` : nothing}
    ${
      alternative
        ? html`<p id="set-alternative-explanation">${alternative.explanation}</p>
        <button
          type="button"
          class="nav-button nav-button-secondary"
          data-ui-action="apply-set-alternative"
          aria-describedby="set-alternative-explanation"
          ?disabled=${view.controlsDisabled || view.isSecsTimerRunning}
        >Use alternative</button>`
        : nothing
    }
    ${
      hint
        ? html`<p>${[hint.station_name, hintLoad, hintRepetitions].filter(Boolean).join(' · ')}</p>`
        : nothing
    }
  </div>`
}

const renderActiveSetList = (
  exerciseStep: ExerciseStep,
  view: ExerciseStepViewModel,
  completedSetHistory: TemplateResult,
): TemplateResult => html`<section class="set-list${view.setListFeedbackClass}" aria-label="Exercise sets">
                  <div class="set-list-heading">
                    <h3 class="set-list-title">${view.currentSetPhase.headingLabel}</h3>
                    <p class="set-counter">Set ${view.currentSetPhase.setIndex}</p>
                  </div>
                  <ol class="set-rows">
                    ${renderSetRow({
                      setIndex: view.currentSetPhase.setIndex,
                      fields: exerciseStep.activeSet,
                      loadInputValue: exerciseStep.activeSetInput.loadValue,
                      hasRepetitionInput: Boolean(
                        exerciseStep.activeSetInput.reps,
                      ),
                      controlsDisabled: view.controlsDisabled,
                      editable: !view.isReadMode,
                      showLoadField: !view.isStationlessSelection,
                      loadLabel: view.loadLabel,
                      inputFeedbackClasses: view.inputFeedbackClasses,
                      repetitionKind: view.repetitionKind,
                      isSecsTimerRunning: view.isSecsTimerRunning,
                      repsFieldGuidance: view.repsFieldGuidance,
                    })}
                  </ol>
                  ${renderSetSuggestion(exerciseStep, view)}
                  <button
                    type="button"
                    class="${view.completeSetButtonClass}"
                    data-ui-action="next-set"
                    ?disabled=${view.completeSetDisabled}
                  >
                    ${view.controlsDisabled ? 'Saving...' : view.currentSetPhase.actionLabel}
                  </button>
                  ${completedSetHistory}
                </section>`

export const renderSetList = (
  exerciseStep: ExerciseStep,
  view: ExerciseStepViewModel,
): TemplateResult | string => {
  if (view.requiresFallbackConfirmation) {
    return ''
  }
  const completedSetHistory = renderCompletedSetHistory(exerciseStep)
  if (view.isReadMode) {
    return html`<section class="set-list read-mode-set-list${view.setListFeedbackClass}" aria-label="Exercise sets">
                  ${completedSetHistory}
                </section>`
  }
  return renderActiveSetList(exerciseStep, view, completedSetHistory)
}

export const renderRestTimer = (
  elapsedSeconds: number | null,
): TemplateResult | string =>
  elapsedSeconds === null
    ? ''
    : html`<p class="workout-rest-timer" aria-live="off"><span class="workout-rest-timer-value" .textContent=${live(formatElapsedTime(elapsedSeconds))}></span><span class="workout-rest-timer-label">since last set</span></p>`
