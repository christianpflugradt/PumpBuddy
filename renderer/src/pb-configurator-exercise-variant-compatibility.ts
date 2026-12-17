import { escapeHtml } from './escape-html'
import type { ConfiguratorExerciseVariantCompatibilityResponse } from './workout-contract'

type CompatibilityStation =
  ConfiguratorExerciseVariantCompatibilityResponse['enabled_stations'][number]

type CompatibilitySectionState = {
  isLoading?: boolean | undefined
  error?: string | null | undefined
  compatibility?:
    | ConfiguratorExerciseVariantCompatibilityResponse
    | null
    | undefined
}

type CompatibilityPickerState = {
  compatibility?:
    | ConfiguratorExerciseVariantCompatibilityResponse
    | null
    | undefined
  search: string
  selected: ReadonlySet<string>
  error: string | null
  isSaving: boolean
}

const groupByGym = (
  stations: CompatibilityStation[],
): CompatibilityStation[][] => {
  const groups = new Map<string, CompatibilityStation[]>()
  for (const station of stations) {
    const key = `${station.gym_id}:${station.gym_name}`
    groups.set(key, [...(groups.get(key) ?? []), station])
  }
  return [...groups.values()]
}

const renderEnabledStation = (station: CompatibilityStation): string =>
  `<li><button type="button" class="configurator-exercise-variant-station-row" data-ui-action="open-configurator-exercise-variant-compatible-station" data-gym-id="${escapeHtml(station.gym_id)}" data-station-id="${escapeHtml(station.station_id)}">${escapeHtml(station.station_name)}</button></li>`

const renderEnabledGroup = (group: CompatibilityStation[]): string =>
  `<li><h3>${escapeHtml(group[0]?.gym_name ?? '')}</h3><ul>${group.map(renderEnabledStation).join('')}</ul></li>`

export const renderCompatibilitySection = ({
  isLoading,
  error,
  compatibility,
}: CompatibilitySectionState): string => {
  if (isLoading) {
    return '<section class="configurator-exercise-variant-compatibility"><h2>Compatible Stations</h2><p class="start-copy" role="status">Loading compatible Stations…</p></section>'
  }
  if (error) {
    return `<section class="configurator-exercise-variant-compatibility"><h2>Compatible Stations</h2><p class="start-error" role="alert">${escapeHtml(error)}</p></section>`
  }
  const stations = compatibility?.enabled_stations ?? []
  const rows = groupByGym(stations).map(renderEnabledGroup).join('')
  return `<section class="configurator-exercise-variant-compatibility"><div class="configurator-exercise-variant-compatibility-header"><div><h2>Compatible Stations</h2><p>${stations.length} enabled</p></div><button type="button" class="configurator-action-secondary configurator-exercise-variant-compatibility-edit" data-ui-action="open-configurator-exercise-variant-compatibility-picker">Edit</button></div>${rows ? `<ul class="configurator-exercise-variant-station-groups">${rows}</ul>` : ''}</section>`
}

const renderPickerOption = (
  station: CompatibilityStation,
  selected: ReadonlySet<string>,
): string => {
  const isSelected = selected.has(station.station_id)
  return `<button type="button" class="configurator-exercise-variant-compatibility-picker-option${isSelected ? ' configurator-exercise-variant-compatibility-picker-option--selected' : ''}" data-ui-action="toggle-configurator-exercise-variant-compatibility" data-station-id="${escapeHtml(station.station_id)}" role="checkbox" aria-checked="${isSelected}"><span>${escapeHtml(station.station_name)}</span><span aria-hidden="true">${isSelected ? '✓' : ''}</span></button>`
}

const renderPickerGroup = (
  group: CompatibilityStation[],
  selected: ReadonlySet<string>,
): string =>
  `<section class="configurator-exercise-variant-compatibility-picker-gym"><h3 class="configurator-exercise-variant-compatibility-picker-gym-heading">${escapeHtml(group[0]?.gym_name ?? '')}</h3>${group.map((station) => renderPickerOption(station, selected)).join('')}</section>`

export const renderCompatibilityPicker = ({
  compatibility,
  search,
  selected,
  error,
  isSaving,
}: CompatibilityPickerState): string => {
  const query = search.trim().toLocaleLowerCase('en-US')
  const matches = (compatibility?.eligible_stations ?? []).filter((station) =>
    `${station.station_name} ${station.gym_name}`
      .toLocaleLowerCase('en-US')
      .includes(query),
  )
  const options = groupByGym(matches)
    .map((group) => renderPickerGroup(group, selected))
    .join('')
  return `<div class="secs-picker-layer"><button type="button" class="secs-picker-backdrop" data-ui-action="dismiss-configurator-exercise-variant-compatibility-picker" aria-label="Cancel compatible Station selection"></button><section class="secs-picker-sheet configurator-exercise-variant-compatibility-picker" role="dialog" aria-modal="true" aria-labelledby="configurator-exercise-variant-compatibility-picker-title"><header class="configurator-load-profile-picker-header"><div><h2 id="configurator-exercise-variant-compatibility-picker-title" class="secs-picker-title">Compatible Stations</h2><p class="configurator-exercise-variant-compatibility-picker-count">${selected.size} selected</p></div><input class="configurator-control" data-field="compatibility-search" type="search" value="${escapeHtml(search)}" placeholder="Search Stations or Gyms" aria-label="Search Stations or Gyms" /></header><div class="configurator-exercise-variant-compatibility-picker-options">${options || '<p class="start-copy">No matching Stations.</p>'}</div>${error ? `<p class="start-error">${escapeHtml(error)}</p>` : ''}<div class="configurator-exercise-variant-compatibility-picker-actions"><button type="button" class="configurator-action-dismiss" data-ui-action="dismiss-configurator-exercise-variant-compatibility-picker">Cancel</button><button type="button" class="configurator-action-primary" data-ui-action="save-configurator-exercise-variant-compatibilities">${isSaving ? 'Saving...' : 'Save'}</button></div></section></div>`
}
