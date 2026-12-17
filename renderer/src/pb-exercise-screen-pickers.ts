import { html, type TemplateResult } from 'lit-html'
import { formatLoadWithUnitDisplay } from './workout-load-display'

export const splitSecondsForPicker = (
  totalSeconds: number,
): { minutes: number; seconds: number } => {
  const normalized = Math.max(0, Math.floor(totalSeconds))
  return {
    minutes: Math.floor(normalized / 60),
    seconds: normalized % 60,
  }
}

export const secsPickerRowHeightPx = 40
export const minRepsPickerValue = 1
const maxRepsPickerValue = 99
export const loadPickerFloatTolerance = 1e-9

export const clampRepsForPicker = (value: number): number =>
  Math.max(minRepsPickerValue, Math.min(maxRepsPickerValue, Math.floor(value)))

export const buildLoadPickerOptions = (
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

export const resolveLoadPickerValue = (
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

export type PickerSheetsState = {
  secs: { isOpen: boolean; minutes: number; seconds: number }
  reps: { isOpen: boolean; value: number }
  load: { isOpen: boolean; options: number[]; value: number | null }
}

export const renderPickerSheets = ({
  secs,
  reps,
  load,
}: PickerSheetsState): TemplateResult => html`
  ${secs.isOpen ? renderSecsPickerSheet(secs.minutes, secs.seconds) : ''}
  ${reps.isOpen ? renderRepsPickerSheet(reps.value) : ''}
  ${
    load.isOpen && load.value !== null
      ? renderLoadPickerSheet(load.options, load.value)
      : ''
  }
`
