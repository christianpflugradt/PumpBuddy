import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbConfiguratorLoadProfilesScreenTag,
  registerPbConfiguratorLoadProfilesScreen,
  type ConfiguratorLoadProfilesScreenState,
} from './pb-configurator-load-profiles-screen'

describe('pb-configurator-load-profiles-screen', () => {
  beforeEach(() => {
    registerPbConfiguratorLoadProfilesScreen()
  })

  const createState = (): ConfiguratorLoadProfilesScreenState => ({
    mode: 'list',
    loadProfiles: [
      {
        id: 'profile-new',
        name: 'Alpha Draft',
        status: 'new',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 0,
      },
      {
        id: 'profile-active',
        name: 'Bravo Active',
        status: 'active',
        definition_kind: 'formula',
        weight_unit: 'LBS',
        station_count: 3,
      },
      {
        id: 'profile-inactive',
        name: 'Charlie Inactive',
        status: 'inactive',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 1,
      },
    ],
    selectedLoadProfile: null,
    isLoading: false,
    errorMessage: null,
  })

  // @verifies REQ-0905
  it('renders compact load profile cards with subdued metadata', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)
    el.state = createState()

    expect(el.textContent ?? '').toContain('Load Profiles')
    expect(el.textContent ?? '').toContain(
      'Define the available weight options for your gym equipment.',
    )
    expect(el.textContent ?? '').toContain('+ New Load Profile')
    expect(el.textContent ?? '').toContain('Alpha Draft')
    expect(el.textContent ?? '').toContain('Draft')
    expect(el.textContent ?? '').toContain('Fixed list · KG · Not used')
    expect(el.textContent ?? '').toContain('Bravo Active')
    expect(el.textContent ?? '').toContain('Formula · LBS · 3 stations')
    expect(
      el.querySelector('.configurator-entity-row-metadata')?.textContent,
    ).not.toContain('|')
    expect(el.textContent ?? '').toContain('Inactive')
    expect(el.querySelectorAll('pb-configurator-status')).toHaveLength(3)
    expect(el.querySelector('[data-role="load-profile-search"]')).toBeTruthy()
    expect(el.querySelector('.configurator-entity-list')).toBeTruthy()
    expect(el.querySelector('.configurator-list-search-input')).toBeTruthy()
    expect(el.querySelector('[data-ui-action="navigate-workout"]')).toBeTruthy()
  })

  // @verifies REQ-0906
  it('filters load profiles by name', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)
    el.state = createState()

    const searchInput = el.querySelector(
      '[data-role="load-profile-search"]',
    ) as HTMLInputElement
    searchInput.value = 'bravo'
    searchInput.dispatchEvent(new Event('input', { bubbles: true }))

    expect(el.textContent ?? '').toContain('Bravo Active')
    expect(el.textContent ?? '').not.toContain('Alpha Draft')
    expect(el.textContent ?? '').not.toContain('Charlie Inactive')
  })

  // @verifies REQ-0911
  it('renders loading, error, and empty list states', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)

    el.state = { ...createState(), loadProfiles: [], isLoading: true }
    expect(el.textContent ?? '').toContain('Loading load profiles...')

    el.state = {
      ...createState(),
      loadProfiles: [],
      errorMessage: 'Unable to load load profiles right now.',
    }
    expect(el.textContent ?? '').toContain(
      'Unable to load load profiles right now.',
    )

    el.state = { ...createState(), loadProfiles: [] }
    expect(el.textContent ?? '').toContain('No load profiles available yet.')
  })

  // @verifies REQ-0912, REQ-0913
  it('emits create and existing-detail actions from the list screen', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const createButton = el.querySelector(
      '[data-ui-action="start-configurator-load-profile-create"]',
    ) as HTMLButtonElement | null
    const detailButton = el.querySelector(
      '[data-load-profile-id="profile-active"]',
    ) as HTMLButtonElement | null

    createButton?.click()
    detailButton?.click()

    expect(handler).toHaveBeenCalledTimes(2)
    expect(handler.mock.calls[0]?.[0].detail).toEqual({
      action: 'start-configurator-load-profile-create',
    })
    expect(handler.mock.calls[1]?.[0].detail).toEqual({
      action: 'open-configurator-load-profile-detail',
      payload: { loadProfileId: 'profile-active' },
    })
  })

  it('renders configurator-internal create and detail destinations with a back action', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    el.state = {
      ...createState(),
      mode: 'create',
    }
    expect(el.textContent ?? '').toContain('New Load Profile')
    const backFromCreate = el.querySelector(
      '[data-ui-action="navigate-back-from-configurator-load-profile-detail"]',
    ) as HTMLButtonElement | null
    backFromCreate?.click()

    el.state = {
      ...createState(),
      mode: 'detail',
      selectedLoadProfile: createState().loadProfiles[1] ?? null,
    }
    expect(el.textContent ?? '').toContain('Bravo Active')
    const backFromDetail = el.querySelector(
      '[data-ui-action="navigate-back-from-configurator-load-profile-detail"]',
    ) as HTMLButtonElement | null
    backFromDetail?.click()

    expect(handler).toHaveBeenCalledTimes(2)
    expect(handler.mock.calls[0]?.[0].detail.action).toBe(
      'navigate-back-from-configurator-load-profile-detail',
    )
    expect(handler.mock.calls[1]?.[0].detail.action).toBe(
      'navigate-back-from-configurator-load-profile-detail',
    )
  })

  it('emits workout return action from the configurator side menu', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const workoutEntry = el.querySelector(
      '[data-ui-action="navigate-workout"]',
    ) as HTMLButtonElement | null
    workoutEntry?.click()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0]?.[0].detail.action).toBe('navigate-workout')
  })
  // @verifies REQ-0903, REQ-0904
  it('maps every row to its lifecycle status and subdues only inactive rows', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)
    el.state = createState()

    expect(
      [...el.querySelectorAll('pb-configurator-status')].map(
        (status) => status.textContent,
      ),
    ).toEqual(['Draft', 'Active', 'Inactive'])
    const subdued = (id: string): boolean | undefined =>
      el
        .querySelector(`[data-load-profile-id="${id}"]`)
        ?.classList.contains('configurator-entity-row--inactive')
    expect(subdued('profile-new')).toBe(false)
    expect(subdued('profile-active')).toBe(false)
    expect(subdued('profile-inactive')).toBe(true)
  })

  // @verifies REQ-0908
  it('tells the user when no load profile matches the search', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)
    el.state = createState()

    const searchInput = el.querySelector<HTMLInputElement>(
      '[data-role="load-profile-search"]',
    )!
    searchInput.value = 'zzz'
    searchInput.dispatchEvent(new Event('input', { bubbles: true }))

    expect(el.textContent ?? '').toContain(
      'No load profiles match your search.',
    )
    expect(el.querySelector('.configurator-entity-row')).toBeNull()
  })

  // @verifies REQ-0919
  it('renders a markup-like load profile name as plain text', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfilesScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfilesScreenState
    }
    document.body.append(el)
    const [first] = createState().loadProfiles
    el.state = {
      ...createState(),
      loadProfiles: [{ ...first!, name: '<img src=x onerror=alert(1)>' }],
    }

    expect(el.querySelector('.configurator-entity-row-name')?.textContent).toBe(
      '<img src=x onerror=alert(1)>',
    )
    expect(el.querySelector('.configurator-entity-list img')).toBeNull()
  })
})
