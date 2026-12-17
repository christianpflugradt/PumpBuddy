import { requireFixtureValue } from '../test-support/fixtures'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbConfiguratorExerciseVariantEditorScreenTag,
  registerPbConfiguratorExerciseVariantEditorScreen,
  type ConfiguratorExerciseVariantEditorScreenState,
} from './pb-configurator-exercise-variant-editor-screen'

type CompatibilityAction = {
  action: string
  payload?: unknown
  respond: (result: { ok: boolean; errorMessage?: string }) => void
}

const getCompatibilityAction = (event: Event): CompatibilityAction =>
  (event as CustomEvent<CompatibilityAction>).detail

const state = (
  status: 'new' | 'active' | 'inactive' = 'new',
): ConfiguratorExerciseVariantEditorScreenState => ({
  exerciseId: 'exercise-1',
  exerciseName: 'Cable Row',
  isLoading: false,
  errorMessage: null,
  variant: {
    id: 'variant-1',
    exercise_id: 'exercise-1',
    name: 'Pronated',
    status,
    requires_station: true,
    load_input_mode: 'TOTAL',
    set_tracking_mode: 'BILATERAL',
    repetition_kind: 'REPS',
  },
})

describe('pb-configurator-exercise-variant-editor-screen', () => {
  beforeEach(() => registerPbConfiguratorExerciseVariantEditorScreen())
  // @verifies REQ-0967
  it('reports semantic field and staged compatibility changes to the shared exit guard', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = {
      ...state(),
      compatibility: {
        exercise_id: 'exercise-1',
        variant_id: 'variant-1',
        enabled_stations: [
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-1',
            station_name: 'Cable Tower',
          },
        ],
        eligible_stations: [
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-1',
            station_name: 'Cable Tower',
          },
          {
            gym_id: 'gym-2',
            gym_name: 'South Gym',
            station_id: 'station-2',
            station_name: 'Leg Press',
          },
        ],
      },
    }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const name = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    name.value = 'Neutral'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    name.value = 'Pronated'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-station-id="station-2"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-station-id="station-2"]') as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls
        .filter(
          (call) =>
            call[0].detail.action === 'configurator-draft-state-changed',
        )
        .map((call) => call[0].detail.payload),
    ).toEqual([
      { source: 'configurator-exercise-variant-detail', isDirty: true },
      { source: 'configurator-exercise-variant-detail', isDirty: false },
      { source: 'configurator-exercise-variant-detail', isDirty: true },
      { source: 'configurator-exercise-variant-detail', isDirty: false },
    ])
  })
  // @verifies REQ-0901
  it.each(['new', 'active', 'inactive'] as const)(
    'renders the %s lifecycle label in metadata',
    (status) => {
      const el = document.createElement(
        pbConfiguratorExerciseVariantEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
      document.body.append(el)
      el.state = state(status)
      const metadata = el.querySelector('.configurator-metadata')!
      expect(metadata.querySelector('dt')?.textContent).toBe('Status')
      expect(metadata.querySelector('dd')?.textContent).toBe(
        ({ new: 'Draft', active: 'Active', inactive: 'Inactive' } as const)[
          status
        ],
      )
    },
  )
  // @verifies REQ-0927, REQ-0928, REQ-0948
  it('emits parent-scoped draft save and delete actions', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = state()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const name = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    name.value = 'Pronated grip'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise-variant"]',
      ) as HTMLButtonElement
    ).click()
    const save = handler.mock.calls.find(
      (call) => call[0].detail.action === 'save-configurator-exercise-variant',
    )![0].detail
    expect(save.payload.exerciseId).toBe('exercise-1')
    expect(save.payload.request).toEqual({
      name: 'Pronated grip',
      requires_station: true,
      load_input_mode: 'TOTAL',
      set_tracking_mode: 'BILATERAL',
      repetition_kind: 'REPS',
    })
    save.respond({ ok: true })
    ;(
      el.querySelector(
        '[data-ui-action="delete-configurator-exercise-variant"]',
      ) as HTMLButtonElement
    ).click()
    const deletion = handler.mock.calls.find(
      (call) =>
        call[0].detail.action === 'delete-configurator-exercise-variant',
    )![0].detail
    expect(deletion.payload).toEqual({
      exerciseId: 'exercise-1',
      variantId: 'variant-1',
    })
  })
  // @verifies REQ-0963
  it('retains focus while typing a variant name', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = { ...state(), variant: null }
    let input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.focus()
    input.value = 'C'
    input.setSelectionRange(1, 1)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    expect(document.activeElement).toBe(input)
    input.value = 'Ca'
    input.setSelectionRange(2, 2)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('Ca')
  })
  // @verifies REQ-0947
  it('uses named fieldsets with individually labelled draft options and preserves their changes', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = state()
    const groups = [
      ...el.querySelectorAll<HTMLFieldSetElement>(
        'fieldset.configurator-option-group',
      ),
    ]
    expect(
      groups.map((group) => group.querySelector('legend')?.textContent),
    ).toEqual(['Load input', 'Set tracking', 'Repetition kind'])
    expect(
      groups.every(
        (group) => group.querySelectorAll('label label').length === 0,
      ),
    ).toBe(true)
    expect(
      groups.map((group) =>
        [
          ...group.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
        ].map((input) => [
          input.value,
          input.labels?.[0]?.textContent?.trim(),
          input.checked,
        ]),
      ),
    ).toEqual([
      [
        ['TOTAL', 'Total', true],
        ['PER_SIDE', 'Per side', false],
      ],
      [
        ['BILATERAL', 'Bilateral', true],
        ['UNILATERAL', 'Unilateral', false],
      ],
      [
        ['REPS', 'Reps', true],
        ['SECS', 'Seconds', false],
      ],
    ])
    for (const selector of [
      '[data-field="load-input-mode"][value="PER_SIDE"]',
      '[data-field="set-tracking-mode"][value="UNILATERAL"]',
      '[data-field="repetition-kind"][value="SECS"]',
    ]) {
      const option = el.querySelector<HTMLInputElement>(selector)!
      option.checked = true
      option.dispatchEvent(new Event('change', { bubbles: true }))
    }
    expect(
      el.querySelector<HTMLInputElement>(
        '[data-field="load-input-mode"][value="PER_SIDE"]',
      )?.checked,
    ).toBe(true)
    expect(
      el.querySelector<HTMLInputElement>(
        '[data-field="set-tracking-mode"][value="UNILATERAL"]',
      )?.checked,
    ).toBe(true)
    expect(
      el.querySelector<HTMLInputElement>(
        '[data-field="repetition-kind"][value="SECS"]',
      )?.checked,
    ).toBe(true)
  })
  // @verifies REQ-0920, REQ-0923
  it('provides stable required and optional field semantics', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = state()
    const name = el.querySelector<HTMLInputElement>(
      '#configurator-exercise-variant-name',
    )!
    expect(name.required).toBe(true)
    expect(name.getAttribute('aria-required')).toBe('true')
    expect(name.getAttribute('aria-invalid')).toBe('false')
    expect(
      el
        .querySelector<HTMLInputElement>(
          '#configurator-exercise-variant-requires-station',
        )
        ?.getAttribute('aria-required'),
    ).toBe('false')
    expect(
      el
        .querySelector<HTMLInputElement>(
          '#configurator-exercise-variant-load-input-mode-total',
        )
        ?.labels?.[0]?.textContent?.trim(),
    ).toBe('Total')
    name.value = ''
    name.dispatchEvent(new Event('input', { bubbles: true }))
    expect(name.getAttribute('aria-describedby')).toBe(
      'configurator-exercise-variant-name-error',
    )
    expect(
      el.querySelector('#configurator-exercise-variant-name-error')
        ?.textContent,
    ).toBe('Name is required.')
    el.remove()
  })
  // @verifies REQ-0927, REQ-0931, REQ-0932, REQ-0933, REQ-0947
  it.each(['active', 'inactive'] as const)(
    'requires confirmation before saving a renamed %s variant',
    (status) => {
      const el = document.createElement(
        pbConfiguratorExerciseVariantEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
      document.body.append(el)
      el.state = state(status)
      const handler = vi.fn()
      el.addEventListener('pb-ui-action', handler)
      expect(
        el.querySelector(
          '[data-ui-action="delete-configurator-exercise-variant"]',
        ),
      ).toBeNull()
      expect(el.querySelector('[data-field="load-input-mode"]')).toBeNull()
      expect(
        el.querySelectorAll('fieldset.configurator-option-group'),
      ).toHaveLength(0)
      const name = el.querySelector<HTMLInputElement>('[data-field="name"]')!
      name.value = 'Neutral'
      name.dispatchEvent(new Event('input', { bubbles: true }))
      ;(
        el.querySelector(
          '[data-ui-action="save-configurator-exercise-variant"]',
        ) as HTMLButtonElement
      ).click()
      expect(
        handler.mock.calls.some(
          (call) =>
            call[0].detail.action === 'save-configurator-exercise-variant',
        ),
      ).toBe(false)
      expect(
        el.querySelector('[aria-label="Historical variant rename warning"]'),
      ).not.toBeNull()
      ;(
        el.querySelector(
          '[data-ui-action="dismiss-historical-variant-rename-warning"]',
        ) as HTMLButtonElement
      ).click()
      expect(
        el.querySelector<HTMLInputElement>('[data-field="name"]')!.value,
      ).toBe('Neutral')
      ;(
        el.querySelector(
          '[data-ui-action="save-configurator-exercise-variant"]',
        ) as HTMLButtonElement
      ).click()
      ;(
        el.querySelector(
          '[data-ui-action="save-configurator-exercise-variant"]',
        ) as HTMLButtonElement
      ).click()
      expect(
        handler.mock.calls.find(
          (call) =>
            call[0].detail.action === 'save-configurator-exercise-variant',
        )![0].detail.payload.request,
      ).toEqual({ name: 'Neutral' })
    },
  )
  // @verifies REQ-0949
  it('renders compact gym-grouped Station rows only for station-required variants', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = {
      ...state(),
      compatibility: {
        exercise_id: 'exercise-1',
        variant_id: 'variant-1',
        eligible_stations: [],
        enabled_stations: [
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-1',
            station_name: 'Cable Tower',
          },
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-2',
            station_name: 'Row Station',
          },
        ],
      },
    }
    expect(el.textContent).toContain('2 enabled')
    expect(
      el.querySelectorAll('.configurator-exercise-variant-station-groups > li'),
    ).toHaveLength(1)
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector('[data-station-id="station-1"]') as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls.find(
        (call) =>
          call[0].detail.action ===
          'open-configurator-exercise-variant-compatible-station',
      )![0].detail,
    ).toEqual({
      action: 'open-configurator-exercise-variant-compatible-station',
      payload: { gymId: 'gym-1', stationId: 'station-1' },
    })
    el.state = {
      ...state(),
      variant: { ...state().variant!, requires_station: false },
      compatibility: el.state.compatibility ?? null,
    }
    expect(el.textContent).not.toContain('Compatible Stations')
  })
  // @verifies REQ-0950, REQ-0951, REQ-0954
  it('filters by Station or Gym and persists only the saved staged selection', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    const compatibility = {
      exercise_id: 'exercise-1',
      variant_id: 'variant-1',
      enabled_stations: [
        {
          gym_id: 'gym-1',
          gym_name: 'North Gym',
          station_id: 'station-1',
          station_name: 'Cable Tower',
        },
      ],
      eligible_stations: [
        {
          gym_id: 'gym-1',
          gym_name: 'North Gym',
          station_id: 'station-1',
          station_name: 'Cable Tower',
        },
        {
          gym_id: 'gym-2',
          gym_name: 'South Gym',
          station_id: 'station-2',
          station_name: 'Leg Press',
        },
      ],
    }
    el.state = { ...state(), compatibility }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    const search = el.querySelector<HTMLInputElement>(
      '[data-field="compatibility-search"]',
    )!
    search.value = 'south'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    const options = el.querySelector(
      '.configurator-exercise-variant-compatibility-picker-options',
    )!
    expect(options.textContent).toContain('Leg Press')
    expect(options.textContent).not.toContain('Cable Tower')
    options.scrollTop = 96
    ;(
      el.querySelector('[data-station-id="station-2"]') as HTMLButtonElement
    ).click()
    expect(
      (
        el.querySelector(
          '.configurator-exercise-variant-compatibility-picker-options',
        ) as HTMLElement
      ).scrollTop,
    ).toBe(96)
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-configurator-exercise-variant-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls.some(
        (call) =>
          call[0].detail.action ===
          'save-configurator-exercise-variant-compatibilities',
      ),
    ).toBe(false)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('1 selected')
    ;(
      el.querySelector('[data-station-id="station-2"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise-variant-compatibilities"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls.find(
        (call) =>
          call[0].detail.action ===
          'save-configurator-exercise-variant-compatibilities',
      )![0].detail.payload,
    ).toEqual({
      exerciseId: 'exercise-1',
      variantId: 'variant-1',
      stationIds: ['station-1', 'station-2'],
    })
  })
  it('renders a dedicated Gym heading for each picker group', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = {
      ...state(),
      compatibility: {
        exercise_id: 'exercise-1',
        variant_id: 'variant-1',
        enabled_stations: [],
        eligible_stations: [
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-1',
            station_name: 'Cable Tower',
          },
          {
            gym_id: 'gym-2',
            gym_name: 'South Gym with a deliberately long name',
            station_id: 'station-2',
            station_name: 'Leg Press',
          },
        ],
      },
    }
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    const headings = el.querySelectorAll(
      '.configurator-exercise-variant-compatibility-picker-gym-heading',
    )
    expect(headings).toHaveLength(2)
    expect(requireFixtureValue(headings[1]).textContent).toBe(
      'South Gym with a deliberately long name',
    )
    expect(
      requireFixtureValue(headings[1]).nextElementSibling?.getAttribute(
        'data-station-id',
      ),
    ).toBe('station-2')
  })

  // @verifies REQ-0959, REQ-0961
  it('labels, focuses, and safely dismisses the compatible Stations dialog', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = state()
    const trigger = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
    )!
    trigger.click()
    const dialog = el.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog.getAttribute('aria-labelledby')).toBe(
      'configurator-exercise-variant-compatibility-picker-title',
    )
    const search = el.querySelector<HTMLInputElement>(
      '[data-field="compatibility-search"]',
    )!
    expect(document.activeElement).toBe(search)
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(document.activeElement).toBe(
      el.querySelector(
        '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
      ),
    )
  })

  // @verifies REQ-0960, REQ-0961, REQ-0954
  it('keeps focus contained after a filtered compatibility toggle and failed save', () => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = {
      ...state(),
      compatibility: {
        exercise_id: 'exercise-1',
        variant_id: 'variant-1',
        enabled_stations: [],
        eligible_stations: [
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-1',
            station_name: 'Cable Tower',
          },
        ],
      },
    }
    let respond:
      | ((result: { ok: boolean; errorMessage?: string }) => void)
      | undefined
    el.addEventListener('pb-ui-action', (event) => {
      const detail = getCompatibilityAction(event)
      if (
        detail.action === 'save-configurator-exercise-variant-compatibilities'
      ) {
        respond = detail.respond
      }
    })
    const trigger = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
    )!
    trigger.click()
    const search = el.querySelector<HTMLInputElement>(
      '[data-field="compatibility-search"]',
    )!
    search.value = 'tower'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    const option = el.querySelector<HTMLButtonElement>(
      '[data-station-id="station-1"]',
    )!
    option.click()
    const selected = el.querySelector<HTMLButtonElement>(
      '[data-station-id="station-1"]',
    )!
    expect(document.activeElement).toBe(selected)
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise-variant-compatibilities"]',
      ) as HTMLButtonElement
    ).click()
    expect(document.activeElement).toBe(
      el.querySelector('[data-field="compatibility-search"]'),
    )
    respond!({ ok: false, errorMessage: 'Station is no longer eligible.' })
    const restoredSearch = el.querySelector<HTMLInputElement>(
      '[data-field="compatibility-search"]',
    )!
    expect(document.activeElement).toBe(restoredSearch)
    restoredSearch.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      }),
    )
    expect(document.activeElement).toBe(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise-variant-compatibilities"]',
      ),
    )
    ;(document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    )
    expect(document.activeElement).toBe(
      el.querySelector('[data-field="compatibility-search"]'),
    )
    restoredSearch.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(document.activeElement).toBe(
      el.querySelector(
        '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
      ),
    )
  })

  const deferVariantCompatibilitySave = (ok: boolean) => {
    const el = document.createElement(
      pbConfiguratorExerciseVariantEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
    document.body.append(el)
    el.state = {
      ...state(),
      compatibility: {
        exercise_id: 'exercise-1',
        variant_id: 'variant-1',
        enabled_stations: [],
        eligible_stations: [
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-1',
            station_name: 'Cable Tower',
          },
        ],
      },
    }
    let respond:
      | ((result: { ok: boolean; errorMessage?: string }) => void)
      | undefined
    const handler = vi.fn((event: Event) => {
      const detail = getCompatibilityAction(event)
      if (
        detail.action === 'save-configurator-exercise-variant-compatibilities'
      ) {
        respond = detail.respond
      }
    })
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-station-id="station-1"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise-variant-compatibilities"]',
      ) as HTMLButtonElement
    ).click()
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    ;(el.querySelector('.secs-picker-backdrop') as HTMLButtonElement).click()
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-configurator-exercise-variant-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).not.toBeNull()
    expect(
      handler.mock.calls.filter(
        (call) =>
          getCompatibilityAction(call[0]).action ===
          'save-configurator-exercise-variant-compatibilities',
      ),
    ).toHaveLength(1)
    respond!({ ok, errorMessage: 'Station is no longer eligible.' })
    return el
  }

  // @verifies REQ-0952, REQ-0953
  it('keeps the compatible Stations picker pending through every dismissal path until a deferred save resolves (success)', () => {
    const el = deferVariantCompatibilitySave(true)
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  // @verifies REQ-0952, REQ-0953
  it('keeps the compatible Stations picker pending through every dismissal path until a deferred save resolves (failure)', () => {
    const el = deferVariantCompatibilitySave(false)
    expect(el.textContent).toContain('Station is no longer eligible.')
    expect(
      el.querySelector(
        '[data-ui-action="dismiss-configurator-exercise-variant-compatibility-picker"]',
      ),
    ).toBeTruthy()
  })
})
