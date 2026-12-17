import { escapeHtml } from './escape-html'
import { createStravaMappingApi } from './strava-api'
import type { StravaMappingApi, StravaMappingTarget } from './strava-api'
import {
  searchExerciseTypes,
  sortMappingGroups,
  sourceLabel,
  suggestExerciseTypes,
} from './strava-exercise-mapping'
import { dispatchUiAction, findClickedAction } from './ui-action-events'
import type {
  StravaExerciseMapping,
  StravaExerciseMappingVariant,
  StravaExerciseType,
} from './workout-contract'
import './pb-side-menu'

export const pbStravaMappingScreenTag = 'pb-strava-mapping-screen'

type NavigationAction =
  | 'toggle-side-menu'
  | 'close-side-menu'
  | 'navigate-workout'
  | 'navigate-progress'
  | 'navigate-exercises'
  | 'navigate-training-plans'
  | 'navigate-gyms'
  | 'navigate-history'
  | 'navigate-about'
  | 'navigate-settings'
  | 'logout'

type Phase =
  | { kind: 'loading' }
  | { kind: 'disabled' }
  | { kind: 'error'; errorMessage: string }
  | {
      kind: 'ready'
      mappings: StravaExerciseMapping[]
      types: StravaExerciseType[]
    }

const errorMessageOf = (
  result: { kind: string } | { kind: 'error'; errorMessage: string },
): string | null => ('errorMessage' in result ? result.errorMessage : null)

type Picker = {
  target: StravaMappingTarget
  name: string
  hasManualType: boolean
  isAdvanced: boolean
  term: string
  isBusy: boolean
  errorMessage: string | null
}

const targetKey = (target: StravaMappingTarget): string =>
  `${target.kind}:${target.id}`

const parseTargetKey = (key: string): StravaMappingTarget | null => {
  const [kind, id] = key.split(':')
  return (kind === 'exercise' || kind === 'variant') && id ? { kind, id } : null
}

class PbStravaMappingScreenElement extends HTMLElement {
  api: StravaMappingApi = createStravaMappingApi()

  #phase: Phase = { kind: 'loading' }
  #picker: Picker | null = null
  #hasStartedLoading = false

  connectedCallback(): void {
    this.addEventListener('click', this.#onClick)
    this.addEventListener('input', this.#onInput)
    if (!this.#hasStartedLoading) {
      this.#hasStartedLoading = true
      void this.#load()
    }
    this.#render()
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.removeEventListener('input', this.#onInput)
  }

  async #load(): Promise<void> {
    this.#phase = { kind: 'loading' }
    this.#render()
    const [mappings, types] = await Promise.all([
      this.api.loadMappings(),
      this.api.loadTypes(),
    ])
    if (mappings.kind === 'ready' && types.kind === 'ready') {
      this.#phase = {
        kind: 'ready',
        mappings: sortMappingGroups(mappings.mappings),
        types: types.types,
      }
    } else if (mappings.kind === 'disabled' || types.kind === 'disabled') {
      this.#phase = { kind: 'disabled' }
    } else {
      this.#phase = {
        kind: 'error',
        errorMessage: errorMessageOf(mappings) ?? errorMessageOf(types) ?? '',
      }
    }
    this.#render()
  }

