import { html, type TemplateResult } from 'lit-html'
import { live } from 'lit-html/directives/live.js'
import { formatLoadWithUnitDisplay } from './workout-load-display'
import { clampRepsForPicker } from './pb-exercise-screen-pickers'
import { formatSecondsToMinutesSeconds } from './pb-exercise-screen-time-format'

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

type LoadSetField = {
  loadLabel: string
  value: string
  controlsDisabled: boolean
  inputFeedbackClass: string
}

const renderLoadSetField = ({
  loadLabel,
  value,
  controlsDisabled,
  inputFeedbackClass,
}: LoadSetField): TemplateResult => html`
  <div class="set-row-field set-row-field-editable set-row-field-load">
    <label class="set-row-field-label" for="exercise-load">${loadLabel}</label>
    <div class="weight-controls weight-controls-load" aria-label="${loadLabel} controls">
      <button type="button" class="weight-button" data-ui-action="decrement-load" ?disabled=${controlsDisabled}>-</button>
      <button
        type="button"
        id="exercise-load"
        class="weight-input weight-input-load${inputFeedbackClass}"
        data-ui-action="open-load-picker"
        aria-label="${loadLabel === 'Load per Side' ? 'Exercise load per side in kilograms' : 'Exercise load in kilograms'}"
        ?disabled=${controlsDisabled}
      >
        ${value}
      </button>
      <button type="button" class="weight-button" data-ui-action="increment-load" ?disabled=${controlsDisabled}>+</button>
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
  value: string,
  controlsDisabled: boolean,
  isRunning: boolean,
  guidanceLabel: string | null,
): TemplateResult => {
  const pickerDisabled = controlsDisabled || isRunning
  const labelClassName = guidanceLabel
    ? 'set-row-field-label set-row-field-guidance'
    : 'set-row-field-label'
  return html`
  <div class="set-row-field set-row-field-editable set-row-field-secs">
    <span class="${labelClassName}">${guidanceLabel ?? 'SECS'}</span>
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
        .textContent=${live(value)}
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

const renderRepsSetField = (
  value: string,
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
        ${value}
      </button>
      <button type="button" class="weight-button" data-ui-action="increment-reps" ?disabled=${controlsDisabled}>+</button>
    </div>
  </div>
`

export type SetRowOptions = {
  setIndex: number
  fields: { loadValue: number | null; reps: number }
  loadInputValue: string
  hasRepetitionInput: boolean
  controlsDisabled: boolean
  editable: boolean
  showLoadField: boolean
  loadLabel: string
  inputFeedbackClasses: { load: string; reps: string }
  repetitionKind: 'REPS' | 'SECS'
  isSecsTimerRunning: boolean
  repsFieldGuidance: string | null
  secsFieldGuidance: string | null
}

const renderLoadField = (row: SetRowOptions): TemplateResult | string => {
  if (!row.showLoadField) {
    return ''
  }
  if (!row.editable) {
    return renderReadOnlySetField(
      row.loadLabel,
      formatLoadWithUnitDisplay(row.fields.loadValue),
    )
  }
  return renderLoadSetField({
    loadLabel: row.loadLabel,
    value: row.loadInputValue,
    controlsDisabled: row.controlsDisabled,
    inputFeedbackClass: row.inputFeedbackClasses.load,
  })
}

const renderRepetitionField = (row: SetRowOptions): TemplateResult => {
  if (!row.editable) {
    return row.repetitionKind === 'SECS'
      ? renderReadOnlySetField(
          'Time',
          formatSecondsToMinutesSeconds(row.fields.reps),
        )
      : renderReadOnlySetField('Reps', String(row.fields.reps))
  }
  if (row.repetitionKind === 'REPS') {
    return renderRepsSetField(
      row.hasRepetitionInput ? String(clampRepsForPicker(row.fields.reps)) : '',
      row.controlsDisabled,
      row.inputFeedbackClasses.reps,
      row.repsFieldGuidance,
    )
  }
  return renderSecsSetField(
    formatSecondsToMinutesSeconds(row.fields.reps),
    row.controlsDisabled,
    row.isSecsTimerRunning,
    row.secsFieldGuidance,
  )
}

export const renderSetRow = (row: SetRowOptions): TemplateResult => html`
  <li class="set-row ${row.editable ? 'set-row-editable' : 'set-row-readonly'}">
    ${row.editable ? '' : html`<span class="set-row-index">Set ${row.setIndex}</span>`}
    <div class="set-row-fields">
      ${renderLoadField(row)}
      ${renderRepetitionField(row)}
    </div>
  </li>
`
