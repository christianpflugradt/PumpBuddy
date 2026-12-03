import { describe, expect, it } from 'vitest'
import {
  pbConfiguratorTrainingPlansScreenTag,
  registerPbConfiguratorTrainingPlansScreen,
  type ConfiguratorTrainingPlansScreenState,
} from './pb-configurator-training-plans-screen'

const createState = (): ConfiguratorTrainingPlansScreenState => ({
  mode: 'list',
  trainingPlans: [{ id: 'plan-1', name: 'Upper', exercise_count: 1 }],
  exercises: [
    {
      id: 'exercise-1',
      name: 'Bench press',
      status: 'active',
      variant_count: 2,
      variants: [
        {
          id: 'variant-1',
          exercise_id: 'exercise-1',
          name: 'Barbell',
          status: 'active',
          requires_station: true,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
        {
          id: 'variant-2',
          exercise_id: 'exercise-1',
          name: 'Dumbbell',
          status: 'active',
          requires_station: true,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ],
    },
    {
      id: 'exercise-2',
      name: 'Squat',
      status: 'active',
      variant_count: 1,
      variants: [
        {
          id: 'variant-3',
          exercise_id: 'exercise-2',
          name: 'Back squat',
          status: 'active',
          requires_station: true,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ],
    },
  ],
  isLoading: false,
  errorMessage: null,
})

describe('pb-configurator-training-plans-screen', () => {
  registerPbConfiguratorTrainingPlansScreen()
  // @verifies REQ-0963
  it('keeps the active input and caret while typing the name and both picker searches', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()

    const type = (role: string, text: string): HTMLInputElement => {
      const input = el.querySelector<HTMLInputElement>(`[data-role="${role}"]`)!
      input.focus()
      for (const character of text) {
        const caret = input.selectionStart ?? input.value.length
        input.setRangeText(character, caret, input.selectionEnd ?? caret, 'end')
        input.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            data: character,
            inputType: 'insertText',
          }),
        )
        expect(el.querySelector(`[data-role="${role}"]`)).toBe(input)
        expect(document.activeElement).toBe(input)
        expect(input.selectionStart).toBe(caret + character.length)
      }
      return input
    }

    expect(type('plan-name', 'Upper').value).toBe('Upper')
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(type('exercise-search', 'bench').value).toBe('bench')
    expect(el.querySelector('[role="listbox"]')?.textContent).toContain(
      'Bench press',
    )
    expect(el.querySelector('[role="listbox"]')?.textContent).not.toContain(
      'Squat',
    )
    ;(
      el.querySelector(
        '[data-ui-action="select-create-plan-exercise"][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(type('variant-search', 'barbell').value).toBe('barbell')
    expect(el.querySelector('[role="listbox"]')?.textContent).toContain(
      'Barbell',
    )
    expect(el.querySelector('[role="listbox"]')?.textContent).not.toContain(
      'Dumbbell',
    )
    el.remove()
  })
  // @verifies REQ-0967, REQ-0968
  it('reports only meaningful creation fields as a discardable draft', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    const drafts: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'configurator-draft-state-changed') {
        drafts.push(detail.payload)
      }
    })
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()
    const name = el.querySelector<HTMLInputElement>('[data-role="plan-name"]')!
    name.value = 'Upper'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    const revertedName = el.querySelector<HTMLInputElement>(
      '[data-role="plan-name"]',
    )!
    revertedName.value = ''
    revertedName.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    const search = el.querySelector<HTMLInputElement>(
      '[data-role="exercise-search"]',
    )!
    search.value = 'bench'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="select-create-plan-exercise"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="select-create-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="remove-create-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    expect(drafts).toEqual([
      { source: 'configurator-training-plan-create', isDirty: false },
      { source: 'configurator-training-plan-create', isDirty: true },
      { source: 'configurator-training-plan-create', isDirty: false },
      { source: 'configurator-training-plan-create', isDirty: true },
      { source: 'configurator-training-plan-create', isDirty: true },
      { source: 'configurator-training-plan-create', isDirty: true },
    ])
    el.remove()
  })
  // @verifies REQ-0923, REQ-0969
  it('marks required creation fields invalid only when their matching error is shown', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()
    const name = el.querySelector<HTMLInputElement>(
      '#configurator-training-plan-create-name',
    )!
    const exercise = el.querySelector<HTMLButtonElement>(
      '#configurator-training-plan-create-exercise',
    )!
    expect(name.required).toBe(true)
    expect(name.getAttribute('aria-invalid')).toBe('false')
    expect(exercise.getAttribute('aria-required')).toBe('true')
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      el
        .querySelector('#configurator-training-plan-create-name')
        ?.getAttribute('aria-describedby'),
    ).toBe('configurator-training-plan-create-error')
    expect(
      el.querySelector('#configurator-training-plan-create-error')?.textContent,
    ).toBe('Plan name is required.')
    el.remove()
  })
  // @verifies REQ-0910, REQ-0913
  it('lists current plans and opens one', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    const actions: unknown[] = []
    el.addEventListener('pb-ui-action', (event) =>
      actions.push((event as CustomEvent).detail),
    )
    expect(el.textContent).toContain('Upper')
    const card = el.querySelector(
      '[data-training-plan-id="plan-1"]',
    ) as HTMLButtonElement
    expect(
      card.querySelector(':scope > .configurator-entity-row-name')?.textContent,
    ).toBe('Upper')
    expect(
      card.querySelector(
        ':scope > .configurator-training-plan-card-exercise-count',
      )?.textContent,
    ).toBe('1 exercise')
    card.click()
    expect(actions).toEqual([
      {
        action: 'open-configurator-training-plan-detail',
        payload: { trainingPlanId: 'plan-1' },
      },
    ])
    el.remove()
  })
  // @verifies REQ-0912, REQ-0925, REQ-0971
  it('uses searchable, Exercise-scoped pickers for initial structure and prevents duplicate Variants', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    let response:
      | ((result: { ok: boolean; errorMessage?: string }) => void)
      | undefined
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        response = detail.respond
      }
    })
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      el.querySelector('.configurator-training-plan-editor-card'),
    ).toBeTruthy()
    expect(
      el.querySelector('.configurator-control[data-role="plan-name"]'),
    ).toBeTruthy()
    const name = el.querySelector('[data-role="plan-name"]') as HTMLInputElement
    name.value = 'Upper'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).toBeTruthy()
    const exerciseSearch = el.querySelector(
      '[data-role="exercise-search"]',
    ) as HTMLInputElement
    exerciseSearch.value = 'bench'
    exerciseSearch.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.querySelector('[role="listbox"]')?.textContent).toContain(
      'Bench press',
    )
    expect(el.querySelector('[role="listbox"]')?.textContent).not.toContain(
      'Squat',
    )
    ;(
      el.querySelector(
        '[data-ui-action="select-create-plan-exercise"][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).toBeNull()
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    const variantSearch = el.querySelector(
      '[data-role="variant-search"]',
    ) as HTMLInputElement
    variantSearch.value = 'barbell'
    variantSearch.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.querySelector('[role="listbox"]')?.textContent).toContain(
      'Barbell',
    )
    expect(el.querySelector('[role="listbox"]')?.textContent).not.toContain(
      'Dumbbell',
    )
    ;(
      el.querySelector(
        '[data-ui-action="select-create-plan-variant"][data-variant-id="variant-1"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      el.querySelector(
        '[data-ui-action="select-create-plan-variant"][data-variant-id="variant-1"]',
      ),
    ).toBeNull()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(response).toBeTypeOf('function')
    response?.({ ok: false, errorMessage: 'Variant is not valid.' })
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Variant is not valid.',
    )
    el.remove()
  })
  // @verifies REQ-0969
  it('rejects creation without an allowed Variant', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()
    const name = el.querySelector('[data-role="plan-name"]') as HTMLInputElement
    name.value = 'Upper'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="select-create-plan-exercise"][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Choose at least one allowed variant.',
    )
    el.remove()
  })

  // @verifies REQ-0961
  it('focuses and restores the create Exercise picker trigger after keyboard dismissal', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()
    const trigger = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="open-create-plan-exercise-picker"]',
    )!
    trigger.click()
    const search = el.querySelector<HTMLInputElement>(
      '[data-role="exercise-search"]',
    )!
    expect(document.activeElement).toBe(search)
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(document.activeElement).toBe(
      el.querySelector('[data-ui-action="open-create-plan-exercise-picker"]'),
    )
    el.remove()
  })

  // @verifies REQ-0962
  it('focuses the plan name after selecting the final Variant removes its picker trigger', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="select-create-plan-exercise"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-variant-id="variant-1"][data-ui-action="select-create-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-create-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-variant-id="variant-2"][data-ui-action="select-create-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      el.querySelector('[data-ui-action="open-create-plan-variant-picker"]'),
    ).toBeNull()
    expect(document.activeElement).toBe(
      el.querySelector('[data-field="plan-name"]'),
    )
    el.remove()
  })
  const openCreate = (el: HTMLElement): void => {
    ;(
      el.querySelector(
        '[data-ui-action="start-configurator-training-plan-create"]',
      ) as HTMLButtonElement
    ).click()
  }
  const click = (el: HTMLElement, selector: string): void => {
    ;(el.querySelector(selector) as HTMLButtonElement).click()
  }

  // @verifies REQ-0911
  it('shows loading, error and empty states for the plan list', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    document.body.append(el)
    el.state = { ...createState(), trainingPlans: [], isLoading: true }
    expect(el.textContent).toContain('Loading training plans...')
    el.state = {
      ...createState(),
      trainingPlans: [],
      errorMessage: 'Unable to load plans.',
    }
    expect(el.textContent).toContain('Unable to load plans.')
    el.state = { ...createState(), trainingPlans: [] }
    expect(el.textContent).toContain('No training plans available yet.')
    el.remove()
  })

  // @verifies REQ-0969
  it('asks for an initial exercise before a named plan can be created', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    openCreate(el)
    const name = el.querySelector('[data-role="plan-name"]') as HTMLInputElement
    name.value = 'Upper'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    click(el, '[data-ui-action="save-configurator-training-plan"]')
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Choose an initial exercise.',
    )
    el.remove()
  })

  // @verifies REQ-0970
  it('creates a plan with the trimmed name, the exercise and its chosen variants', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlansScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
    el.state = createState()
    document.body.append(el)
    const requests: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        requests.push(detail.payload.request)
      }
    })
    openCreate(el)
    const name = el.querySelector('[data-role="plan-name"]') as HTMLInputElement
    name.value = '  Upper  '
    name.dispatchEvent(new Event('input', { bubbles: true }))
    click(el, '[data-ui-action="open-create-plan-exercise-picker"]')
    click(
      el,
      '[data-ui-action="select-create-plan-exercise"][data-exercise-id="exercise-1"]',
    )
    for (const variantId of ['variant-1', 'variant-2']) {
      click(el, '[data-ui-action="open-create-plan-variant-picker"]')
      click(
        el,
        `[data-ui-action="select-create-plan-variant"][data-variant-id="${variantId}"]`,
      )
    }
    click(el, '[data-ui-action="save-configurator-training-plan"]')

    expect(requests).toEqual([
      {
        name: 'Upper',
        exercises: [
          {
            exercise_id: 'exercise-1',
            allowed_variant_ids: ['variant-1', 'variant-2'],
          },
        ],
      },
    ])
    el.remove()
  })
})
