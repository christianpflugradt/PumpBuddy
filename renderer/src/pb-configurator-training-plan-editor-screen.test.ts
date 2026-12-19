import { requireFixtureValue } from '../test-support/fixtures'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  pbConfiguratorTrainingPlanEditorScreenTag,
  registerPbConfiguratorTrainingPlanEditorScreen,
  type ConfiguratorTrainingPlanEditorScreenState,
} from './pb-configurator-training-plan-editor-screen'

const state = (): ConfiguratorTrainingPlanEditorScreenState => ({
  trainingPlanId: 'plan-1',
  defaultSetDropPercent: 10,
  isLoading: false,
  errorMessage: null,
  exercises: [
    {
      id: 'exercise-1',
      name: 'Squat',
      status: 'active',
      variant_count: 2,
      variants: [
        {
          id: 'variant-1',
          exercise_id: 'exercise-1',
          name: 'Back squat',
          status: 'active',
          requires_station: false,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
        {
          id: 'variant-2',
          exercise_id: 'exercise-1',
          name: 'Front squat',
          status: 'active',
          requires_station: false,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ],
    },
    {
      id: 'exercise-2',
      name: 'Bench',
      status: 'active',
      variant_count: 1,
      variants: [
        {
          id: 'variant-3',
          exercise_id: 'exercise-2',
          name: 'Barbell bench',
          status: 'active',
          requires_station: false,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ],
    },
  ],
  detail: {
    id: 'plan-1',
    name: 'Upper',
    selected_version_number: 1,
    versions: [{ version_number: 1, is_current: true }],
    selected_gym_id: null,
    is_executable: null,
    execution_status: null,
    execution_summary: null,
    exercises: [
      {
        training_plan_exercise_id: 'plan-exercise-1',
        exercise_name: 'Squat',
        exercise_position: 1,
        configured_variant_count: 1,
        executable_variant_count: null,
        execution_status: null,
        default_guidance: { target_sets: 3, rep_min: 8, rep_max: 10 },
        variants: [
          {
            id: 'configured-1',
            training_plan_exercise_id: 'plan-exercise-1',
            variant_id: 'variant-1',
            variant_name: 'Back squat',
            requires_station: false,
            target_sets: 3,
            rep_min: 8,
            rep_max: 10,
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
            availability: null,
            compatible_stations: [],
            guidance_override: null,
            effective_guidance: { target_sets: 3, rep_min: 8, rep_max: 10 },
          },
        ],
      },
    ],
  },
})

const stateWithTwoExercises = (): ConfiguratorTrainingPlanEditorScreenState => {
  const next = structuredClone(state())
  next.exercises[1]!.variants.push({
    id: 'variant-4',
    exercise_id: 'exercise-2',
    name: 'Close-grip bench',
    status: 'active',
    requires_station: false,
    load_input_mode: 'TOTAL',
    set_tracking_mode: 'BILATERAL',
    repetition_kind: 'REPS',
  })
  next.detail!.exercises.push({
    training_plan_exercise_id: 'plan-exercise-2',
    exercise_name: 'Bench',
    exercise_position: 2,
    configured_variant_count: 1,
    executable_variant_count: null,
    execution_status: null,
    default_guidance: { target_sets: 3, rep_min: 8, rep_max: 10 },
    variants: [
      {
        id: 'configured-2',
        training_plan_exercise_id: 'plan-exercise-2',
        variant_id: 'variant-3',
        variant_name: 'Barbell bench',
        requires_station: false,
        target_sets: 3,
        rep_min: 8,
        rep_max: 10,
        repetition_kind: 'REPS',
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
        availability: null,
        compatible_stations: [],
        guidance_override: null,
        effective_guidance: { target_sets: 3, rep_min: 8, rep_max: 10 },
      },
    ],
  })
  return next
}

const respondToSaveImpact = (
  el: HTMLElement,
  createsNewVersion: boolean,
): void => {
  el.addEventListener('pb-ui-action', (event) => {
    const detail = (event as CustomEvent).detail
    if (detail.action === 'assess-configurator-training-plan-save') {
      detail.respond({ ok: true, createsNewVersion })
    }
  })
}

describe('pb-configurator-training-plan-editor-screen', () => {
  beforeEach(() => registerPbConfiguratorTrainingPlanEditorScreen())
  // @verifies REQ-0961
  it('returns focus to the exact row that opened a repeated dialog action', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = stateWithTwoExercises()

    const guidanceInvoker = el.querySelectorAll<HTMLButtonElement>(
      '[data-ui-action="open-exercise-guidance"]',
    )[1]!
    guidanceInvoker.click()
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    expect(document.activeElement).toMatchObject({
      dataset: expect.objectContaining({
        uiAction: 'open-exercise-guidance',
        exerciseId: 'exercise-2',
      }),
    })

    const variantInvoker = el.querySelectorAll<HTMLButtonElement>(
      '[data-ui-action="open-plan-variant-picker"]',
    )[1]!
    variantInvoker.click()
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(document.activeElement).toMatchObject({
      dataset: expect.objectContaining({
        uiAction: 'open-plan-variant-picker',
        exerciseId: 'exercise-2',
      }),
    })
    el.remove()
  })
  // @verifies REQ-0967, REQ-0968
  it('reports semantic structure and committed guidance drafts, but not picker or open-overlay input', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    const drafts: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'configurator-draft-state-changed') {
        drafts.push(detail.payload)
      }
    })
    const name = el.querySelector<HTMLInputElement>('[data-field="plan-name"]')!
    name.value = 'Renamed'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    const revertedName = el.querySelector<HTMLInputElement>(
      '[data-field="plan-name"]',
    )!
    revertedName.value = 'Upper'
    revertedName.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="open-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    const pickerSearch = el.querySelector<HTMLInputElement>(
      '[data-field="variant-picker-search"]',
    )!
    pickerSearch.value = 'front'
    pickerSearch.dispatchEvent(new Event('input', { bubbles: true }))
    expect(drafts).toEqual([
      { source: 'configurator-training-plan-detail', isDirty: true },
      { source: 'configurator-training-plan-detail', isDirty: false },
    ])
    ;(
      el.querySelector(
        '[data-ui-action="add-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="remove-plan-variant"][data-variant-id="variant-2"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
    const min = el.querySelector<HTMLInputElement>(
      '[data-field="guidance-repMin"]',
    )!
    min.value = '6'
    min.dispatchEvent(new Event('input', { bubbles: true }))
    expect(drafts).toHaveLength(4)
    ;(
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
    const revertedMin = el.querySelector<HTMLInputElement>(
      '[data-field="guidance-repMin"]',
    )!
    revertedMin.value = '8'
    revertedMin.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    expect(drafts).toEqual([
      { source: 'configurator-training-plan-detail', isDirty: true },
      { source: 'configurator-training-plan-detail', isDirty: false },
      { source: 'configurator-training-plan-detail', isDirty: true },
      { source: 'configurator-training-plan-detail', isDirty: false },
      { source: 'configurator-training-plan-detail', isDirty: true },
      { source: 'configurator-training-plan-detail', isDirty: false },
    ])
    el.remove()
  })
  // @verifies REQ-0923, REQ-0981
  it('uses stable optional guidance fields and connects validation errors', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    const planName = el.querySelector<HTMLInputElement>(
      '#configurator-training-plan-name',
    )!
    expect(planName.required).toBe(true)
    expect(planName.getAttribute('aria-required')).toBe('true')
    expect(planName.getAttribute('aria-invalid')).toBe('false')
    ;(
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
    const targetSets = el.querySelector<HTMLInputElement>(
      '#configurator-training-plan-guidance-target-sets',
    )!
    const min = el.querySelector<HTMLInputElement>(
      '#configurator-training-plan-guidance-min-reps',
    )!
    const max = el.querySelector<HTMLInputElement>(
      '#configurator-training-plan-guidance-max-reps',
    )!
    for (const input of [targetSets, min, max]) {
      expect(input.required).toBe(false)
      expect(input.getAttribute('aria-required')).toBe('false')
      expect(input.getAttribute('aria-invalid')).toBe('false')
    }
    min.value = '12'
    min.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    expect(
      el
        .querySelector('#configurator-training-plan-guidance-min-reps')
        ?.getAttribute('aria-describedby'),
    ).toBe('configurator-training-plan-guidance-error')
    expect(
      el.querySelector('#configurator-training-plan-guidance-error')
        ?.textContent,
    ).toContain('cannot exceed')
    el.remove()
  })
  // @verifies REQ-0982
  it('saves all-blank optional guidance as null values', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, false)
    const saves: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saves.push(detail.payload.request)
      }
    })
    ;(
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
    for (const field of [
      'guidance-targetSets',
      'guidance-repMin',
      'guidance-repMax',
    ]) {
      const input = el.querySelector<HTMLInputElement>(
        `[data-field="${field}"]`,
      )!
      input.value = ''
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    ;(
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).toBeNull()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(saves).toEqual([
      expect.objectContaining({
        guidance: {
          exercises: [
            {
              exercise_id: 'exercise-1',
              defaults: { target_sets: null, rep_min: null, rep_max: null },
              set_drop_percent: null,
              variant_overrides: [],
            },
          ],
        },
      }),
    ])
    el.remove()
  })
  const stateWithSetDrop = (
    setDropPercent: number | null,
  ): ConfiguratorTrainingPlanEditorScreenState => {
    const next = state()
    requireFixtureValue(next.detail!.exercises[0]).set_drop_percent =
      setDropPercent
    return next
  }
  const openExerciseGuidance = (el: HTMLElement): void =>
    (
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
  const setDropInput = (el: HTMLElement): HTMLInputElement | null =>
    el.querySelector<HTMLInputElement>(
      '#configurator-training-plan-guidance-set-drop',
    )
  const enterSetDrop = (el: HTMLElement, value: string): void => {
    const input = setDropInput(el)!
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const commitGuidance = (el: HTMLElement): void =>
    (
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
  const savedPlanRequests = (el: HTMLElement): unknown[] => {
    respondToSaveImpact(el, false)
    const saves: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saves.push(detail.payload.request)
      }
    })
    return saves
  }
  const savePlan = (el: HTMLElement): void =>
    (
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
  // @verifies REQ-1203
  it('shows a stored set drop and the preference as placeholder in the exercise guidance editor only', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = stateWithSetDrop(15)
    openExerciseGuidance(el)
    const input = setDropInput(el)!
    expect(input.value).toBe('15')
    expect(input.placeholder).toBe('10')
    expect(input.min).toBe('0')
    expect(input.max).toBe('30')
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain(
      'Set drop (%)',
    )
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="open-variant-guidance"]',
      ) as HTMLButtonElement
    ).click()
    expect(setDropInput(el)).toBeNull()
    el.remove()
  })
  // @verifies REQ-1203
  it('leaves the set drop empty without a stored value', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    openExerciseGuidance(el)
    expect(setDropInput(el)?.value).toBe('')
    expect(setDropInput(el)?.placeholder).toBe('10')
    el.remove()
  })
  // @verifies REQ-1204
  it.each(['31', '-1', '2.5'])(
    'refuses the set drop %s with an inline message',
    (value) => {
      const el = document.createElement(
        pbConfiguratorTrainingPlanEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
      document.body.append(el)
      el.state = state()
      openExerciseGuidance(el)
      enterSetDrop(el, value)
      commitGuidance(el)
      expect(el.querySelector('[role="dialog"]')).not.toBeNull()
      expect(
        el.querySelector('#configurator-training-plan-guidance-error')
          ?.textContent,
      ).toBe('Set drop must be a whole number from 0 to 30.')
      expect(setDropInput(el)?.getAttribute('aria-invalid')).toBe('true')
      expect(setDropInput(el)?.getAttribute('aria-describedby')).toBe(
        'configurator-training-plan-guidance-error',
      )
      el.remove()
    },
  )
  // @verifies REQ-1203, REQ-1204
  it('saves an entered set drop with the plan', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    const saves = savedPlanRequests(el)
    openExerciseGuidance(el)
    enterSetDrop(el, '0')
    commitGuidance(el)
    expect(el.querySelector('[role="dialog"]')).toBeNull()
    savePlan(el)
    expect(saves).toEqual([
      expect.objectContaining({
        guidance: {
          exercises: [
            {
              exercise_id: 'exercise-1',
              defaults: { target_sets: 3, rep_min: 8, rep_max: 10 },
              set_drop_percent: 0,
              variant_overrides: [],
            },
          ],
        },
      }),
    ])
    el.remove()
  })
  // @verifies REQ-1203
  it('sends null for a cleared set drop so the preference applies again', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = stateWithSetDrop(15)
    const saves = savedPlanRequests(el)
    openExerciseGuidance(el)
    enterSetDrop(el, '')
    commitGuidance(el)
    savePlan(el)
    expect(saves).toEqual([
      expect.objectContaining({
        guidance: {
          exercises: [
            expect.objectContaining({
              exercise_id: 'exercise-1',
              set_drop_percent: null,
            }),
          ],
        },
      }),
    ])
    openExerciseGuidance(el)
    expect(setDropInput(el)?.value).toBe('')
    expect(setDropInput(el)?.placeholder).toBe('10')
    el.remove()
  })
  // @verifies REQ-0981, REQ-0983
  it('stages validated default guidance locally and includes it only in Save Training Plan', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, false)
    const actions: Array<{ action: string; payload?: { request?: unknown } }> =
      []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        actions.push(detail)
      }
    })
    ;(
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain(
      'Squat · Guidance',
    )
    const min = el.querySelector(
      '[data-field="guidance-repMin"]',
    ) as HTMLInputElement
    min.value = '12'
    min.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Minimum repetitions cannot exceed maximum repetitions.',
    )
    const correctedMin = el.querySelector(
      '[data-field="guidance-repMin"]',
    ) as HTMLInputElement
    correctedMin.value = '6'
    correctedMin.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    expect(actions).toEqual([])
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(requireFixtureValue(actions[0]).payload?.request).toMatchObject({
      guidance: {
        exercises: [
          {
            exercise_id: 'exercise-1',
            defaults: { target_sets: 3, rep_min: 6, rep_max: 10 },
            variant_overrides: [],
          },
        ],
      },
    })
    el.remove()
  })

  it('clears saved guidance from the next unchanged save without dropping it after a failure', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    requireFixtureValue(
      requireFixtureValue(editorState.detail!.exercises[0]).variants[0],
    ).guidance_override = {
      target_sets: 4,
      rep_min: 5,
      rep_max: 7,
    }
    document.body.append(el)
    el.state = editorState
    respondToSaveImpact(el, false)
    const saves: Array<{
      request: unknown
      respond: (result: { ok: boolean; errorMessage?: string }) => void
    }> = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saves.push({ request: detail.payload.request, respond: detail.respond })
      }
    })

    ;(
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
    const min = el.querySelector(
      '[data-field="guidance-repMin"]',
    ) as HTMLInputElement
    min.value = '6'
    min.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-guidance-overlay"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('replace 1 existing variant exception')
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(requireFixtureValue(saves[0]).request).toMatchObject({
      guidance: {
        exercises: [{ defaults: { target_sets: 3, rep_min: 6, rep_max: 10 } }],
      },
    })
    requireFixtureValue(saves[0]).respond({
      ok: false,
      errorMessage: 'Save failed.',
    })
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Save failed.',
    )

    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('replace 1 existing variant exception')
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(requireFixtureValue(saves[1]).request).toMatchObject({
      guidance: {
        exercises: [{ defaults: { target_sets: 3, rep_min: 6, rep_max: 10 } }],
      },
    })
    requireFixtureValue(saves[1]).respond({ ok: true })

    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).not.toContain('replace 1 existing variant exception')
    expect(requireFixtureValue(saves[2]).request).toEqual({
      name: 'Upper',
      exercises: [
        { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
      ],
    })
    el.remove()
  })

  // @verifies REQ-0978, REQ-0984
  it('shows only overridden Variant guidance, can clear it, and confirms replacement using the existing count', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    requireFixtureValue(
      requireFixtureValue(editorState.detail!.exercises[0]).variants[0],
    ).guidance_override = {
      target_sets: 4,
      rep_min: 5,
      rep_max: 7,
    }
    document.body.append(el)
    el.state = editorState
    respondToSaveImpact(el, false)
    expect(el.textContent).toContain('4 sets · 5–7 reps')
    expect(el.textContent).not.toContain('Exception:')
    ;(
      el.querySelector(
        '[data-ui-action="open-variant-guidance"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain(
      'Back squat · Guidance',
    )
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain(
      'Inherited: 3 sets · 8–10 reps',
    )
    expect(el.querySelector('[role="dialog"]')?.textContent).not.toContain(
      'exception',
    )
    expect(
      el
        .querySelector(
          '[role="dialog"] [data-ui-action="clear-variant-guidance"]',
        )
        ?.classList.contains('configurator-guidance-inherit'),
    ).toBe(true)
    expect(
      el
        .querySelector(
          '[role="dialog"] [data-ui-action="dismiss-guidance-overlay"]',
        )
        ?.classList.contains('configurator-action-dismiss'),
    ).toBe(true)
    expect(
      el
        .querySelector(
          '[role="dialog"] [data-ui-action="save-guidance-overlay"]',
        )
        ?.classList.contains('configurator-action-primary'),
    ).toBe(true)
    ;(
      el.querySelector(
        '[data-ui-action="clear-variant-guidance"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).not.toContain('Inherits exercise guidance')
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('replace 1 existing variant exception')
    el.remove()
  })

  // @verifies REQ-0984
  it('hides Use inherited guidance when the Variant already inherits Exercise guidance', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    ;(
      el.querySelector(
        '[data-ui-action="open-variant-guidance"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain(
      'Inherited: 3 sets · 8–10 reps',
    )
    expect(
      el.querySelector(
        '[role="dialog"] [data-ui-action="clear-variant-guidance"]',
      ),
    ).toBeNull()
    expect(
      el.querySelector(
        '[role="dialog"] [data-ui-action="dismiss-guidance-overlay"]',
      ),
    ).toBeTruthy()
    expect(
      el.querySelector(
        '[role="dialog"] [data-ui-action="save-guidance-overlay"]',
      ),
    ).toBeTruthy()
    el.remove()
  })

  // @verifies REQ-0973
  it('uses compact Variant rows, counts variants in the Exercise heading, and hides a spent add action', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, false)
    expect(el.textContent).toContain('3 sets · 8–10 reps')
    expect(
      el.querySelector('.configurator-training-plan-editor-card'),
    ).toBeTruthy()
    expect(
      el.querySelector('.configurator-control[data-field="plan-name"]'),
    ).toBeTruthy()
    expect(
      el.querySelector('.configurator-training-plan-exercise-card'),
    ).toBeTruthy()
    expect(el.textContent).toContain('1. Squat 1/2 variants')
    expect(el.textContent).not.toContain('Allowed Variants')
    expect(el.textContent).not.toContain('Find Variant')
    expect(el.textContent).not.toContain('Remove Exercise')
    expect(el.textContent).not.toContain('Default guidance:')
    expect(el.textContent).not.toContain('Inherits exercise guidance')
    expect(el.textContent).not.toContain('Add exception')
    expect(el.textContent).not.toContain('Edit guidance')
    expect(el.querySelectorAll('svg[data-icon="pen"]')).toHaveLength(2)
    expect(
      el.querySelector(
        '[data-variant-id="variant-1"][data-ui-action="add-plan-variant"]',
      ),
    ).toBeNull()
    const remove = el.querySelector(
      '[data-variant-id="variant-1"][data-ui-action="remove-plan-variant"]',
    ) as HTMLButtonElement
    expect(remove.disabled).toBe(true)
    expect(
      el.querySelectorAll('.configurator-training-plan-remove'),
    ).toHaveLength(2)
    ;(
      el.querySelector(
        '[data-ui-action="open-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    const options = el.querySelector('[role="listbox"]')
    expect(options?.textContent).toContain('Front squat')
    expect(options?.textContent).not.toContain('Back squat')
    const add = el.querySelector(
      '[data-variant-id="variant-2"][data-ui-action="add-plan-variant"]',
    ) as HTMLButtonElement
    add.click()
    expect(el.querySelector('[role="dialog"]')).toBeNull()
    expect(
      el.querySelector(
        '[data-variant-id="variant-2"][data-ui-action="add-plan-variant"]',
      ),
    ).toBeNull()
    expect(el.textContent).toContain('1. Squat 2/2 variants')
    expect(
      el.querySelector(
        '[data-exercise-id="exercise-1"][data-ui-action="open-plan-variant-picker"]',
      ),
    ).toBeNull()
    expect(
      (
        el.querySelector(
          '[data-variant-id="variant-1"][data-ui-action="remove-plan-variant"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false)
    expect(document.activeElement).toBe(
      el.querySelector('[data-field="plan-name"]'),
    )
    el.remove()
  })

  // @verifies REQ-0985
  it('switches between normal editing and a compact reorder view without saving or losing the local draft', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    const originalExercise = requireFixtureValue(
      editorState.detail?.exercises[0],
    )
    editorState.detail!.exercises.push({
      ...originalExercise,
      training_plan_exercise_id: 'plan-exercise-2',
      exercise_name: 'Bench',
      exercise_position: 2,
      variants: [
        {
          ...requireFixtureValue(originalExercise.variants[0]),
          id: 'configured-3',
          training_plan_exercise_id: 'plan-exercise-2',
          variant_id: 'variant-3',
          variant_name: 'Barbell bench',
        },
      ],
    })
    document.body.append(el)
    el.state = editorState
    const actions: string[] = []
    el.addEventListener('pb-ui-action', (event) =>
      actions.push((event as CustomEvent).detail.action),
    )

    expect(el.textContent).toContain('Exercises · 2')
    expect(
      el.querySelector('[data-ui-action="start-plan-exercise-reorder"]'),
    ).toBeTruthy()
    ;(
      el.querySelector(
        '[data-ui-action="start-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()

    expect(el.textContent).toContain('Reorder Exercises · 2')
    expect(
      el.querySelectorAll('.configurator-training-plan-reorder-row'),
    ).toHaveLength(2)
    expect(el.textContent).toContain('Squat')
    expect(el.textContent).toContain('Bench')
    expect(
      el.querySelector('.configurator-training-plan-variant-list'),
    ).toBeNull()
    expect(
      el.querySelector('[data-ui-action="open-plan-exercise-picker"]'),
    ).toBeNull()
    expect(
      el.querySelector('[data-ui-action="remove-plan-exercise"]'),
    ).toBeNull()
    expect(
      el.querySelector('[data-ui-action="save-configurator-training-plan"]'),
    ).toBeNull()
    expect(actions).toEqual([])

    ;(
      el.querySelector(
        '[data-ui-action="finish-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('Exercises · 2')
    expect(el.textContent).toContain('2. Bench')
    expect(actions).toEqual([])
    el.remove()
  })

  // @verifies REQ-0975, REQ-0985
  it('keeps a reordered draft local across Reorder mode, then assesses and saves it in visible order', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    const originalExercise = requireFixtureValue(
      editorState.detail?.exercises[0],
    )
    editorState.detail!.exercises.push({
      ...originalExercise,
      training_plan_exercise_id: 'plan-exercise-2',
      exercise_name: 'Bench',
      exercise_position: 2,
      variants: [
        {
          ...requireFixtureValue(originalExercise.variants[0]),
          id: 'configured-3',
          training_plan_exercise_id: 'plan-exercise-2',
          variant_id: 'variant-3',
          variant_name: 'Barbell bench',
        },
      ],
    })
    document.body.append(el)
    el.state = editorState
    const actions: Array<{ action: string; payload?: { request?: unknown } }> =
      []
    ;(
      el.querySelector(
        '[data-ui-action="start-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()
    const pointer = (type: string, y: number, pointerId = 1) =>
      Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        clientY: y,
        pointerId,
      })
    const rows = () => [
      ...el.querySelectorAll<HTMLElement>(
        '.configurator-training-plan-reorder-row',
      ),
    ]
    requireFixtureValue(rows()[0]).getBoundingClientRect = () =>
      new DOMRect(0, 0, 300, 48)
    requireFixtureValue(rows()[1]).getBoundingClientRect = () =>
      new DOMRect(0, 48, 300, 48)
    ;(
      el.querySelector(
        '.configurator-training-plan-reorder-list',
      ) as HTMLElement
    ).getBoundingClientRect = () => new DOMRect(0, 0, 300, 96)

    requireFixtureValue(rows()[0]).dispatchEvent(pointer('pointerdown', 10))
    document.dispatchEvent(pointer('pointermove', 80))
    expect(rows().map((row) => row.dataset.exerciseId)).toEqual([
      'exercise-1',
      'exercise-2',
    ])

    ;(
      el.querySelector(
        '[data-reorder-handle][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).dispatchEvent(pointer('pointerdown', 10))
    document.dispatchEvent(pointer('pointermove', 80))
    document.dispatchEvent(pointer('pointerup', 80))
    expect(rows().map((row) => row.dataset.exerciseId)).toEqual([
      'exercise-2',
      'exercise-1',
    ])
    expect(
      el.querySelector('.configurator-training-plan-reorder-row--moving'),
    ).toBeNull()

    ;(
      el.querySelector(
        '[data-ui-action="finish-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('1. Bench')
    expect(el.textContent).toContain('2. Squat')
    expect(actions).toEqual([])
    ;(
      el.querySelector(
        '[data-ui-action="start-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()
    expect(rows().map((row) => row.dataset.exerciseId)).toEqual([
      'exercise-2',
      'exercise-1',
    ])
    expect(actions).toEqual([])
    ;(
      el.querySelector(
        '[data-ui-action="finish-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()

    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'assess-configurator-training-plan-save') {
        actions.push(detail)
        detail.respond({ ok: true, createsNewVersion: true })
      }
      if (detail.action === 'save-configurator-training-plan') {
        actions.push(detail)
      }
    })
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(actions).toEqual([
      expect.objectContaining({
        action: 'assess-configurator-training-plan-save',
        payload: expect.objectContaining({
          trainingPlanId: 'plan-1',
          request: {
            name: 'Upper',
            exercises: [
              { exercise_id: 'exercise-2', allowed_variant_ids: ['variant-3'] },
              { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
            ],
          },
        }),
      }),
    ])
    expect(el.textContent).toContain('new Training Plan Version')
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(actions).toEqual([
      expect.objectContaining({
        action: 'assess-configurator-training-plan-save',
      }),
      expect.objectContaining({
        action: 'save-configurator-training-plan',
        payload: expect.objectContaining({
          request: {
            name: 'Upper',
            exercises: [
              { exercise_id: 'exercise-2', allowed_variant_ids: ['variant-3'] },
              { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
            ],
          },
        }),
      }),
    ])
    el.remove()
  })

  // @verifies REQ-0985
  it('inserts a downward drag at the indicated row without skipping an intervening Exercise', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    const originalExercise = requireFixtureValue(
      editorState.detail?.exercises[0],
    )
    editorState.exercises.push(
      {
        id: 'exercise-3',
        name: 'Deadlift',
        status: 'active',
        variant_count: 1,
        variants: [
          {
            ...requireFixtureValue(
              requireFixtureValue(editorState.exercises[0]).variants[0],
            ),
            id: 'variant-4',
            exercise_id: 'exercise-3',
            name: 'Conventional deadlift',
          },
        ],
      },
      {
        id: 'exercise-4',
        name: 'Row',
        status: 'active',
        variant_count: 1,
        variants: [
          {
            ...requireFixtureValue(
              requireFixtureValue(editorState.exercises[0]).variants[0],
            ),
            id: 'variant-5',
            exercise_id: 'exercise-4',
            name: 'Barbell row',
          },
        ],
      },
    )
    editorState.detail!.exercises.push(
      {
        ...originalExercise,
        training_plan_exercise_id: 'plan-exercise-2',
        exercise_name: 'Bench',
        exercise_position: 2,
        variants: [
          {
            ...requireFixtureValue(originalExercise.variants[0]),
            id: 'configured-3',
            training_plan_exercise_id: 'plan-exercise-2',
            variant_id: 'variant-3',
            variant_name: 'Barbell bench',
          },
        ],
      },
      {
        ...originalExercise,
        training_plan_exercise_id: 'plan-exercise-3',
        exercise_name: 'Deadlift',
        exercise_position: 3,
        variants: [
          {
            ...requireFixtureValue(originalExercise.variants[0]),
            id: 'configured-4',
            training_plan_exercise_id: 'plan-exercise-3',
            variant_id: 'variant-4',
            variant_name: 'Conventional deadlift',
          },
        ],
      },
      {
        ...originalExercise,
        training_plan_exercise_id: 'plan-exercise-4',
        exercise_name: 'Row',
        exercise_position: 4,
        variants: [
          {
            ...requireFixtureValue(originalExercise.variants[0]),
            id: 'configured-5',
            training_plan_exercise_id: 'plan-exercise-4',
            variant_id: 'variant-5',
            variant_name: 'Barbell row',
          },
        ],
      },
    )
    document.body.append(el)
    el.state = editorState
    ;(
      el.querySelector(
        '[data-ui-action="start-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()
    const pointer = (type: string, y: number) =>
      Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        clientY: y,
        pointerId: 1,
      })
    const rows = () => [
      ...el.querySelectorAll<HTMLElement>(
        '.configurator-training-plan-reorder-row',
      ),
    ]
    rows().forEach((row, index) => {
      row.getBoundingClientRect = () => new DOMRect(0, index * 48, 300, 48)
    })
    ;(
      el.querySelector(
        '.configurator-training-plan-reorder-list',
      ) as HTMLElement
    ).getBoundingClientRect = () => new DOMRect(0, 0, 300, 192)

    ;(
      el.querySelector(
        '[data-reorder-handle][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).dispatchEvent(pointer('pointerdown', 10))
    document.dispatchEvent(pointer('pointermove', 104))
    expect(rows().map((row) => row.dataset.exerciseId)).toEqual([
      'exercise-2',
      'exercise-1',
      'exercise-3',
      'exercise-4',
    ])
    document.dispatchEvent(pointer('pointerup', 104))

    rows().forEach((row, index) => {
      row.getBoundingClientRect = () => new DOMRect(0, index * 48, 300, 48)
    })
    ;(
      el.querySelector(
        '[data-reorder-handle][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).dispatchEvent(pointer('pointerdown', 72))
    document.dispatchEvent(pointer('pointermove', 160))
    expect(rows().map((row) => row.dataset.exerciseId)).toEqual([
      'exercise-2',
      'exercise-3',
      'exercise-1',
      'exercise-4',
    ])
    document.dispatchEvent(pointer('pointerup', 160))

    ;(
      el.querySelector(
        '[data-ui-action="finish-plan-exercise-reorder"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('1. Bench')
    expect(el.textContent).toContain('2. Deadlift')
    expect(el.textContent).toContain('3. Squat')
    expect(el.textContent).toContain('4. Row')
    el.remove()
  })

  // @verifies REQ-0975
  it('saves an additive Variant change directly with the complete definition', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, false)
    const actions: Array<{ action: string; payload?: { request?: unknown } }> =
      []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        actions.push(detail)
      }
    })

    ;(
      el.querySelector(
        '[data-ui-action="open-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-variant-id="variant-2"][data-ui-action="add-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()

    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({
      action: 'save-configurator-training-plan',
      payload: {
        trainingPlanId: 'plan-1',
        request: {
          name: 'Upper',
          exercises: [
            {
              exercise_id: 'exercise-1',
              allowed_variant_ids: ['variant-1', 'variant-2'],
            },
          ],
        },
      },
    })
    el.remove()
  })

  // @verifies REQ-0977
  it('confirms a case-only rename without a version warning, then saves it', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, false)
    const saved: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saved.push(detail.payload.request)
      }
    })
    const name = el.querySelector(
      '[data-field="plan-name"]',
    ) as HTMLInputElement
    name.value = 'upper'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('historical workouts')
    expect(el.textContent).not.toContain('new Training Plan Version')
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(saved).toEqual([
      {
        name: 'upper',
        exercises: [
          { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
        ],
      },
    ])
    el.remove()
  })

  // @verifies REQ-0977
  it('confirms and saves a whitespace-only rename without normalizing it', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, false)
    const saved: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saved.push(detail.payload.request)
      }
    })
    const name = el.querySelector(
      '[data-field="plan-name"]',
    ) as HTMLInputElement
    name.value = ' Upper '
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('historical workouts')
    expect(saved).toEqual([])
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(saved).toEqual([
      {
        name: ' Upper ',
        exercises: [
          { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
        ],
      },
    ])
    el.remove()
  })

  // @verifies REQ-0974
  it('adds one searchable Exercise through a picker and closes it immediately', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, true)

    expect(el.textContent).toContain('+ Add Exercise')
    expect(el.querySelector('[data-ui-action="add-plan-exercise"]')).toBeNull()
    ;(
      el.querySelector(
        '[data-ui-action="open-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).toBeTruthy()
    const options = el.querySelector('[role="listbox"]')
    expect(options?.textContent).toContain('Bench')
    expect(options?.textContent).not.toContain('Squat')

    const search = el.querySelector(
      '[data-field="exercise-search"]',
    ) as HTMLInputElement
    search.value = 'bench'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.textContent).toContain('Bench')

    ;(
      el.querySelector(
        '[data-exercise-id="exercise-2"][data-ui-action="add-plan-exercise"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.querySelector('[role="dialog"]')).toBeNull()
    expect(el.textContent).toContain('2. Bench')
    expect(el.querySelector('[data-ui-action="add-plan-exercise"]')).toBeNull()
    el.remove()
  })

  // @verifies REQ-0976
  it('requires confirmation before saving an added Exercise', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    respondToSaveImpact(el, true)
    const saved: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saved.push(detail.payload.request)
      }
    })

    ;(
      el.querySelector(
        '[data-ui-action="open-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-exercise-id="exercise-2"][data-ui-action="add-plan-exercise"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-exercise-id="exercise-2"][data-ui-action="open-plan-variant-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-variant-id="variant-3"][data-ui-action="add-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()

    expect(el.textContent).toContain('new Training Plan Version')
    expect(saved).toEqual([])
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(saved).toEqual([
      {
        name: 'Upper',
        exercises: [
          { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
          { exercise_id: 'exercise-2', allowed_variant_ids: ['variant-3'] },
        ],
      },
    ])
    el.remove()
  })

  // @verifies REQ-0976
  it('requires confirmation before saving a removed Exercise', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    const originalExercise = requireFixtureValue(
      editorState.detail?.exercises[0],
    )
    editorState.detail!.exercises.push({
      ...originalExercise,
      training_plan_exercise_id: 'plan-exercise-2',
      exercise_name: 'Bench',
      exercise_position: 2,
      variants: [
        {
          ...requireFixtureValue(originalExercise.variants[0]),
          id: 'configured-3',
          training_plan_exercise_id: 'plan-exercise-2',
          variant_id: 'variant-3',
          variant_name: 'Barbell bench',
        },
      ],
    })
    document.body.append(el)
    el.state = editorState
    respondToSaveImpact(el, true)
    const saved: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saved.push(detail.payload.request)
      }
    })
    ;(
      el.querySelector(
        '[data-exercise-id="exercise-2"][data-ui-action="remove-plan-exercise"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('new Training Plan Version')
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(saved).toEqual([
      {
        name: 'Upper',
        exercises: [
          { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
        ],
      },
    ])
    el.remove()
  })

  // @verifies REQ-0976, REQ-0979
  it('confirms a removed Variant, retains the draft on cancel, and emits the complete changed definition after confirmation', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    requireFixtureValue(editorState.detail!.exercises[0]).variants.push({
      ...requireFixtureValue(
        requireFixtureValue(editorState.detail!.exercises[0]).variants[0],
      ),
      id: 'configured-2',
      variant_id: 'variant-2',
      variant_name: 'Front squat',
    })
    document.body.append(el)
    el.state = editorState
    respondToSaveImpact(el, true)
    const saved: unknown[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        saved.push(detail.payload.request)
      }
    })

    ;(
      el.querySelector(
        '[data-variant-id="variant-2"][data-ui-action="remove-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('new Training Plan Version')
    ;(
      el.querySelector(
        '[data-ui-action="dismiss-training-plan-save-confirmation"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('1/2 variants')
    expect(saved).toEqual([])

    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(saved).toEqual([
      {
        name: 'Upper',
        exercises: [
          { exercise_id: 'exercise-1', allowed_variant_ids: ['variant-1'] },
        ],
      },
    ])
    el.remove()
  })

  // @verifies REQ-0925, REQ-0976, REQ-0977
  it('combines rename and structural warnings, then keeps a failed save visible', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    const editorState = state()
    requireFixtureValue(editorState.detail!.exercises[0]).variants.push({
      ...requireFixtureValue(
        requireFixtureValue(editorState.detail!.exercises[0]).variants[0],
      ),
      id: 'configured-2',
      variant_id: 'variant-2',
      variant_name: 'Front squat',
    })
    document.body.append(el)
    el.state = editorState
    respondToSaveImpact(el, true)
    let response:
      | ((result: { ok: boolean; errorMessage?: string }) => void)
      | undefined
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      if (detail.action === 'save-configurator-training-plan') {
        response = detail.respond
      }
    })
    const name = el.querySelector(
      '[data-field="plan-name"]',
    ) as HTMLInputElement
    name.value = 'Renamed Upper'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-variant-id="variant-2"][data-ui-action="remove-plan-variant"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()
    expect(el.textContent).toContain('historical workouts')
    expect(el.textContent).toContain('new Training Plan Version')
    ;(
      el.querySelector(
        '[data-ui-action="confirm-training-plan-save"]',
      ) as HTMLButtonElement
    ).click()
    expect(response).toBeTypeOf('function')
    response?.({ ok: false, errorMessage: 'Save failed.' })
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Save failed.',
    )
    expect(
      (el.querySelector('[data-field="plan-name"]') as HTMLInputElement).value,
    ).toBe('Renamed Upper')
    el.remove()
  })

  // @verifies REQ-0959, REQ-0960, REQ-0961
  it('focuses, traps, and restores guidance dialog controls without committing changes', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    const trigger = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="open-exercise-guidance"]',
    )!
    trigger.click()
    const first = el.querySelector<HTMLInputElement>(
      '[data-field="guidance-targetSets"]',
    )!
    expect(document.activeElement).toBe(first)
    const save = el.querySelector<HTMLButtonElement>(
      '[data-ui-action="save-guidance-overlay"]',
    )!
    save.focus()
    save.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    )
    expect(document.activeElement).toBe(first)
    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(document.activeElement).toBe(
      el.querySelector('[data-ui-action="open-exercise-guidance"]'),
    )
    el.remove()
  })
  // @verifies REQ-0972
  it('refuses to save without a name, an exercise or a variant per exercise', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    const actions: string[] = []
    el.addEventListener('pb-ui-action', (event) =>
      actions.push((event as CustomEvent).detail.action),
    )
    const save = (): void =>
      (
        el.querySelector(
          '[data-ui-action="save-configurator-training-plan"]',
        ) as HTMLButtonElement
      ).click()
    const alert = (): string | null | undefined =>
      el.querySelector('[role="alert"]')?.textContent

    const name = el.querySelector<HTMLInputElement>('[data-field="plan-name"]')!
    name.value = ' '
    name.dispatchEvent(new Event('input', { bubbles: true }))
    save()
    expect(alert()).toBe('Plan name is required.')

    const restored = el.querySelector<HTMLInputElement>(
      '[data-field="plan-name"]',
    )!
    restored.value = 'Upper'
    restored.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="remove-plan-exercise"][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).click()
    save()
    expect(alert()).toBe('Add at least one Exercise.')

    ;(
      el.querySelector(
        '[data-ui-action="open-plan-exercise-picker"]',
      ) as HTMLButtonElement
    ).click()
    ;(
      el.querySelector(
        '[data-ui-action="add-plan-exercise"][data-exercise-id="exercise-1"]',
      ) as HTMLButtonElement
    ).click()
    save()
    expect(alert()).toBe('Choose at least one Variant for every Exercise.')
    expect(actions).not.toContain('assess-configurator-training-plan-save')
    el.remove()
  })

  // @verifies REQ-0980
  it('shows an assessment failure and sends no save', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    const actions: string[] = []
    el.addEventListener('pb-ui-action', (event) => {
      const detail = (event as CustomEvent).detail
      actions.push(detail.action)
      if (detail.action === 'assess-configurator-training-plan-save') {
        detail.respond({ ok: false, errorMessage: 'Assessment unavailable.' })
      }
    })
    ;(
      el.querySelector(
        '[data-ui-action="save-configurator-training-plan"]',
      ) as HTMLButtonElement
    ).click()

    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Assessment unavailable.',
    )
    expect(actions).not.toContain('save-configurator-training-plan')
    el.remove()
  })

  // @verifies REQ-0981
  it('rejects fractional guidance and a one-sided repetition range', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = state()
    ;(
      el.querySelector(
        '[data-ui-action="open-exercise-guidance"]',
      ) as HTMLButtonElement
    ).click()
    const set = (field: string, value: string): void => {
      const input = el.querySelector<HTMLInputElement>(
        `[data-field="${field}"]`,
      )!
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const commit = (): void =>
      (
        el.querySelector(
          '[data-ui-action="save-guidance-overlay"]',
        ) as HTMLButtonElement
      ).click()
    const error = (): string | null | undefined =>
      el.querySelector('#configurator-training-plan-guidance-error')
        ?.textContent

    set('guidance-targetSets', '2.5')
    commit()
    expect(error()).toBe('Guidance values must be positive whole numbers.')
    set('guidance-targetSets', '3')
    set('guidance-repMin', '')
    commit()
    expect(error()).toBe('Enter both repetition bounds, or leave both blank.')
    expect(el.querySelector('[role="dialog"]')).not.toBeNull()
    el.remove()
  })

  // @verifies REQ-0944
  it('shows loading, error and unavailable states instead of the editor', () => {
    const el = document.createElement(
      pbConfiguratorTrainingPlanEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
    document.body.append(el)
    el.state = { ...state(), isLoading: true }
    expect(el.textContent).toContain('Loading training plan...')
    el.state = { ...state(), errorMessage: 'Unable to load plan.' }
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Unable to load plan.',
    )
    el.state = { ...state(), detail: null }
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Training plan unavailable.',
    )
    el.remove()
  })
})
