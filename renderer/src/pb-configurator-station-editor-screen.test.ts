import { requireFixtureValue } from '../test-support/fixtures'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbConfiguratorStationEditorScreenTag,
  registerPbConfiguratorStationEditorScreen,
  type ConfiguratorStationEditorScreenState,
} from './pb-configurator-station-editor-screen'

type CompatibilityAction = {
  action: string
  payload?: unknown
  respond: (result: { ok: boolean; errorMessage?: string }) => void
}

const getCompatibilityAction = (event: Event): CompatibilityAction =>
  (event as CustomEvent<CompatibilityAction>).detail

const createState = (
  status: 'new' | 'active' | 'inactive' = 'new',
): ConfiguratorStationEditorScreenState => ({
  gymId: 'gym-1',
  gymName: 'North Gym',
  station: {
    id: 'station-1',
    gym_id: 'gym-1',
    name: 'Cable Tower',
    status,
    load_profile: { id: 'profile-1', name: 'Cable Stack', status: 'active' },
  },
  loadProfiles: [
    {
      id: 'profile-1',
      name: 'Cable Stack',
      status: 'active',
      definition_kind: 'fixed_list',
      weight_unit: 'KG',
      station_count: 1,
    },
    {
      id: 'profile-2',
      name: 'Draft Stack',
      status: 'new',
      definition_kind: 'fixed_list',
      weight_unit: 'KG',
      station_count: 0,
    },
    {
      id: 'profile-3',
      name: 'Retired Stack',
      status: 'inactive',
      definition_kind: 'fixed_list',
      weight_unit: 'KG',
      station_count: 0,
    },
  ],
})

