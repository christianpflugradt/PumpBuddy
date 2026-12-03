import { requireFixtureValue } from '../test-support/fixtures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  pbHistoryScreenTag,
  registerPbHistoryScreen,
  type HistoryScreenState,
} from './pb-history-screen'

describe('pb-history-screen', () => {
  const originalTimeZone = process.env.TZ

  beforeEach(() => {
    process.env.TZ = originalTimeZone
    registerPbHistoryScreen()
  })

  afterEach(() => {
    process.env.TZ = originalTimeZone
  })

  const createState = (): HistoryScreenState => ({
    workouts: [
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
      {
        id: 'workout-2',
        training_plan_name: 'Push Day',
        started_at: '2026-03-15T08:00:00.000Z',
        completed_at: '2026-03-15T08:40:00.000Z',
        gym_name: 'Northside',
        duration_minutes: 40,
      },
      {
        id: 'workout-3',
        training_plan_name: 'Mobility',
        started_at: '2026-04-10T07:00:00.000Z',
        completed_at: '2026-04-10T07:35:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 35,
      },
    ],
    isLoading: false,
    errorMessage: null,
    restoreWorkoutId: null,
  })

  // @verifies REQ-0801, REQ-0802, REQ-0804
  it('renders grouped history rows with required metadata and chevrons', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = createState()

    const monthLabels = Array.from(
      el.querySelectorAll('.history-month-label'),
    ).map((node) => node.textContent?.trim() ?? '')
    expect(monthLabels).toEqual(['April 2026', 'March 2026'])

    const aprilRows = Array.from(
      el.querySelectorAll(
        '.history-month-section:first-of-type .history-workout-row-title',
      ),
    ).map((node) => node.textContent?.replace(/\s+/gu, ' ').trim() ?? '')
    expect(aprilRows).toEqual(['Leg Day · 45 min', 'Mobility · 35 min'])

    const firstTitle = el
      .querySelector('.history-workout-row-title')
      ?.textContent?.replace(/\s+/gu, ' ')
      .trim()
    expect(firstTitle).toBe('Leg Day · 45 min')

    const firstMetadata = el
      .querySelector('.history-workout-row-meta')
      ?.textContent?.replace(/\s+/gu, ' ')
      .trim()
    expect(firstMetadata).toBe('Fri, Apr 17 · Downtown')

    const chevrons = el.querySelectorAll('.history-workout-chevron')
    expect(chevrons).toHaveLength(3)
    expect(
      Array.from(chevrons).every((node) =>
        (node.textContent ?? '').includes('›'),
      ),
    ).toBe(true)
  })

  // @verifies REQ-0803
  it('groups month labels by local timezone instead of UTC', () => {
    process.env.TZ = 'Asia/Dubai'

    const localMonthBoundaryWorkout = new Date(2026, 4, 1, 0, 30, 0)
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'workout-boundary',
          training_plan_name: 'Late Session',
          started_at: localMonthBoundaryWorkout.toISOString(),
          completed_at: localMonthBoundaryWorkout.toISOString(),
          gym_name: 'Downtown',
          duration_minutes: 30,
        },
      ],
      isLoading: false,
      errorMessage: null,
      restoreWorkoutId: null,
    }

    const monthLabels = Array.from(
      el.querySelectorAll('.history-month-label'),
    ).map((node) => node.textContent?.trim() ?? '')
    expect(monthLabels).toEqual(['May 2026'])

    const firstMetadata = el
      .querySelector('.history-workout-row-meta')
      ?.textContent?.replace(/\s+/gu, ' ')
      .trim()
    expect(firstMetadata).toBe('Fri, May 1 · Downtown')
  })

  // @verifies REQ-0807
  it('renders loading status when history is loading', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [],
      isLoading: true,
      errorMessage: null,
      restoreWorkoutId: null,
    }

    expect(el.textContent ?? '').toContain('Loading workout history...')
  })

  // @verifies REQ-0807
  it('renders error message when loading history fails', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [],
      isLoading: false,
      errorMessage: 'Unable to load workout history right now.',
      restoreWorkoutId: null,
    }

    expect(el.textContent ?? '').toContain(
      'Unable to load workout history right now.',
    )
  })

  it('emits side menu actions including Gyms placement', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const workoutEntry = el.querySelector(
      '[data-ui-action="navigate-workout"]',
    ) as HTMLButtonElement
    const progressEntry = el.querySelector(
      '[data-ui-action="navigate-progress"]',
    ) as HTMLButtonElement
    const exercisesEntry = el.querySelector(
      '[data-ui-action="navigate-exercises"]',
    ) as HTMLButtonElement
    const gymsEntry = el.querySelector(
      '[data-ui-action="navigate-gyms"]',
    ) as HTMLButtonElement
    const historyEntry = el.querySelector(
      '[data-ui-action="close-side-menu"]',
    ) as HTMLButtonElement
    const settingsEntry = el.querySelector(
      '[data-ui-action="navigate-settings"]',
    ) as HTMLButtonElement
    const aboutEntry = el.querySelector(
      '[data-ui-action="navigate-about"]',
    ) as HTMLButtonElement
    expect(workoutEntry).toBeTruthy()
    expect(progressEntry).toBeTruthy()
    expect(exercisesEntry).toBeTruthy()
    expect(gymsEntry).toBeTruthy()
    expect(historyEntry).toBeTruthy()
    expect(settingsEntry).toBeTruthy()
    expect(aboutEntry).toBeTruthy()
    expect(
      workoutEntry.compareDocumentPosition(progressEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      progressEntry.compareDocumentPosition(historyEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      historyEntry.compareDocumentPosition(exercisesEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      exercisesEntry.compareDocumentPosition(gymsEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      gymsEntry.compareDocumentPosition(settingsEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    workoutEntry.click()
    progressEntry.click()
    gymsEntry.click()
    settingsEntry.click()
    aboutEntry.click()

    expect(handler).toHaveBeenCalledTimes(5)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail.action).toBe(
      'navigate-workout',
    )
    expect(requireFixtureValue(handler.mock.calls[1])[0].detail.action).toBe(
      'navigate-progress',
    )
    expect(requireFixtureValue(handler.mock.calls[2])[0].detail.action).toBe(
      'navigate-gyms',
    )
    expect(requireFixtureValue(handler.mock.calls[3])[0].detail.action).toBe(
      'navigate-settings',
    )
    expect(requireFixtureValue(handler.mock.calls[4])[0].detail.action).toBe(
      'navigate-about',
    )
  })

  // @verifies REQ-0806
  it('emits row-open action with selected workout id when a history row is clicked', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const historyRow = el.querySelector(
      '.history-workout-row',
    ) as HTMLButtonElement
    expect(historyRow).toBeTruthy()

    historyRow.click()
    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail).toEqual({
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-1' },
    })
  })

  // @verifies REQ-0808
  it('restores focus to anchored workout row and emits completion action', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = createState()

    const scrollIntoViewSpy = vi.fn()
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = scrollIntoViewSpy

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    try {
      el.state = {
        ...createState(),
        restoreWorkoutId: 'workout-2',
      }

      expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
      expect(handler).toHaveBeenCalledWith(
        expect.objectContaining({
          detail: {
            action: 'history-restore-complete',
            payload: {
              workoutId: 'workout-2',
              restored: true,
            },
          },
        }),
      )
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView
    }
  })

  it('defines history row typography hierarchy with stronger title and muted metadata', () => {
    const stylesPathCandidates = [
      resolve(process.cwd(), 'src/styles.scss'),
      resolve(process.cwd(), 'renderer/src/styles.scss'),
    ]
    const stylesPath = stylesPathCandidates.find((candidate) => {
      try {
        readFileSync(candidate, 'utf8')
        return true
      } catch {
        return false
      }
    })
    expect(stylesPath).toBeTruthy()

    const styles = readFileSync(stylesPath as string, 'utf8')

    expect(styles).toMatch(
      /\.history-workout-row-title\s*\{[\s\S]*?font-size:\s*calc\(var\(--font-size-body\) \+ 0\.03rem\);/u,
    )
    expect(styles).toMatch(
      /\.history-workout-row-title\s*\{[\s\S]*?font-weight:\s*730;/u,
    )
    expect(styles).toMatch(
      /\.history-workout-row-meta\s*\{[\s\S]*?color:\s*color-mix\(in srgb, var\(--text-secondary\) 90%, var\(--text-muted\) 10%\);/u,
    )
    expect(styles).toMatch(
      /\.history-workout-row-meta\s*\{[\s\S]*?font-size:\s*calc\(var\(--font-size-body\) - 0\.1rem\);/u,
    )
    expect(styles).toMatch(
      /\.history-workout-row-meta\s*\{[\s\S]*?font-weight:\s*500;/u,
    )
  })

  // @verifies REQ-0805
  it('renders fallbacks for missing gym, date and duration values', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = {
      workouts: [
        {
          id: 'w-no-gym',
          training_plan_name: 'Leg Day',
          started_at: new Date(2026, 3, 17, 10, 0, 0).toISOString(),
          completed_at: null,
          gym_name: null,
          duration_minutes: 0.4,
        },
        {
          id: 'w-no-date',
          training_plan_name: 'Mobility',
          started_at: null,
          completed_at: null,
          gym_name: 'Downtown',
          duration_minutes: 0,
        },
      ],
      isLoading: false,
      errorMessage: null,
      restoreWorkoutId: null,
    }

    const normalize = (node: Element): string =>
      node.textContent?.replace(/\s+/gu, ' ').trim() ?? ''
    expect(
      Array.from(el.querySelectorAll('.history-month-label')).map(normalize),
    ).toEqual(['April 2026', 'Unknown month'])
    expect(
      Array.from(el.querySelectorAll('.history-workout-row-title')).map(
        normalize,
      ),
    ).toEqual(['Leg Day · 1 min', 'Mobility · 0 min'])
    expect(
      Array.from(el.querySelectorAll('.history-workout-row-meta')).map(
        normalize,
      ),
    ).toEqual(['Fri, Apr 17 · No gym', 'Unknown date · Downtown'])
  })

  // @verifies REQ-0807
  it('renders an empty message when no completed workouts exist', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = { ...createState(), workouts: [] }

    expect(el.textContent ?? '').toContain('No completed workouts yet.')
    expect(el.querySelector('.history-workout-row')).toBeNull()
  })

  // @verifies REQ-0809
  it('reports an unsuccessful restore when the anchored workout row is missing', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    el.state = { ...createState(), restoreWorkoutId: 'missing-workout' }

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: {
          action: 'history-restore-complete',
          payload: { workoutId: 'missing-workout', restored: false },
        },
      }),
    )
  })

  // @verifies REQ-0809
  it('waits for loading to finish before restoring the anchored workout row', () => {
    const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
      state: HistoryScreenState
    }
    document.body.append(el)
    el.state = createState()

    const scrollIntoViewSpy = vi.fn()
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = scrollIntoViewSpy
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    try {
      el.state = {
        ...createState(),
        isLoading: true,
        restoreWorkoutId: 'workout-2',
      }
      expect(handler).not.toHaveBeenCalled()

      el.state = { ...createState(), restoreWorkoutId: 'workout-2' }
      expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
      expect(handler).toHaveBeenCalledTimes(1)
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView
    }
  })
})
