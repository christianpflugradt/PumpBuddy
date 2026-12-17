import { escapeHtml } from './escape-html'
import type { ConfiguratorStationCompatibilityResponse } from './workout-contract'

type CompatibilityVariant =
  ConfiguratorStationCompatibilityResponse['enabled_variants'][number]

type CompatibilitySummaryState = {
  isLoading?: boolean | undefined
  error?: string | null | undefined
  compatibility?: ConfiguratorStationCompatibilityResponse | null | undefined
}

type CompatibilityPickerState = {
  compatibility?: ConfiguratorStationCompatibilityResponse | null | undefined
  search: string
  selected: ReadonlySet<string>
  error: string | null
  isSaving: boolean
}

const summaryHeading =
  '<h2 id="compatible-exercise-variants-title">Compatible Exercise Variants</h2>'

const renderSummaryNotice = (notice: string): string =>
  `<section class="configurator-station-compatibility" aria-labelledby="compatible-exercise-variants-title"><div class="configurator-station-compatibility-header">${summaryHeading}</div>${notice}</section>`

const renderEnabledVariant = (variant: CompatibilityVariant): string =>
  `<li><span>${escapeHtml(variant.exercise_name)}</span><small>${escapeHtml(variant.variant_name)}</small></li>`

export const renderStationCompatibilitySummary = ({
  isLoading,
  error,
  compatibility,
}: CompatibilitySummaryState): string => {
  if (isLoading) {
    return renderSummaryNotice(
      '<p class="start-copy" role="status">Loading compatible Exercise Variants…</p>',
    )
  }
  if (error) {
    return renderSummaryNotice(
      `<p class="start-error" role="alert">${escapeHtml(error)}</p>`,
    )
  }
  const variants = compatibility?.enabled_variants ?? []
  const edit = `<button type="button" class="configurator-action-secondary configurator-station-compatibility-edit" data-ui-action="open-configurator-station-compatibility-picker">Edit</button>`
  const content =
    variants.length === 0
      ? `<p class="start-copy">No compatible Exercise Variants are enabled.</p>`
      : `<ul class="configurator-station-compatibility-list">${variants.map(renderEnabledVariant).join('')}</ul>`
  return `<section class="configurator-station-compatibility" aria-labelledby="compatible-exercise-variants-title"><div class="configurator-station-compatibility-header"><div>${summaryHeading}<p>${variants.length} enabled</p></div>${edit}</div>${content}</section>`
}

const renderPickerOption = (
  variant: CompatibilityVariant,
  selected: ReadonlySet<string>,
): string => {
  const isSelected = selected.has(variant.variant_id)
  return `<button type="button" class="configurator-station-compatibility-picker-option${isSelected ? ' configurator-station-compatibility-picker-option--selected' : ''}" data-ui-action="toggle-configurator-station-compatibility" data-variant-id="${escapeHtml(variant.variant_id)}" role="checkbox" aria-checked="${isSelected}"><span><strong>${escapeHtml(variant.exercise_name)}</strong><small>${escapeHtml(variant.variant_name)}</small></span><span aria-hidden="true">${isSelected ? '✓' : ''}</span></button>`
}

export const renderStationCompatibilityPicker = ({
  compatibility,
  search,
  selected,
  error,
  isSaving,
}: CompatibilityPickerState): string => {
  const query = search.trim().toLocaleLowerCase('en-US')
  const matches = (compatibility?.eligible_variants ?? []).filter((variant) =>
    `${variant.exercise_name} ${variant.variant_name}`
      .toLocaleLowerCase('en-US')
      .includes(query),
  )
  const options =
    matches.length === 0
      ? '<p class="start-copy">No matching Exercise Variants.</p>'
      : matches.map((variant) => renderPickerOption(variant, selected)).join('')
  const disabled = isSaving ? 'disabled' : ''
  return `<div class="secs-picker-layer" role="presentation"><button type="button" class="secs-picker-backdrop" data-ui-action="dismiss-configurator-station-compatibility-picker" aria-label="Cancel compatible Exercise Variant selection"></button><section class="secs-picker-sheet configurator-station-compatibility-picker" role="dialog" aria-modal="true" aria-labelledby="configurator-station-compatibility-picker-title"><header class="configurator-load-profile-picker-header"><div><h2 id="configurator-station-compatibility-picker-title" class="secs-picker-title">Compatible Exercise Variants</h2><p class="configurator-station-compatibility-picker-count">${selected.size} selected</p></div><input class="configurator-control" data-field="compatibility-search" type="search" value="${escapeHtml(search)}" placeholder="Search Exercise Variants" aria-label="Search Exercise Variants" autocomplete="off" /></header><div class="configurator-station-compatibility-picker-options" role="group" aria-label="Eligible Exercise Variants">${options}</div>${error ? `<p class="start-error" role="alert">${escapeHtml(error)}</p>` : ''}<div class="configurator-station-compatibility-picker-actions"><button type="button" class="configurator-action-dismiss" data-ui-action="dismiss-configurator-station-compatibility-picker" ${disabled}>Cancel</button><button type="button" class="configurator-action-primary" data-ui-action="save-configurator-station-compatibilities" ${disabled}>${isSaving ? 'Saving...' : 'Save'}</button></div></section></div>`
}
