import { requireFixtureValue } from '../test-support/fixtures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbGymDetailScreenTag,
  registerPbGymDetailScreen,
  type GymDetailScreenState,
} from './pb-gym-detail-screen'

describe('pb-gym-detail-screen', () => {
  beforeEach(() => {
    registerPbGymDetailScreen()
  })

  afterEach(() => {
    document.body.replaceChildren()
  })

  const createState = (): GymDetailScreenState => ({
    gymId: 'gym-1',
    activeSheet: 'stations',
    isLoading: false,
    errorMessage: null,
    stationChooser: null,
    detail: {
      status: 'active',
      id: 'gym-1',
      name: 'Downtown',
      station_count: 2,
      last_visited_at: null,
      stations: [
        {
          id: 'station-b',
          name: 'Z Rack',
          load_profile_name: 'Barbell',
          suitable_variant_count: 6,
        },
        {
          id: 'station-a',
          name: 'A Cable',
          load_profile_name: 'Cable Stack',
          suitable_variant_count: 1,
        },
      ],
      exercise_groups: [
        {
          exercise_id: 'exercise-2',
          exercise_name: 'Squat',
          variants: [
            {
              variant_id: 'variant-multi',
              variant_name: 'Back Squat',
              requires_station: true,
              station_availability: 'MULTI_STATION',
              repetition_kind: 'REPS',
              load_input_mode: 'TOTAL',
              set_tracking_mode: 'BILATERAL',
              station_options: [
                { station_id: 'station-b', station_name: 'Z Rack' },
                { station_id: 'station-a', station_name: 'A Cable' },
              ],
            },
            {
              variant_id: 'variant-single',
              variant_name: 'Front Squat',
              requires_station: true,
              station_availability: 'SINGLE_STATION',
              repetition_kind: 'REPS',
              load_input_mode: 'TOTAL',
              set_tracking_mode: 'BILATERAL',
              station_options: [
                { station_id: 'station-b', station_name: 'Z Rack' },
              ],
            },
          ],
        },
        {
          exercise_id: 'exercise-1',
          exercise_name: 'Pushup',
          variants: [
            {
              variant_id: 'variant-stationless',
              variant_name: 'Pushup',
              requires_station: false,
              station_availability: 'STATIONLESS',
              repetition_kind: 'REPS',
              load_input_mode: 'TOTAL',
              set_tracking_mode: 'BILATERAL',
              station_options: [],
            },
          ],
        },
      ],
    },
  })

  // @verifies REQ-0862, REQ-0863
  it('opens with Stations selected and lists stations alphabetically', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)

    el.state = createState()

    const stationsTab = el.querySelector(
      '[data-sheet="stations"]',
    ) as HTMLButtonElement
    const exercisesTab = el.querySelector(
      '[data-sheet="exercises"]',
    ) as HTMLButtonElement
    const firstStation = el.querySelector(
      '[data-station-id="station-a"]',
    ) as HTMLButtonElement
    const secondStation = el.querySelector(
      '[data-station-id="station-b"]',
    ) as HTMLButtonElement
    expect(stationsTab.getAttribute('aria-pressed')).toBe('true')
    expect(exercisesTab.getAttribute('aria-pressed')).toBe('false')
    expect(el.textContent ?? '').toContain('A Cable')
    expect(el.textContent ?? '').toContain('Z Rack')
    expect(
      firstStation.compareDocumentPosition(secondStation) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  // @verifies REQ-0862, REQ-0864
  it('emits sheet and station navigation actions', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const exercisesTab = el.querySelector(
      '[data-sheet="exercises"]',
    ) as HTMLButtonElement
    exercisesTab.click()

    const stationRow = el.querySelector(
      '[data-station-id="station-a"]',
    ) as HTMLButtonElement
    stationRow.click()

    expect(handler).toHaveBeenCalledTimes(2)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'switch-gym-detail-sheet',
      payload: { sheet: 'exercises' },
    })
    expect(requireFixtureValue(handler.mock.calls[1])[0].detail).toEqual({
      action: 'open-station-detail',
      payload: { stationId: 'station-a' },
    })
  })

  // @verifies REQ-0866, REQ-0867
  it('renders exercise variants with station metadata and emits variant action', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)
    el.state = { ...createState(), activeSheet: 'exercises' }

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const stationlessRow = el.querySelector(
      '[data-variant-id="variant-stationless"]',
    ) as HTMLButtonElement
    const multiRow = el.querySelector(
      '[data-variant-id="variant-multi"]',
    ) as HTMLButtonElement
    const singleRow = el.querySelector(
      '[data-variant-id="variant-single"]',
    ) as HTMLButtonElement
    const multiIcon = multiRow.querySelector('[data-icon="dropdown"]')
    const singleIcon = singleRow.querySelector('[data-icon="link"]')
    expect(el.textContent ?? '').toContain('Stationless')
    expect(el.textContent ?? '').toContain('1 station')
    expect(el.textContent ?? '').toContain('2 stations')
    expect(
      stationlessRow.compareDocumentPosition(multiRow) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      multiIcon?.closest('.gym-detail-variant-meta-line')?.textContent ?? '',
    ).toContain('2 stations')
    expect(
      singleIcon?.closest('.gym-detail-variant-meta-line')?.textContent ?? '',
    ).toContain('1 station')

    stationlessRow.click()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'open-gym-variant',
      payload: { variantId: 'variant-stationless' },
    })
  })

  // @verifies REQ-0868
  it('renders station chooser as a popup list and emits selection actions', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      activeSheet: 'exercises',
      stationChooser: {
        variantId: 'variant-multi',
        exerciseName: 'Squat',
        variantName: 'Back Squat',
        stationOptions: [
          { station_id: 'station-b', station_name: 'Z Rack' },
          { station_id: 'station-a', station_name: 'A Cable' },
        ],
      },
    }

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const chooser = el.querySelector('.gym-station-chooser')
    const options = Array.from(
      el.querySelectorAll('.gym-station-chooser-option'),
    ) as HTMLButtonElement[]
    const optionLabels = options.map(
      (option) => option.textContent?.trim() ?? '',
    )
    expect(chooser).toBeTruthy()
    expect(el.querySelector('.gym-station-chooser-select')).toBeNull()
    expect(el.textContent ?? '').not.toContain('Choose a station')
    expect(
      el.querySelector('[data-ui-action="dismiss-gym-station-chooser"]'),
    ).toBeNull()
    expect(optionLabels).toEqual(['A Cable', 'Z Rack'])

    options[0]!.click()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'choose-gym-variant-station',
      payload: { stationId: 'station-a' },
    })
  })

  // @verifies REQ-0869
  it('dismisses the chooser on outside pointerdown when state is set before connection', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    el.state = {
      ...createState(),
      activeSheet: 'exercises',
      stationChooser: {
        variantId: 'variant-multi',
        exerciseName: 'Squat',
        variantName: 'Back Squat',
        stationOptions: [
          { station_id: 'station-b', station_name: 'Z Rack' },
          { station_id: 'station-a', station_name: 'A Cable' },
        ],
      },
    }
    document.body.append(el)

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    document.body.dispatchEvent(
      new Event('pointerdown', { bubbles: true, composed: true }),
    )

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'dismiss-gym-station-chooser',
    })
  })

  // @verifies REQ-0863
  it('lists stations with load profile and suitable variant counts', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)
    el.state = createState()

    const meta = (stationId: string): string =>
      el
        .querySelector(
          `[data-station-id="${stationId}"] .history-workout-row-meta`,
        )
        ?.textContent?.replace(/\s+/gu, ' ')
        .trim() ?? ''
    expect(meta('station-a')).toBe('Cable Stack · 1 variant')
    expect(meta('station-b')).toBe('Barbell · 6 variants')
  })

  // @verifies REQ-0865
  it('sorts exercise groups and their variants by name', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)
    el.state = { ...createState(), activeSheet: 'exercises' }

    expect(
      Array.from(el.querySelectorAll('.workout-detail-exercise-name')).map(
        (node) => node.textContent?.trim(),
      ),
    ).toEqual(['Pushup', 'Squat'])
    expect(
      Array.from(el.querySelectorAll('.gym-detail-variant-title')).map((node) =>
        node.textContent?.trim(),
      ),
    ).toEqual(['Pushup', 'Back Squat', 'Front Squat'])
  })

  // @verifies REQ-0869
  it('dismisses the chooser when Escape is pressed', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      activeSheet: 'exercises',
      stationChooser: {
        variantId: 'variant-multi',
        exerciseName: 'Squat',
        variantName: 'Back Squat',
        stationOptions: [{ station_id: 'station-a', station_name: 'A Cable' }],
      },
    }

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'dismiss-gym-station-chooser',
    })
  })

  // @verifies REQ-0870, REQ-0871
  it('renders loading, error and empty states and emits back navigation', () => {
    const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
      state: GymDetailScreenState
    }
    document.body.append(el)
    const state = createState()

    el.state = { ...state, detail: null, isLoading: true }
    expect(el.textContent ?? '').toContain('Loading gym detail...')

    el.state = { ...state, detail: null, errorMessage: 'Unable to load gym.' }
    expect(el.textContent ?? '').toContain('Unable to load gym.')

    el.state = { ...state, detail: { ...state.detail!, stations: [] } }
    expect(el.textContent ?? '').toContain('No stations available yet.')

    el.state = {
      ...state,
      activeSheet: 'exercises',
      detail: { ...state.detail!, exercise_groups: [] },
    }
    expect(el.textContent ?? '').toContain('No exercises available yet.')

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const back = el.querySelector(
      '[data-ui-action="navigate-gyms"]',
    ) as HTMLButtonElement
    expect(back.getAttribute('aria-label')).toBe('Back to gyms')
    back.click()
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'navigate-gyms',
    })
  })
})
