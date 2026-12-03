import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbConfiguratorGymEditorScreenTag,
  registerPbConfiguratorGymEditorScreen,
  type ConfiguratorGymEditorScreenState,
} from './pb-configurator-gym-editor-screen'

const createState = (
  status: 'new' | 'active' | 'inactive' = 'new',
): ConfiguratorGymEditorScreenState => ({
  mode: 'edit',
  gyms: [
    { id: 'gym-1', name: 'Alpha', status },
    { id: 'gym-2', name: 'Bravo', status: 'new' },
  ],
  detail: {
    id: 'gym-1',
    name: 'Alpha',
    status,
    station_count: 0,
    last_visited_at: null,
    stations: [],
    exercise_groups: [],
  },
  stations: [
    {
      id: 'station-1',
      gym_id: 'gym-1',
      name: 'Cable Tower',
      load_profile: { id: 'profile-1', name: 'Cable Stack', status: 'active' },
      status: 'new',
    },
  ],
  isLoading: false,
  errorMessage: null,
})

describe('pb-configurator-gym-editor-screen', () => {
  beforeEach(() => registerPbConfiguratorGymEditorScreen())

  // @verifies REQ-0934, REQ-0967
  it('reports meaningful create and reverted edit drafts to the shared exit guard', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    el.state = { ...createState(), mode: 'create', detail: null }
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = 'New Gym'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.value = '  '
    input.dispatchEvent(new Event('input', { bubbles: true }))

    el.state = createState()
    const editInput = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    editInput.value = 'Changed'
    editInput.dispatchEvent(new Event('input', { bubbles: true }))
    editInput.value = 'ALPHA'
    editInput.dispatchEvent(new Event('input', { bubbles: true }))

    expect(handler.mock.calls.map((call) => call[0].detail.payload)).toEqual([
      { source: 'configurator-gym-detail', isDirty: true },
      { source: 'configurator-gym-detail', isDirty: false },
      { source: 'configurator-gym-detail', isDirty: true },
      { source: 'configurator-gym-detail', isDirty: false },
    ])
  })

  // @verifies REQ-0924
  it('creates a trimmed Draft Gym with its single name field', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), mode: 'create', detail: null }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = '  New Gym  '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector('[data-ui-action="save-gym"]') as HTMLButtonElement
    ).click()
    expect(el.querySelector('h1')?.textContent).toBe('Gym')
    expect(
      el.querySelector("pb-configurator-header [alt='PumpBuddy banner']"),
    ).not.toBeNull()
    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'save-configurator-gym',
      )?.[0].detail.payload,
    ).toEqual({ mode: 'create', gymId: null, request: { name: 'New Gym' } })
  })

  // @verifies REQ-0921, REQ-0927
  it('shows client name feedback and keeps Draft-only deletion', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = ' bravo '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.textContent).toContain('Name must be unique.')
    expect(el.querySelector('[data-ui-action="delete-gym"]')).toBeTruthy()
    el.state = createState('active')
    expect(el.querySelector('[data-ui-action="delete-gym"]')).toBeNull()
  })

  // @verifies REQ-0920, REQ-0923
  it('exposes its required name field and live validation through the shared contract', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const input = el.querySelector<HTMLInputElement>('#configurator-gym-name')!
    expect(input.classList.contains('configurator-control')).toBe(true)
    expect(input.required).toBe(true)
    expect(input.getAttribute('aria-invalid')).toBe('false')
    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe(
      'configurator-gym-name-error',
    )
    expect(el.querySelector('#configurator-gym-name-error')?.textContent).toBe(
      'Name is required.',
    )
  })

  // @verifies REQ-0929, REQ-0928
  it('confirms deletion only when a Draft Gym has Stations', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    ;(
      el.querySelector('[data-ui-action="delete-gym"]') as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('Delete draft gym?')
    expect(el.textContent).toContain('This will also delete 1 station.')
    expect(handler).not.toHaveBeenCalled()

    ;(
      el.querySelector(
        '[data-ui-action="dismiss-delete-gym-warning"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).not.toContain('Delete draft gym?')
    ;(
      el.querySelector('[data-ui-action="delete-gym"]') as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '.confirm-dialog [data-ui-action="delete-gym"]',
      ) as HTMLButtonElement
    ).click()
    expect(handler.mock.calls[0]?.[0].detail.payload).toEqual({
      gymId: 'gym-1',
    })
  })

  // @verifies REQ-0928
  it('deletes a Draft Gym without Stations immediately', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), stations: [] }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector('[data-ui-action="delete-gym"]') as HTMLButtonElement
    ).click()
    expect(el.textContent).not.toContain('Delete draft gym?')
    expect(handler.mock.calls[0]?.[0].detail.payload).toEqual({
      gymId: 'gym-1',
    })
  })

  // @verifies REQ-0925
  it('keeps the editor open and presents request failures', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState()
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (
        event as CustomEvent<{
          action: string
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }>
      ).detail
      if (detail.action === 'save-configurator-gym') {
        detail.respond?.({ ok: false, errorMessage: 'Name must be unique.' })
      }
    })
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = 'Changed'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector('[data-ui-action="save-gym"]') as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('Name must be unique.')
    expect(el.querySelector('[data-field="name"]')).toBeTruthy()
  })

  // @verifies REQ-0931, REQ-0933
  it('requires confirmation before renaming active and inactive Gyms', () => {
    for (const status of ['active', 'inactive'] as const) {
      const el = document.createElement(
        pbConfiguratorGymEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
      document.body.append(el)
      el.state = createState(status)
      const handler = vi.fn()
      el.addEventListener('pb-ui-action', handler)
      const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
      input.value = 'Renamed'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      ;(
        el.querySelector('[data-ui-action="save-gym"]') as HTMLButtonElement
      ).click()
      expect(el.textContent).toContain('historical workouts')
      expect(
        handler.mock.calls.map((call) => call[0].detail.action),
      ).not.toContain('save-configurator-gym')
      ;(
        el.querySelector('[data-ui-action="save-gym"]') as HTMLButtonElement
      ).click()
      expect(
        handler.mock.calls.find(
          (call) => call[0].detail.action === 'save-configurator-gym',
        )?.[0].detail.payload.request,
      ).toEqual({ name: 'Renamed' })
    }
  })

  // @verifies REQ-0934
  it('does not warn or save for a case-only historical name edit', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState('active')
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = 'ALPHA'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const saveButton = el.querySelector(
      '[data-ui-action="save-gym"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(true)
    expect(el.textContent).not.toContain('historical workouts')
  })

  // @verifies REQ-0945
  it('renders compact Stations and emits contextual create and detail actions', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    expect(el.textContent).toContain('Cable Tower')
    expect(el.textContent).toContain('Cable Stack')
    expect(el.textContent).toContain('Draft')
    expect(
      el.querySelector('pb-configurator-status')?.getAttribute('value'),
    ).toBe('new')
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-station-create"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-configurator-station-detail"]',
      ) as HTMLButtonElement
    ).click()
    expect(handler.mock.calls.map((call) => call[0].detail)).toEqual([
      {
        action: 'start-configurator-station-create',
        payload: { gymId: 'gym-1' },
      },
      {
        action: 'open-configurator-station-detail',
        payload: { gymId: 'gym-1', stationId: 'station-1' },
      },
    ])
  })

  it('uses semantic Configurator roles for footer, nested-add, and destructive confirmation actions', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState()
    expect(
      el
        .querySelector('[data-ui-action="save-gym"]')
        ?.classList.contains('configurator-action-primary'),
    ).toBe(true)
    expect(
      el
        .querySelector('[data-ui-action="delete-gym"]')
        ?.classList.contains('configurator-action-danger'),
    ).toBe(true)
    const newStation = el.querySelector(
      '[data-ui-action="start-configurator-station-create"]',
    )
    expect(newStation?.textContent).toBe('+ New Station')
    expect(
      newStation?.classList.contains('configurator-action-nested-add'),
    ).toBe(true)
    expect(newStation?.classList.contains('action-button')).toBe(false)
    ;(
      el.querySelector('[data-ui-action="delete-gym"]') as HTMLButtonElement
    ).click()
    expect(
      el
        .querySelector('[data-ui-action="dismiss-delete-gym-warning"]')
        ?.classList.contains('configurator-action-dismiss'),
    ).toBe(true)
    expect(
      el
        .querySelector('.confirm-dialog [data-ui-action="delete-gym"]')
        ?.classList.contains('configurator-action-danger'),
    ).toBe(true)
    el.remove()
  })
  // @verifies REQ-0943
  it('keeps unsaved input across a refresh of the same Gym and resets for another Gym', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = 'Typed name'
    input.dispatchEvent(new Event('input', { bubbles: true }))

    el.state = createState()
    expect(
      el.querySelector<HTMLInputElement>('[data-field="name"]')!.value,
    ).toBe('Typed name')

    const other = createState()
    el.state = {
      ...other,
      detail: { ...other.detail!, id: 'gym-2', name: 'Bravo' },
    }
    expect(
      el.querySelector<HTMLInputElement>('[data-field="name"]')!.value,
    ).toBe('Bravo')
  })

  // @verifies REQ-0944
  it('replaces the form with a loading, error, or not-found message', () => {
    const el = document.createElement(
      pbConfiguratorGymEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
    document.body.append(el)

    el.state = { ...createState(), isLoading: true }
    expect(el.querySelector('[role=status]')?.textContent).toBe(
      'Loading gym detail...',
    )
    expect(el.querySelector('[data-field="name"]')).toBeNull()

    el.state = { ...createState(), errorMessage: 'Unable to load the gym.' }
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Unable to load the gym.',
    )

    el.state = { ...createState(), detail: null }
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Unable to find that Gym right now.',
    )
  })
})