describe('pb-configurator-station-editor-screen', () => {
  beforeEach(() => registerPbConfiguratorStationEditorScreen())

  // @verifies REQ-1138
  it('adopts the station load profile when the profiles arrive late', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    const state = createState()
    el.state = { ...state, loadProfiles: [] }

    el.state = state

    expect(el.textContent).toContain('Cable Stack')
    expect(el.textContent).not.toContain('Choose a Load Profile')
    el.remove()
  })

  // @verifies REQ-0934, REQ-0967
  it('reports reverted fields and staged compatibility selections to the shared exit guard', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [],
        eligible_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Chest Press',
            variant_id: 'variant-1',
            variant_name: 'Machine',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      },
    }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const name = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    name.value = 'Renamed Tower'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    name.value = 'cable tower'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-variant-id="variant-1"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-variant-id="variant-1"]') as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls
        .filter(
          (call) =>
            call[0].detail.action === 'configurator-draft-state-changed',
        )
        .map((call) => call[0].detail.payload),
    ).toEqual([
      { source: 'configurator-station-detail', isDirty: true },
      { source: 'configurator-station-detail', isDirty: false },
      { source: 'configurator-station-detail', isDirty: true },
      { source: 'configurator-station-detail', isDirty: false },
    ])
  })

  // @verifies REQ-0924, REQ-0955
  it('creates a trimmed Draft Station with an assignable active or new Load Profile', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), station: null }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = '  Row 1  '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="open-load-profile-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).toBeTruthy()
    expect(
      el.querySelector('[data-profile-id="profile-1"]')?.textContent,
    ).toContain('Active')
    expect(
      el.querySelector('[data-profile-id="profile-2"]')?.textContent,
    ).toContain('Draft')
    expect(el.textContent).not.toContain('Retired Stack')
    ;(
      el.querySelector('[data-profile-id="profile-2"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-station"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'save-configurator-station',
      )?.[0].detail.payload,
    ).toEqual({
      gymId: 'gym-1',
      stationId: null,
      request: { name: 'Row 1', load_profile_id: 'profile-2' },
    })
  })

  // @verifies REQ-0920, REQ-0925
  it('shows client validation and server failures without leaving the editor', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = createState()
    ;(el.querySelector('[data-field="name"]') as HTMLInputElement).value = ' '
    ;(
      el.querySelector('[data-field="name"]') as HTMLInputElement
    ).dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.textContent).toContain('Name is required.')
    el.state = createState()
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (
        event as CustomEvent<{
          action: string
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }>
      ).detail
      if (detail.action === 'save-configurator-station') {
        detail.respond?.({ ok: false, errorMessage: 'Name must be unique.' })
      }
    })
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = 'Updated Tower'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-station"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('Name must be unique.')
    expect(el.querySelector('[data-field="name"]')).toBeTruthy()
  })

  // @verifies REQ-0923
  it('exposes stable required field semantics and only links visible validation errors', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const name = el.querySelector<HTMLInputElement>(
      '#configurator-station-name',
    )!
    const profile = el.querySelector<HTMLButtonElement>(
      '#configurator-station-load-profile',
    )!
    expect(name.required).toBe(true)
    expect(name.getAttribute('aria-required')).toBe('true')
    expect(name.getAttribute('aria-invalid')).toBe('false')
    expect(profile.getAttribute('aria-required')).toBe('true')
    expect(profile.getAttribute('aria-invalid')).toBe('false')
    name.value = ' '
    name.dispatchEvent(new Event('input', { bubbles: true }))
    expect(
      el
        .querySelector('#configurator-station-name')
        ?.getAttribute('aria-describedby'),
    ).toBe('configurator-station-name-error')
    expect(
      el.querySelector('#configurator-station-name-error')?.textContent,
    ).toBe('Name is required.')
    el.remove()
  })

  // @verifies REQ-0926, REQ-0957
  it('preserves the contract while controls are disabled and historical fields are read-only', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), station: null }
    const name = el.querySelector<HTMLInputElement>(
      '#configurator-station-name',
    )!
    name.value = 'Row 1'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-station"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      el.querySelector<HTMLInputElement>('#configurator-station-name')
        ?.disabled,
    ).toBe(true)
    expect(
      el.querySelector<HTMLButtonElement>('#configurator-station-load-profile')
        ?.disabled,
    ).toBe(true)
    el.state = createState('active')
    expect(el.querySelector('#configurator-station-load-profile')).toBeNull()
    expect(el.textContent).toContain('Cable Stack')
    el.remove()
  })

  // @verifies REQ-0927, REQ-0931, REQ-0933, REQ-0957
  it('limits active and inactive Stations to rename after a historical warning', () => {
    for (const status of ['active', 'inactive'] as const) {
      const el = document.createElement(
        pbConfiguratorStationEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
      document.body.append(el)
      el.state = createState(status)
      const handler = vi.fn()
      el.addEventListener('pb-ui-action', handler)
      expect(el.querySelector('[data-field="load-profile"]')).toBeNull()
      expect(
        el.querySelector('[data-ui-action="delete-configurator-station"]'),
      ).toBeNull()
      expect(el.textContent).toContain('North Gym')
      expect(el.textContent).toContain('Cable Stack')
      expect(el.textContent).toContain(
        status === 'active' ? 'Active' : 'Inactive',
      )
      const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
      input.value = 'Renamed Tower'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      ;(
        el.querySelector(
          '[data-ui-action="save-configurator-station"]',
        ) as HTMLButtonElement
      ).click()
      expect(el.textContent).toContain('historical workouts')
      expect(
        handler.mock.calls.some(
          (call) => call[0].detail.action === 'save-configurator-station',
        ),
      ).toBe(false)
      ;(
        el.querySelector(
          '[data-ui-action="save-configurator-station"]',
        ) as HTMLButtonElement
      ).click()
      expect(
        handler.mock.calls.find(
          (call) => call[0].detail.action === 'save-configurator-station',
        )?.[0].detail.payload.request,
      ).toEqual({ name: 'Renamed Tower' })
    }
  })

  // @verifies REQ-0927, REQ-0928
  it('offers hard deletion only for a Draft Station', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector(
        '[data-ui-action="delete-configurator-station"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'delete-configurator-station',
      )?.[0].detail.payload,
    ).toEqual({ gymId: 'gym-1', stationId: 'station-1' })
  })

  // @verifies REQ-0955
  it('searches a scrollable picker and never offers inactive profiles for a draft reassignment', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = createState()
    ;(
      el.querySelector(
        '[data-ui-action="open-load-profile-picker"]',
      ) as HTMLButtonElement
    ).click()
    const search = el.querySelector(
      '[data-field="load-profile-search"]',
    ) as HTMLInputElement
    search.value = 'draft'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    const options = el.querySelector(
      '.configurator-load-profile-picker-options',
    ) as HTMLElement
    expect(options).toBeTruthy()
    expect(options.textContent).toContain('Draft Stack')
    expect(options.textContent).not.toContain('Cable Stack')
    expect(el.textContent).not.toContain('Retired Stack')
  })

  // @verifies REQ-0956
  it('requires a replacement when a draft Station retains an inactive Load Profile', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      station: {
        ...createState().station!,
        load_profile: {
          id: 'profile-3',
          name: 'Retired Stack',
          status: 'inactive',
        },
      },
    }
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = 'Updated Tower'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.textContent).toContain('Load Profile is required.')
    expect(
      (
        el.querySelector(
          '[data-ui-action="save-configurator-station"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  // @verifies REQ-0958
  it('renders every backend-enabled compatible Exercise Variant with its Exercise context', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        eligible_variants: [],
        enabled_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Chest Press',
            variant_id: 'variant-1',
            variant_name: 'Machine',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
          {
            exercise_id: 'exercise-2',
            exercise_name: 'Row',
            variant_id: 'variant-2',
            variant_name: 'Cable',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      },
    }
    expect(el.textContent).toContain('2 enabled')
    expect(el.textContent).toContain('Chest Press')
    expect(el.textContent).toContain('Machine')
    expect(el.textContent).toContain('Row')
    expect(el.textContent).toContain('Cable')
  })

  // @verifies REQ-0958
  it('renders an explicit empty compatibility state and opens the picker', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        eligible_variants: [],
        enabled_variants: [],
      },
    }
    expect(el.textContent).toContain(
      'No compatible Exercise Variants are enabled.',
    )
    const editButton = el.querySelector(
      '[data-ui-action="open-configurator-station-compatibility-picker"]',
    ) as HTMLButtonElement
    expect(editButton.classList).toContain('configurator-action-secondary')
    expect(editButton.classList).toContain(
      'configurator-station-compatibility-edit',
    )
    editButton.click()
    expect(el.querySelector('[role="dialog"]')).toBeTruthy()
    expect(el.textContent).toContain('0 selected')
  })

  // @verifies REQ-0950, REQ-0951, REQ-0954
  it('filters eligible variants and stages multi-selection without persisting toggles', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Chest Press',
            variant_id: 'variant-1',
            variant_name: 'Machine',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
        eligible_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Chest Press',
            variant_id: 'variant-1',
            variant_name: 'Machine',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
          {
            exercise_id: 'exercise-2',
            exercise_name: 'Seated Row',
            variant_id: 'variant-2',
            variant_name: 'Cable',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      },
    }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    const initialOptions = el.querySelector(
      '.configurator-station-compatibility-picker-options',
    ) as HTMLElement
    expect(initialOptions.textContent).toContain('Chest Press')
    expect(initialOptions.textContent).toContain('Machine')
    expect(initialOptions.textContent).not.toContain('REPS')
    expect(initialOptions.textContent).not.toContain('TOTAL')
    const search = el.querySelector<HTMLInputElement>(
      '[data-field="compatibility-search"]',
    )!
    search.value = 'row'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    const options = el.querySelector(
      '.configurator-station-compatibility-picker-options',
    ) as HTMLElement
    expect(options.textContent).toContain('Seated Row')
    expect(options.textContent).not.toContain('Chest Press')
    options.scrollTop = 96
    ;(
      el.querySelector('[data-variant-id="variant-2"]') as HTMLButtonElement
    ).click()
    expect(
      (
        el.querySelector(
          '.configurator-station-compatibility-picker-options',
        ) as HTMLElement
      ).scrollTop,
    ).toBe(96)
    expect(el.textContent).toContain('2 selected')
    expect(
      handler.mock.calls.some(
        (call) =>
          getCompatibilityAction(call[0]).action ===
          'save-configurator-station-compatibilities',
      ),
    ).toBe(false)
    expect(
      el.querySelector('.configurator-station-compatibility-picker'),
    ).toBeTruthy()
  })

  // @verifies REQ-0950
  it('saves one completed selection and discards staged changes on Cancel or Escape', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Chest Press',
            variant_id: 'variant-1',
            variant_name: 'Machine',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
        eligible_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Chest Press',
            variant_id: 'variant-1',
            variant_name: 'Machine',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
          {
            exercise_id: 'exercise-2',
            exercise_name: 'Seated Row',
            variant_id: 'variant-2',
            variant_name: 'Cable',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      },
    }
    const handler = vi.fn((event: Event) => {
      const detail = getCompatibilityAction(event)
      if (detail.action === 'save-configurator-station-compatibilities') {
        detail.respond({ ok: true })
      }
    })
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-variant-id="variant-2"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls.some(
        (call) =>
          getCompatibilityAction(call[0]).action ===
          'save-configurator-station-compatibilities',
      ),
    ).toBe(false)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('1 selected')
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(
      handler.mock.calls.some(
        (call) =>
          getCompatibilityAction(call[0]).action ===
          'save-configurator-station-compatibilities',
      ),
    ).toBe(false)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-variant-id="variant-2"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-station-compatibilities"]',
      ) as HTMLButtonElement
    ).click()
    const saveCall = handler.mock.calls.find(
      (call) =>
        getCompatibilityAction(call[0]).action ===
        'save-configurator-station-compatibilities',
    )
    expect(
      getCompatibilityAction(requireFixtureValue(saveCall)[0]).payload,
    ).toEqual({
      gymId: 'gym-1',
      stationId: 'station-1',
      exerciseVariantIds: ['variant-1', 'variant-2'],
    })
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  // @verifies REQ-0952
  it('retains staged selection after a compatibility save failure', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [],
        eligible_variants: [
          {
            exercise_id: 'exercise-2',
            exercise_name: 'Seated Row',
            variant_id: 'variant-2',
            variant_name: 'Cable',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      },
    }
    el.addEventListener('pb-ui-action', (event) => {
      const detail = getCompatibilityAction(event)
      if (detail.action === 'save-configurator-station-compatibilities') {
        detail.respond({
          ok: false,
          errorMessage: 'Selection is no longer eligible.',
        })
      }
    })
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-variant-id="variant-2"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-station-compatibilities"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('Selection is no longer eligible.')
    expect(el.textContent).toContain('1 selected')
    expect(
      (
        el.querySelector('[data-variant-id="variant-2"]') as HTMLButtonElement
      ).getAttribute('aria-checked'),
    ).toBe('true')
  })

  // @verifies REQ-0954, REQ-0960
  it('keeps focus contained after a filtered compatibility toggle and failed save', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [],
        eligible_variants: [
          {
            exercise_id: 'exercise-2',
            exercise_name: 'Seated Row',
            variant_id: 'variant-2',
            variant_name: 'Cable',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      },
    }
    let respond:
      | ((result: { ok: boolean; errorMessage?: string }) => void)
      | undefined
    el.addEventListener('pb-ui-action', (event) => {
      const detail = getCompatibilityAction(event)
      if (detail.action === 'save-configurator-station-compatibilities') {
        respond = detail.respond
      }
    })
    const trigger = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="open-configurator-station-compatibility-picker"]',
    )!
    trigger.click()
    const search = el.querySelector<HTMLInputElement>(
      '[data-field="compatibility-search"]',
    )!
    search.value = 'row'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    const option = el.querySelector<HTMLButtonElement>(
      '[data-variant-id="variant-2"]',
    )!
    option.click()
    const selected = el.querySelector<HTMLButtonElement>(
      '[data-variant-id="variant-2"]',
    )!
    expect(document.activeElement).toBe(selected)
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-station-compatibilities"]',
      ) as HTMLButtonElement
    ).click()
    expect(document.activeElement).toBe(
      el.querySelector('[data-field="compatibility-search"]'),
    )
    respond!({ ok: false, errorMessage: 'Selection is no longer eligible.' })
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
        '[data-ui-action="save-configurator-station-compatibilities"]',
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
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ),
    )
  })

  const deferStationCompatibilitySave = (ok: boolean) => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = {
      ...createState(),
      compatibility: {
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [],
        eligible_variants: [
          {
            exercise_id: 'exercise-2',
            exercise_name: 'Seated Row',
            variant_id: 'variant-2',
            variant_name: 'Cable',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      },
    }
    let respond:
      | ((result: { ok: boolean; errorMessage?: string }) => void)
      | undefined
    const handler = vi.fn((event: Event) => {
      const detail = getCompatibilityAction(event)
      if (detail.action === 'save-configurator-station-compatibilities') {
        respond = detail.respond
      }
    })
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector('[data-variant-id="variant-2"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-station-compatibilities"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      el.querySelector(
        '.configurator-action-dismiss[data-ui-action="dismiss-configurator-station-compatibility-picker"]',
      ),
    ).toHaveProperty('disabled', true)
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    ;(el.querySelector('.secs-picker-backdrop') as HTMLButtonElement).click()
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-configurator-station-compatibility-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).not.toBeNull()
    expect(
      handler.mock.calls.filter(
        (call) =>
          getCompatibilityAction(call[0]).action ===
          'save-configurator-station-compatibilities',
      ),
    ).toHaveLength(1)
    respond!({ ok, errorMessage: 'Selection is no longer eligible.' })
    return el
  }

  it('keeps the compatibility picker pending through every dismissal path until a deferred save resolves (success)', () => {
    const el = deferStationCompatibilitySave(true)
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('keeps the compatibility picker pending through every dismissal path until a deferred save resolves (failure)', () => {
    const el = deferStationCompatibilitySave(false)
    expect(el.textContent).toContain('Selection is no longer eligible.')
    expect(
      el.querySelector(
        '.configurator-action-dismiss[data-ui-action="dismiss-configurator-station-compatibility-picker"]',
      ),
    ).toHaveProperty('disabled', false)
  })

  // @verifies REQ-0958
  it('keeps the summary failure-safe while compatibility data is loading or unavailable', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), isCompatibilityLoading: true }
    expect(el.textContent).toContain('Loading compatible Exercise Variants')
    el.state = {
      ...createState(),
      compatibilityError:
        'Unable to load compatible Exercise Variants right now.',
    }
    expect(el.textContent).toContain(
      'Unable to load compatible Exercise Variants right now.',
    )
    expect(
      el.querySelector(
        '[data-ui-action="open-configurator-station-compatibility-picker"]',
      ),
    ).toBeNull()
  })

  // @verifies REQ-0959, REQ-0960, REQ-0961
  it('gives the Load Profile picker focus, traps Tab, and restores its trigger after Escape', () => {
    const el = document.createElement(
      pbConfiguratorStationEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const trigger = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="open-load-profile-picker"]',
    )!
    trigger.click()
    const search = el.querySelector<HTMLInputElement>(
      '[data-field="load-profile-search"]',
    )!
    expect(document.activeElement).toBe(search)
    const last = el
      .querySelectorAll<HTMLElement>('[role="dialog"] button')
      .item(1)!
    last.focus()
    last.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    )
    expect(document.activeElement).toBe(search)
    search.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      }),
    )
    expect(document.activeElement).toBe(last)
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(document.activeElement).toBe(
      el.querySelector('[data-ui-action="open-load-profile-picker"]'),
    )
  })
})
