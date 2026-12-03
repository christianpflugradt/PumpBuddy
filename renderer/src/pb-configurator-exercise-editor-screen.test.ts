import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbConfiguratorExerciseEditorScreenTag,
  registerPbConfiguratorExerciseEditorScreen,
  type ConfiguratorExerciseEditorScreenState,
} from './pb-configurator-exercise-editor-screen'

const createState = (
  status: 'new' | 'active' | 'inactive' = 'new',
): ConfiguratorExerciseEditorScreenState => ({
  variants: [],
  mode: 'edit',
  exercises: [
    { id: 'exercise-1', name: 'Barbell Squat', status, variant_count: 0 },
    { id: 'exercise-2', name: 'Bench Press', status: 'new', variant_count: 2 },
  ],
  detail: { id: 'exercise-1', name: 'Barbell Squat', status, variant_count: 0 },
  isLoading: false,
  errorMessage: null,
})

describe('pb-configurator-exercise-editor-screen', () => {
  beforeEach(() => registerPbConfiguratorExerciseEditorScreen())

  // @verifies REQ-0934, REQ-0967
  it('reports meaningful create and reverted edit drafts to the shared exit guard', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    el.state = { ...createState(), mode: 'create', detail: null }
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = 'Deadlift'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.value = '  '
    input.dispatchEvent(new Event('input', { bubbles: true }))

    el.state = createState()
    const editInput = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    editInput.value = 'Changed Squat'
    editInput.dispatchEvent(new Event('input', { bubbles: true }))
    editInput.value = 'BARBELL SQUAT'
    editInput.dispatchEvent(new Event('input', { bubbles: true }))

    expect(handler.mock.calls.map((call) => call[0].detail.payload)).toEqual([
      { source: 'configurator-exercise-detail', isDirty: true },
      { source: 'configurator-exercise-detail', isDirty: false },
      { source: 'configurator-exercise-detail', isDirty: true },
      { source: 'configurator-exercise-detail', isDirty: false },
    ])
  })

  // @verifies REQ-0924
  it('creates a trimmed Draft Exercise and presents its read-only lifecycle detail', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    el.state = { ...createState(), mode: 'create', detail: null }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = '  Deadlift  '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'save-configurator-exercise',
      )?.[0].detail.payload,
    ).toEqual({
      mode: 'create',
      exerciseId: null,
      request: { name: 'Deadlift' },
    })

    el.state = createState('active')
    expect(el.textContent).toContain('Status')
    expect(el.textContent).toContain('Active')
    expect(el.textContent).toContain('0 variants')
  })

  // @verifies REQ-0921, REQ-0925, REQ-0927
  it('shows validation, draft-only deletion, and request failures in place', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    el.state = createState()
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = ' bench press '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.textContent).toContain('Name must be unique.')
    expect(
      el.querySelector('[data-ui-action="delete-configurator-exercise"]'),
    ).toBeTruthy()

    el.state = createState('inactive')
    expect(
      el.querySelector('[data-ui-action="delete-configurator-exercise"]'),
    ).toBeNull()
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (
        event as CustomEvent<{
          action: string
          respond?: (result: { ok: boolean; errorMessage?: string }) => void
        }>
      ).detail
      if (detail.action === 'save-configurator-exercise') {
        detail.respond?.({ ok: false, errorMessage: 'Name must be unique.' })
      }
    })
    const renamed = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    renamed.value = 'Updated Squat'
    renamed.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-exercise"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('Name must be unique.')
    expect(el.querySelector('[data-field="name"]')).toBeTruthy()
  })

  // @verifies REQ-0923
  it("exposes the name field's stable accessible validation contract", () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorExerciseEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const input = el.querySelector<HTMLInputElement>(
      '#configurator-exercise-name',
    )!
    expect(input.required).toBe(true)
    expect(input.getAttribute('aria-required')).toBe('true')
    expect(input.getAttribute('aria-invalid')).toBe('false')
    input.value = 'Bench Press'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe(
      'configurator-exercise-name-error',
    )
    expect(
      el.querySelector('#configurator-exercise-name-error')?.textContent,
    ).toBe('Name must be unique.')
    el.remove()
  })

  // @verifies REQ-0931, REQ-0933
  it('requires confirmation before renaming active and inactive Exercises', () => {
    for (const status of ['active', 'inactive'] as const) {
      const el = document.createElement(
        pbConfiguratorExerciseEditorScreenTag,
      ) as HTMLElement & {
        state: ConfiguratorExerciseEditorScreenState
      }
      document.body.append(el)
      el.state = createState(status)
      const handler = vi.fn()
      el.addEventListener('pb-ui-action', handler)
      const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
      input.value = 'Renamed Squat'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      ;(
        el.querySelector(
          '[data-ui-action="save-configurator-exercise"]',
        ) as HTMLButtonElement
      ).click()
      expect(el.textContent).toContain('historical workouts')
      expect(
        handler.mock.calls.map((call) => call[0].detail.action),
      ).not.toContain('save-configurator-exercise')
      ;(
        el.querySelector(
          '[data-ui-action="save-configurator-exercise"]',
        ) as HTMLButtonElement
      ).click()
      expect(
        handler.mock.calls.find(
          (call) => call[0].detail.action === 'save-configurator-exercise',
        )?.[0].detail.payload.request,
      ).toEqual({ name: 'Renamed Squat' })
    }
  })

  // @verifies REQ-0928
  it('emits a draft deletion request', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    el.state = createState()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    ;(
      el.querySelector(
        '[data-ui-action="delete-configurator-exercise"]',
      ) as HTMLButtonElement
    ).click()
    expect(handler.mock.calls[0]?.[0].detail.payload).toEqual({
      exerciseId: 'exercise-1',
    })
  })

  // @verifies REQ-0930
  it('confirms deletion only when a Draft Exercise has Variants', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      detail: { ...createState().detail!, variant_count: 1 },
      variants: [
        {
          id: 'variant-1',
          exercise_id: 'exercise-1',
          name: 'Low Bar',
          status: 'new',
          requires_station: false,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ],
    }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    ;(
      el.querySelector(
        '[data-ui-action="delete-configurator-exercise"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('Delete draft exercise?')
    expect(el.textContent).toContain('This will also delete 1 variant.')
    expect(handler).not.toHaveBeenCalled()

    ;(
      el.querySelector(
        '[data-ui-action="dismiss-delete-exercise-warning"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="delete-configurator-exercise"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '.confirm-dialog [data-ui-action="delete-configurator-exercise"]',
      ) as HTMLButtonElement
    ).click()
    expect(handler.mock.calls[0]?.[0].detail.payload).toEqual({
      exerciseId: 'exercise-1',
    })
  })

  it('renders nested Variant lifecycle badges through the Configurator status element', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      variants: [
        {
          id: 'variant-1',
          exercise_id: 'exercise-1',
          name: 'Low Bar',
          status: 'inactive',
          requires_station: false,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ],
    }

    expect(
      el.querySelector('pb-configurator-status')?.getAttribute('value'),
    ).toBe('inactive')
    expect(el.querySelector('pb-configurator-status')?.textContent).toBe(
      'Inactive',
    )
  })
  // @verifies REQ-0920
  it('rejects a blank Exercise name as required', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    el.state = { ...createState(), mode: 'create', detail: null }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const input = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    input.value = '   '
    input.dispatchEvent(new Event('input', { bubbles: true }))

    expect(
      el.querySelector('#configurator-exercise-name-error')?.textContent,
    ).toBe('Name is required.')
    const save = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="save-configurator-exercise"]',
    )!
    expect(save.disabled).toBe(true)
    save.click()
    expect(
      handler.mock.calls.map((call) => call[0].detail.action),
    ).not.toContain('save-configurator-exercise')
  })

  // @verifies REQ-0946
  it('lists nested Variants with their attributes and opens or creates them in the Exercise context', () => {
    const el = document.createElement(
      pbConfiguratorExerciseEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorExerciseEditorScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      detail: { ...createState().detail!, variant_count: 2 },
      variants: [
        {
          id: 'variant-1',
          exercise_id: 'exercise-1',
          name: 'Hold',
          status: 'active',
          requires_station: true,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'SECS',
        },
        {
          id: 'variant-2',
          exercise_id: 'exercise-1',
          name: 'Free',
          status: 'new',
          requires_station: false,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ],
    }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const cards = [
      ...el.querySelectorAll<HTMLElement>(
        '[data-ui-action="open-configurator-exercise-variant-detail"]',
      ),
    ]
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining('Station required · Seconds'),
      expect.stringContaining('Stationless · Reps'),
    ])
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-exercise-variant-create"]',
      ) as HTMLButtonElement
    ).click()
    cards[0]!.click()

    expect(handler.mock.calls.map((call) => call[0].detail)).toEqual([
      {
        action: 'start-configurator-exercise-variant-create',
        payload: { exerciseId: 'exercise-1' },
      },
      {
        action: 'open-configurator-exercise-variant-detail',
        payload: { exerciseId: 'exercise-1', variantId: 'variant-1' },
      },
    ])
  })
})