  readonly #onClick = (event: Event): void => {
    const navigation = findClickedAction<NavigationAction>(this, event)
    if (navigation) {
      dispatchUiAction(this, navigation.action)
      return
    }
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const element = target.closest<HTMLElement>('[data-mapping-action]')
    if (!(element && this.contains(element))) {
      return
    }
    switch (element.dataset.mappingAction) {
      case 'open-picker':
        this.#openPicker(element.dataset.mappingTarget ?? '')
        break
      case 'close-picker':
        this.#picker = null
        this.#render()
        break
      case 'show-suggestions':
      case 'show-advanced':
        this.#setSearchMode(element.dataset.mappingAction === 'show-advanced')
        break
      case 'pick-type':
        void this.#save(element.dataset.mappingType ?? null)
        break
      case 'reset-type':
        void this.#save(null)
        break
      case 'retry-load':
        void this.#load()
        break
      default:
        break
    }
  }

  readonly #onInput = (event: Event): void => {
    const target = event.target
    if (
      !(target instanceof HTMLInputElement) ||
      target.dataset.mappingInput !== 'search' ||
      !this.#picker
    ) {
      return
    }
    this.#picker.term = target.value
    this.#renderResults()
  }

  #findEntry(
    target: StravaMappingTarget,
  ): StravaExerciseMappingVariant | undefined {
    if (this.#phase.kind !== 'ready') {
      return undefined
    }
    return target.kind === 'exercise'
      ? this.#phase.mappings.find((group) => group.id === target.id)
      : this.#phase.mappings
          .flatMap((group) => group.variants)
          .find((variant) => variant.id === target.id)
  }

  #openPicker(key: string): void {
    const target = parseTargetKey(key)
    const entry = target && this.#findEntry(target)
    if (!(target && entry)) {
      return
    }
    this.#picker = {
      target,
      name: entry.name,
      hasManualType: entry.source === 'MANUAL',
      isAdvanced: false,
      term: '',
      isBusy: false,
      errorMessage: null,
    }
    this.#render()
  }

  #setSearchMode(isAdvanced: boolean): void {
    if (!this.#picker) {
      return
    }
    this.#picker.isAdvanced = isAdvanced
    this.#picker.errorMessage = null
    this.#render()
    if (isAdvanced) {
      this.querySelector<HTMLInputElement>(
        '[data-mapping-input="search"]',
      )?.focus()
    }
  }

  async #save(exerciseType: string | null): Promise<void> {
    const picker = this.#picker
    if (!picker || picker.isBusy) {
      return
    }
    picker.isBusy = true
    picker.errorMessage = null
    this.#render()
    const result =
      exerciseType === null
        ? await this.api.resetType(picker.target)
        : await this.api.setType(picker.target, exerciseType)
    if (this.#picker !== picker) {
      return
    }
    picker.isBusy = false
    if (!result.ok) {
      picker.errorMessage = result.errorMessage
      this.#render()
      return
    }
    this.#applySaved(
      'exercise' in result
        ? { exercise: result.exercise }
        : { variant: result.variant },
    )
    this.#picker = null
    this.#render()
  }

  #applySaved(
    saved:
      | { exercise: StravaExerciseMapping }
      | { variant: StravaExerciseMappingVariant },
  ): void {
    if (this.#phase.kind !== 'ready') {
      return
    }
    const mappings = this.#phase.mappings.map((group) => {
      if ('exercise' in saved) {
        return group.id === saved.exercise.id ? saved.exercise : group
      }
      return {
        ...group,
        variants: group.variants.map((variant) =>
          variant.id === saved.variant.id ? saved.variant : variant,
        ),
      }
    })
    this.#phase = { ...this.#phase, mappings }
  }

  #entryMarkup(
    entry: StravaExerciseMappingVariant,
    target: StravaMappingTarget,
    types: readonly StravaExerciseType[],
    className: string,
  ): string {
    const typeLabel = entry.effective_type
      ? (types.find((type) => type.key === entry.effective_type)?.label ??
        entry.effective_type)
      : null
    return `
      <button
        type="button"
        class="settings-strava-mapping-row ${className}"
        data-mapping-action="open-picker"
        data-mapping-target="${escapeHtml(targetKey(target))}"
      >
        <span class="settings-strava-mapping-name">${escapeHtml(entry.name)}</span>
        <span class="settings-strava-mapping-type">${typeLabel ? `${escapeHtml(typeLabel)} · ` : ''}${sourceLabel(entry.source)}</span>
      </button>`
  }

  #listMarkup(
    mappings: readonly StravaExerciseMapping[],
    types: readonly StravaExerciseType[],
  ): string {
    if (mappings.length === 0) {
      return '<p class="settings-strava-mapping-empty">There are no exercises yet.</p>'
    }
    return mappings
      .map(
        (group) => `
        <section class="settings-strava-mapping-group" aria-label="${escapeHtml(group.name)}">
          ${this.#entryMarkup(group, { kind: 'exercise', id: group.id }, types, 'settings-strava-mapping-exercise')}
          ${group.variants
            .map((variant) =>
              this.#entryMarkup(
                variant,
                { kind: 'variant', id: variant.id },
                types,
                'settings-strava-mapping-variant',
              ),
            )
            .join('')}
        </section>`,
      )
      .join('')
  }

  #resultsMarkup(types: readonly StravaExerciseType[], picker: Picker): string {
    const disabled = picker.isBusy ? 'disabled' : ''
    const hits = picker.isAdvanced
      ? searchExerciseTypes(picker.term, types)
      : suggestExerciseTypes(picker.name, types)
    if (hits.length === 0) {
      return `<p class="settings-strava-mapping-empty">${
        picker.isAdvanced && picker.term.trim().length === 0
          ? 'Enter a search term.'
          : 'No exercise types found.'
      }</p>`
    }
    return hits
      .map(
        (type) => `
        <button
          type="button"
          class="settings-strava-mapping-option"
          data-mapping-action="pick-type"
          data-mapping-type="${escapeHtml(type.key)}"
          ${disabled}
        >
          ${escapeHtml(type.label)}
        </button>`,
      )
      .join('')
  }

  #renderResults(): void {
    const container = this.querySelector('[data-mapping-results]')
    if (container && this.#phase.kind === 'ready' && this.#picker) {
      container.innerHTML = this.#resultsMarkup(this.#phase.types, this.#picker)
    }
  }

  #pickerMarkup(types: readonly StravaExerciseType[], picker: Picker): string {
    const disabled = picker.isBusy ? 'disabled' : ''
    return `
      <div class="settings-strava-mapping-picker">
        <h3 class="settings-strava-title">${escapeHtml(picker.name)}</h3>
        <div class="settings-strava-actions">
          <button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-mapping-action="${picker.isAdvanced ? 'show-suggestions' : 'show-advanced'}"
            ${disabled}
          >
            ${picker.isAdvanced ? 'Suggestions' : 'Advanced search'}
          </button>
          ${
            picker.hasManualType
              ? `<button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-mapping-action="reset-type"
            ${disabled}
          >
            Reset to automatic
          </button>`
              : ''
          }
          <button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-mapping-action="close-picker"
            ${disabled}
          >
            Cancel
          </button>
        </div>
        ${
          picker.isAdvanced
            ? `<label class="start-label" for="settings-strava-mapping-search">Search exercise types</label>
        <input
          id="settings-strava-mapping-search"
          type="text"
          class="weight-input settings-strava-input"
          data-mapping-input="search"
          value="${escapeHtml(picker.term)}"
          autocomplete="off"
          spellcheck="false"
        />`
            : '<p class="settings-strava-hint">Suggestions based on the name.</p>'
        }
        ${picker.errorMessage ? `<p class="settings-strava-error" role="alert">${escapeHtml(picker.errorMessage)}</p>` : ''}
        <div class="settings-strava-mapping-results" data-mapping-results>
          ${this.#resultsMarkup(types, picker)}
        </div>
      </div>`
  }

  #bodyMarkup(): string {
    const phase = this.#phase
    switch (phase.kind) {
      case 'loading':
        return '<p role="status">Loading exercise mapping...</p>'
      case 'disabled':
        return '<p class="settings-strava-notice" role="status">The Strava integration is not enabled on this installation.</p>'
      case 'error':
        return `
          <p class="settings-strava-error" role="alert">${escapeHtml(phase.errorMessage)}</p>
          <button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-mapping-action="retry-load"
          >
            Retry
          </button>`
      default:
        return this.#picker
          ? this.#pickerMarkup(phase.types, this.#picker)
          : this.#listMarkup(phase.mappings, phase.types)
    }
  }

  #render(): void {
    this.innerHTML = `
      <div class="app-screen-shell start-screen-shell">
        <pb-side-menu active-screen="settings" menu-id="strava-mapping-screen-side-menu"></pb-side-menu>
        <section class="screen-panel settings-screen" aria-label="Strava exercise mapping screen">
          <header class="app-header">
            <img
              class="start-banner"
              src="/images/banner.png?v=20260401-2"
              alt="PumpBuddy banner"
            />
          </header>
          <h2 class="settings-title">Exercise mapping</h2>
          <button
            type="button"
            class="nav-button nav-button-secondary action-button action-button-secondary"
            data-ui-action="navigate-settings"
          >
            Back to settings
          </button>
          <section class="settings-strava settings-strava-mapping">
            ${this.#bodyMarkup()}
          </section>
        </section>
      </div>
    `
  }
}

export const registerPbStravaMappingScreen = (): void => {
  if (!customElements.get(pbStravaMappingScreenTag)) {
    customElements.define(
      pbStravaMappingScreenTag,
      PbStravaMappingScreenElement,
    )
  }
}
