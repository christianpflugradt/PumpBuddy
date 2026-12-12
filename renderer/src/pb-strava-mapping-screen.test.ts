import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbStravaMappingScreenTag,
  registerPbStravaMappingScreen,
} from './pb-strava-mapping-screen'
import type { StravaMappingApi } from './strava-api'
import type {
  StravaExerciseMapping,
  StravaExerciseMappingVariant,
} from './workout-contract'

type Element = HTMLElement & { api: StravaMappingApi }

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const variant = (
  overrides: Partial<StravaExerciseMappingVariant> = {},
): StravaExerciseMappingVariant => ({
  id: 'v1',
  name: 'Wide grip',
  status: 'active',
  source: 'INHERITED',
  effective_type: 'TRICEPS_PRESSDOWN',
  ...overrides,
})

const mappings = (): StravaExerciseMapping[] => [
  {
    id: 'e2',
    name: 'Squat',
    status: 'active',
    source: 'AUTOMATIC',
    automatic_type: 'SQUAT',
    effective_type: 'SQUAT',
    variants: [],
  },
  {
    id: 'e1',
    name: 'Triceps Pressdown',
    status: 'active',
    source: 'AUTOMATIC',
    effective_type: 'TRICEPS_PRESSDOWN',
    variants: [
      variant(),
      { id: 'v0', name: 'Close', status: 'active', source: 'NONE' },
    ],
  },
]

const types = [
  { key: 'TRICEPS_PRESSDOWN', label: 'Triceps Pressdown' },
  { key: 'CABLE_TRICEPS_PUSHDOWN', label: 'Cable Triceps Pushdown' },
  { key: 'SQUAT', label: 'Squat' },
]

const createApi = (): {
  [K in keyof StravaMappingApi]: ReturnType<typeof vi.fn>
} & StravaMappingApi =>
  ({
    loadMappings: vi.fn(async () => ({
      kind: 'ready' as const,
      mappings: mappings(),
    })),
    loadTypes: vi.fn(async () => ({ kind: 'ready' as const, types })),
    setType: vi.fn(async () => ({
      ok: true as const,
      exercise: {
        ...(mappings()[1] as StravaExerciseMapping),
        source: 'MANUAL' as const,
        manual_type: 'CABLE_TRICEPS_PUSHDOWN',
        effective_type: 'CABLE_TRICEPS_PUSHDOWN',
      },
    })),
    resetType: vi.fn(async () => ({
      ok: true as const,
      exercise: mappings()[1] as StravaExerciseMapping,
    })),
  }) as never

const mount = async (api: StravaMappingApi): Promise<Element> => {
  const el = document.createElement(pbStravaMappingScreenTag) as Element
  el.api = api
  document.body.append(el)
  await flush()
  return el
}

const click = async (el: HTMLElement, selector: string): Promise<void> => {
  const target = el.querySelector<HTMLElement>(selector)
  expect(target, selector).not.toBeNull()
  target?.click()
  await flush()
}

const rows = (el: HTMLElement): string[] =>
  [...el.querySelectorAll('.settings-strava-mapping-row')].map((row) =>
    (row.textContent ?? '').replace(/\s+/gu, ' ').trim(),
  )

const options = (el: HTMLElement): string[] =>
  [...el.querySelectorAll('.settings-strava-mapping-option')].map((option) =>
    (option.textContent ?? '').trim(),
  )

