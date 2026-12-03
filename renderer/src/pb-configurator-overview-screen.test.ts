import { requireFixtureValue } from '../test-support/fixtures'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbConfiguratorOverviewScreenTag,
  registerPbConfiguratorOverviewScreen,
  type ConfiguratorOverviewScreenState,
} from './pb-configurator-overview-screen'

describe('pb-configurator-overview-screen', () => {
  beforeEach(() => registerPbConfiguratorOverviewScreen())

  // @verifies REQ-0914
  it('renders the compact inventory as navigable rows', () => {
    const el = document.createElement(
      pbConfiguratorOverviewScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorOverviewScreenState
    }
    document.body.append(el)
    el.state = {
      counts: {
        loadProfiles: 8,
        gyms: 4,
        stations: 23,
        exercises: 37,
        exerciseVariants: 45,
        trainingPlans: 6,
      },
      isLoading: false,
      errorMessage: null,
    }

    expect(el.querySelector('h1')?.textContent).toBe('Configurator')
    expect(el.textContent).toContain(
      'Manage the building blocks of your workout setup.',
    )
    expect(
      el.querySelector("pb-configurator-header [alt='PumpBuddy banner']"),
    ).not.toBeNull()
    const rows = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.configurator-overview-row'),
    )
    expect(rows.map((row) => row.textContent?.trim())).toEqual([
      'Load Profiles8›',
      'Exercises37›',
      'Exercise Variants45›',
      'Training Plans6›',
      'Gyms4›',
      'Stations23›',
    ])
    expect(rows.map((row) => row.dataset.uiAction)).toEqual([
      'navigate-configurator-load-profiles',
      'navigate-configurator-exercises',
      'navigate-configurator-exercises',
      'navigate-configurator-training-plans',
      'navigate-configurator-gyms',
      'navigate-configurator-gyms',
    ])
    expect(
      el.querySelector('.configurator-overview-configure-button')?.textContent,
    ).toBe('Configure')
  })

  // @verifies REQ-0915
  it('emits the selected row navigation action', () => {
    const el = document.createElement(
      pbConfiguratorOverviewScreenTag,
    ) as HTMLElement & { state: ConfiguratorOverviewScreenState }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    document.body.append(el)

    const rows = el.querySelectorAll<HTMLButtonElement>(
      '.configurator-overview-row',
    )
    requireFixtureValue(rows[3]).click()

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: { action: 'navigate-configurator-training-plans' },
      }),
    )
  })

  // @verifies REQ-0916
  it('opens the existing Configurator side menu from Configure', () => {
    const el = document.createElement(
      pbConfiguratorOverviewScreenTag,
    ) as HTMLElement & { state: ConfiguratorOverviewScreenState }
    document.body.append(el)

    ;(
      el.querySelector(
        '.configurator-overview-configure-button',
      ) as HTMLButtonElement
    ).click()

    expect(
      el
        .querySelector('pb-side-menu [data-ui-action="toggle-side-menu"]')
        ?.getAttribute('aria-expanded'),
    ).toBe('true')
  })
  // @verifies REQ-0917
  it('shows a loading status or the load error above the inventory', () => {
    const el = document.createElement(
      pbConfiguratorOverviewScreenTag,
    ) as HTMLElement & { state: ConfiguratorOverviewScreenState }
    document.body.append(el)
    const counts = {
      loadProfiles: 0,
      gyms: 0,
      stations: 0,
      exercises: 0,
      exerciseVariants: 0,
      trainingPlans: 0,
    }

    el.state = { counts, isLoading: true, errorMessage: null }
    expect(el.querySelector('[role=status]')?.textContent).toBe(
      'Loading configurator overview...',
    )

    el.state = {
      counts,
      isLoading: false,
      errorMessage: 'Unable to load the overview.',
    }
    expect(el.querySelector('[role=alert]')?.textContent).toBe(
      'Unable to load the overview.',
    )
    expect(el.querySelector('[role=status]')).toBeNull()
  })
})