describe('pb-strava-mapping-screen', () => {
  beforeEach(() => {
    registerPbStravaMappingScreen()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  // @verifies REQ-1149
  it('lists groups with unmapped entries first and labels type and source', async () => {
    const el = await mount(createApi())

    expect(rows(el)).toEqual([
      'Triceps Pressdown Triceps Pressdown · Automatic',
      'Close Not mapped',
      'Wide grip Triceps Pressdown · From exercise',
      'Squat Squat · Automatic',
    ])
  })

  // @verifies REQ-1149
  it('states a disabled feature and offers a retry after a load error', async () => {
    const disabled = createApi()
    disabled.loadMappings.mockResolvedValue({ kind: 'disabled' })
    expect((await mount(disabled)).textContent).toContain('not enabled')
    document.body.innerHTML = ''

    const failing = createApi()
    failing.loadTypes.mockResolvedValueOnce({
      kind: 'error',
      errorMessage: 'down',
    })
    const el = await mount(failing)
    expect(el.textContent).toContain('down')
    await click(el, '[data-mapping-action="retry-load"]')
    expect(rows(el)).toHaveLength(4)
  })

  // @verifies REQ-1150
  it('opens the picker with suggestions from the name of the row', async () => {
    const el = await mount(createApi())

    await click(el, '[data-mapping-target="exercise:e1"]')

    expect(options(el)).toEqual(['Triceps Pressdown', 'Cable Triceps Pushdown'])
    expect(el.querySelector('[data-mapping-input="search"]')).toBeNull()
  })

  // @verifies REQ-1151
  it('switches to the advanced search over the whole label', async () => {
    const el = await mount(createApi())
    await click(el, '[data-mapping-target="exercise:e1"]')
    await click(el, '[data-mapping-action="show-advanced"]')

    expect(options(el)).toEqual([])
    const input = el.querySelector<HTMLInputElement>(
      '[data-mapping-input="search"]',
    ) as HTMLInputElement
    input.value = 'cable_tri'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(options(el)).toEqual(['Cable Triceps Pushdown'])
    input.value = 'zzz'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.textContent).toContain('No exercise types found.')

    await click(el, '[data-mapping-action="show-suggestions"]')
    expect(options(el)).toHaveLength(2)
  })

  // @verifies REQ-1152
  it('saves a picked type at once and shows it as manual', async () => {
    const api = createApi()
    const el = await mount(api)
    await click(el, '[data-mapping-target="exercise:e1"]')

    await click(el, '[data-mapping-type="CABLE_TRICEPS_PUSHDOWN"]')

    expect(api.setType).toHaveBeenCalledWith(
      { kind: 'exercise', id: 'e1' },
      'CABLE_TRICEPS_PUSHDOWN',
    )
    expect(el.querySelector('.settings-strava-mapping-picker')).toBeNull()
    expect(rows(el)[0]).toBe(
      'Triceps Pressdown Cable Triceps Pushdown · Manual',
    )
  })

  // @verifies REQ-1152
  it('saves a variant and replaces only that variant', async () => {
    const api = createApi()
    api.setType.mockResolvedValue({
      ok: true,
      variant: variant({
        source: 'MANUAL',
        manual_type: 'SQUAT',
        effective_type: 'SQUAT',
      }),
    })
    const el = await mount(api)
    await click(el, '[data-mapping-target="variant:v1"]')
    await click(el, '[data-mapping-action="show-advanced"]')
    const input = el.querySelector<HTMLInputElement>(
      '[data-mapping-input="search"]',
    ) as HTMLInputElement
    input.value = 'squat'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await click(el, '[data-mapping-type="SQUAT"]')

    expect(api.setType).toHaveBeenCalledWith(
      { kind: 'variant', id: 'v1' },
      'SQUAT',
    )
    expect(rows(el)).toContain('Wide grip Squat · Manual')
    expect(rows(el)).toContain('Close Not mapped')
  })

  // @verifies REQ-1152
  it('offers a reset only for manual entries and returns to the automatic type', async () => {
    const api = createApi()
    const el = await mount(api)
    await click(el, '[data-mapping-target="exercise:e1"]')
    expect(el.querySelector('[data-mapping-action="reset-type"]')).toBeNull()
    await click(el, '[data-mapping-action="close-picker"]')

    api.loadMappings.mockResolvedValue({
      kind: 'ready',
      mappings: [
        {
          ...(mappings()[1] as StravaExerciseMapping),
          source: 'MANUAL',
          manual_type: 'SQUAT',
        },
      ],
    })
    el.remove()
    const manual = await mount(api)
    await click(manual, '[data-mapping-target="exercise:e1"]')
    await click(manual, '[data-mapping-action="reset-type"]')

    expect(api.resetType).toHaveBeenCalledWith({ kind: 'exercise', id: 'e1' })
    expect(rows(manual)[0]).toBe(
      'Triceps Pressdown Triceps Pressdown · Automatic',
    )
  })

  // @verifies REQ-1152
  it('keeps the picker open and shows the error when saving fails', async () => {
    const api = createApi()
    api.setType.mockResolvedValue({ ok: false, errorMessage: 'No luck' })
    const el = await mount(api)
    await click(el, '[data-mapping-target="exercise:e1"]')

    await click(el, '[data-mapping-type="TRICEPS_PRESSDOWN"]')

    expect(el.querySelector('.settings-strava-mapping-picker')).not.toBeNull()
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('No luck')
    await click(el, '[data-mapping-action="close-picker"]')
    expect(rows(el)).toHaveLength(4)
  })

  // @verifies REQ-1153
  it('asks the shell to go back to the settings', async () => {
    const el = await mount(createApi())
    const listener = vi.fn()
    el.addEventListener('pb-ui-action', listener)

    await click(el, '[data-ui-action="navigate-settings"]')

    expect(listener.mock.calls[0]?.[0].detail.action).toBe('navigate-settings')
  })
})
