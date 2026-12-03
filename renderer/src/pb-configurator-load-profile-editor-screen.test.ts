import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbConfiguratorLoadProfileEditorScreenTag,
  registerPbConfiguratorLoadProfileEditorScreen,
  type ConfiguratorLoadProfileEditorScreenState,
} from './pb-configurator-load-profile-editor-screen'

describe('pb-configurator-load-profile-editor-screen', () => {
  beforeEach(() => {
    registerPbConfiguratorLoadProfileEditorScreen()
  })

  // @verifies REQ-0967
  it('reports meaningful and reverted create drafts to the shared exit guard', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), mode: 'create', detail: null }
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    let name = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    name.value = 'New Profile'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    name = el.querySelector<HTMLInputElement>('[data-field="name"]')!
    name.value = ' '
    name.dispatchEvent(new Event('input', { bubbles: true }))
    let unit = el.querySelector<HTMLSelectElement>(
      '[data-field="weight-unit"]',
    )!
    unit.value = 'LBS'
    unit.dispatchEvent(new Event('change', { bubbles: true }))
    unit = el.querySelector<HTMLSelectElement>('[data-field="weight-unit"]')!
    unit.value = 'KG'
    unit.dispatchEvent(new Event('change', { bubbles: true }))
    expect(
      handler.mock.calls
        .filter(
          (call) =>
            call[0].detail.action === 'configurator-draft-state-changed',
        )
        .map((call) => call[0].detail.payload),
    ).toEqual([
      { source: 'configurator-load-profile-detail', isDirty: true },
      { source: 'configurator-load-profile-detail', isDirty: false },
      { source: 'configurator-load-profile-detail', isDirty: true },
      { source: 'configurator-load-profile-detail', isDirty: false },
    ])
  })

  const createState = (): ConfiguratorLoadProfileEditorScreenState => ({
    mode: 'edit',
    loadProfiles: [
      {
        id: 'profile-1',
        name: 'Alpha Draft',
        status: 'new',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 0,
      },
      {
        id: 'profile-2',
        name: 'Bravo Draft',
        status: 'new',
        definition_kind: 'formula',
        weight_unit: 'LBS',
        station_count: 0,
      },
    ],
    detail: {
      id: 'profile-1',
      name: 'Alpha Draft',
      status: 'new',
      weight_unit: 'KG',
      station_count: 0,
      definition: {
        kind: 'fixed_list',
        values: [20, 25, 30],
      },
      possible_loads_kg: [20, 25, 30],
    },
    isLoading: false,
    errorMessage: null,
  })

  // @verifies REQ-0939
  it('prefills edit state from the detail payload with a compact parsed summary', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfileEditorScreenState
    }
    document.body.append(el)

    el.state = createState()

    expect(el.querySelector('h1')?.textContent).toBe('Load Profile')
    expect(el.textContent ?? '').toContain('3 values · 20–30 KG')
    const textarea = el.querySelector(
      '[data-field="fixed-list"]',
    ) as HTMLTextAreaElement | null
    expect(textarea?.value).toContain('25')
  })

  // @verifies REQ-0923, REQ-0936
  it('links the fixed-list helper and validation feedback to its shared field control', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), mode: 'create', detail: null }
    const textarea = el.querySelector<HTMLTextAreaElement>(
      '#configurator-load-profile-fixed-list',
    )!
    expect(textarea.classList.contains('configurator-control')).toBe(true)
    expect(textarea.required).toBe(true)
    expect(textarea.getAttribute('aria-describedby')).toContain(
      'configurator-load-profile-fixed-list-helper',
    )
    textarea.value = 'bad'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    expect(textarea.getAttribute('aria-invalid')).toBe('true')
    expect(textarea.getAttribute('aria-describedby')).toContain(
      'configurator-load-profile-definition-error',
    )
  })

  // @verifies REQ-0963
  it('keeps text fields focused through live validation renders', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfileEditorScreenState
    }
    document.body.append(el)
    el.state = createState()

    const updateTextField = (field: string, value: string): void => {
      const input = el.querySelector(`[data-field="${field}"]`) as
        | HTMLInputElement
        | HTMLTextAreaElement
      input.focus()
      input.value = value
      input.setSelectionRange(value.length, value.length)
      input.dispatchEvent(new Event('input', { bubbles: true }))

      const updatedInput = el.querySelector(`[data-field="${field}"]`)
      expect(document.activeElement).toBe(updatedInput)
      const focusedInput = updatedInput as
        | HTMLInputElement
        | HTMLTextAreaElement
      expect(focusedInput.value).toBe(value)
      expect(focusedInput.selectionStart).toBe(value.length)
      expect(focusedInput.selectionEnd).toBe(value.length)
    }

    updateTextField('name', 'Alpha Updated')
    updateTextField('fixed-list', '20\n25\n30\n35')

    const definitionKind = el.querySelector(
      '[data-field="definition-kind"]',
    ) as HTMLSelectElement
    definitionKind.value = 'formula'
    definitionKind.dispatchEvent(new Event('change', { bubbles: true }))

    updateTextField('formula-min', '20')
    updateTextField('formula-step', '2.5')
  })

  // @verifies REQ-0941
  it('emits a save event for create mode once the draft is valid', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfileEditorScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      mode: 'create',
      detail: null,
    }

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const nameInput = el.querySelector(
      '[data-field="name"]',
    ) as HTMLInputElement
    nameInput.value = 'Created Draft'
    nameInput.dispatchEvent(new Event('input', { bubbles: true }))
    const textarea = el.querySelector(
      '[data-field="fixed-list"]',
    ) as HTMLTextAreaElement
    textarea.value = '20\n25'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    const reopenedSaveButton = el.querySelector(
      '[data-ui-action="save-load-profile"]',
    ) as HTMLButtonElement | null
    reopenedSaveButton?.click()

    expect(
      handler.mock.calls.filter(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      ),
    ).toHaveLength(1)
    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      )?.[0].detail.payload,
    ).toEqual({
      mode: 'create',
      loadProfileId: null,
      request: {
        name: 'Created Draft',
        weight_unit: 'KG',
        definition: {
          kind: 'fixed_list',
          values: [20, 25],
        },
      },
    })
  })

  // @verifies REQ-0921, REQ-0922, REQ-0936
  it('keeps a new form quiet until interaction, then shows specific validation feedback', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfileEditorScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      mode: 'create',
      detail: null,
    }

    expect(el.textContent ?? '').not.toContain('Name is required.')
    expect(el.textContent ?? '').not.toContain('Add at least one fixed value.')

    const nameInput = el.querySelector(
      '[data-field="name"]',
    ) as HTMLInputElement
    nameInput.value = 'Bravo Draft'
    nameInput.dispatchEvent(new Event('input', { bubbles: true }))
    const textarea = el.querySelector(
      '[data-field="fixed-list"]',
    ) as HTMLTextAreaElement
    textarea.value = '20 12..5'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))

    expect(el.textContent ?? '').toContain('Name must be unique.')
    expect(el.textContent ?? '').toContain(
      "Could not read '12..5' as a weight.",
    )
  })

  // @verifies REQ-0935
  it('accepts spaces, commas, and line breaks in fixed-list values', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), mode: 'create', detail: null }

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    const nameInput = el.querySelector(
      '[data-field="name"]',
    ) as HTMLInputElement
    nameInput.value = 'Mixed Separators'
    nameInput.dispatchEvent(new Event('input', { bubbles: true }))
    const textarea = el.querySelector(
      '[data-field="fixed-list"]',
    ) as HTMLTextAreaElement
    textarea.value = '2.5, 5 7.5\n10'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      el.querySelector(
        '[data-ui-action="save-load-profile"]',
      ) as HTMLButtonElement
    ).click()

    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      )?.[0].detail.payload.request.definition,
    ).toEqual({
      kind: 'fixed_list',
      values: [2.5, 5, 7.5, 10],
    })
  })

  // @verifies REQ-0928
  it('emits delete requests for editable draft details', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfileEditorScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const deleteButton = el.querySelector(
      '[data-ui-action="delete-load-profile"]',
    ) as HTMLButtonElement | null
    deleteButton?.click()

    expect(
      handler.mock.calls.filter(
        (call) => call[0].detail.action === 'delete-configurator-load-profile',
      ),
    ).toHaveLength(1)
    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'delete-configurator-load-profile',
      )?.[0].detail.payload,
    ).toEqual({
      loadProfileId: 'profile-1',
    })
  })

  // @verifies REQ-0931, REQ-0932, REQ-0933, REQ-0940
  it('presents historical structure as read-only metadata and only emits rename save after warning confirmation', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfileEditorScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      detail: {
        ...createState().detail!,
        status: 'active',
      },
      loadProfiles: [
        {
          id: 'profile-1',
          name: 'Alpha Draft',
          status: 'active',
          definition_kind: 'fixed_list',
          weight_unit: 'KG',
          station_count: 1,
        },
      ],
    }

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    expect(el.querySelector('[data-field="weight-unit"]')).toBeNull()
    expect(el.querySelector('[data-field="definition-kind"]')).toBeNull()
    expect(el.querySelector('[data-field="fixed-list"]')).toBeNull()
    expect(el.textContent ?? '').toContain('20 KG · 25 KG · 30 KG')
    expect(el.textContent ?? '').not.toContain('Preview')

    const nameInput = el.querySelector(
      '[data-field="name"]',
    ) as HTMLInputElement
    nameInput.value = 'Alpha Historical'
    nameInput.dispatchEvent(new Event('input', { bubbles: true }))

    const saveButton = el.querySelector(
      '[data-ui-action="save-load-profile"]',
    ) as HTMLButtonElement
    saveButton.click()

    expect(
      handler.mock.calls.some(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      ),
    ).toBe(false)
    expect(el.textContent ?? '').toContain('historical workouts are understood')

    const keepEditingButton = Array.from(el.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Keep Editing',
    ) as HTMLButtonElement | undefined
    keepEditingButton?.click()

    expect(
      handler.mock.calls.some(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      ),
    ).toBe(false)
    expect(el.textContent ?? '').not.toContain(
      'historical workouts are understood',
    )

    const reopenedSaveButton = el.querySelector(
      '[data-ui-action="save-load-profile"]',
    ) as HTMLButtonElement | null
    reopenedSaveButton?.click()
    const confirmButton = el.querySelector(
      '.confirm-dialog [data-ui-action="save-load-profile"]',
    ) as HTMLButtonElement | null
    confirmButton?.click()

    expect(
      handler.mock.calls.filter(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      ),
    ).toHaveLength(1)
    expect(
      handler.mock.calls.find(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      )?.[0].detail.payload,
    ).toEqual({
      mode: 'edit',
      loadProfileId: 'profile-1',
      request: {
        name: 'Alpha Historical',
      },
    })
  })

  it('uses the shared detail header and does not render immutable values twice', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & {
      state: ConfiguratorLoadProfileEditorScreenState
    }
    document.body.append(el)
    el.state = createState()

    expect(el.querySelector('pb-side-menu')).toBeNull()
    expect(el.querySelector('.detail-back-button')).not.toBeNull()
    expect(
      el.querySelector('.configurator-load-profile-back-button'),
    ).toBeNull()
    expect(el.querySelector('[aria-label="Preview"]')).toBeNull()
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })
  const mountCreate = (): HTMLElement & {
    state: ConfiguratorLoadProfileEditorScreenState
  } => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = { ...createState(), mode: 'create', detail: null }
    return el
  }
  const typeInto = (el: HTMLElement, field: string, value: string): void => {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `[data-field="${field}"]`,
    )!
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const chooseDefinition = (el: HTMLElement, kind: string): void => {
    const select = el.querySelector<HTMLSelectElement>(
      '[data-field="definition-kind"]',
    )!
    select.value = kind
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const saveRequests = (handler: ReturnType<typeof vi.fn>): unknown[] =>
    handler.mock.calls
      .filter(
        (call) => call[0].detail.action === 'save-configurator-load-profile',
      )
      .map((call) => call[0].detail.payload.request)

  // @verifies REQ-0920, REQ-0924
  it('requires a name and trims it in the create request', () => {
    const el = mountCreate()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    typeInto(el, 'fixed-list', '10')
    typeInto(el, 'name', '   ')
    expect(el.textContent ?? '').toContain('Name is required.')
    expect(
      el.querySelector<HTMLButtonElement>(
        '[data-ui-action="save-load-profile"]',
      )!.disabled,
    ).toBe(true)

    typeInto(el, 'name', '  Padded  ')
    el.querySelector<HTMLButtonElement>(
      '[data-ui-action="save-load-profile"]',
    )!.click()

    expect(saveRequests(handler)).toEqual([
      {
        name: 'Padded',
        weight_unit: 'KG',
        definition: { kind: 'fixed_list', values: [10] },
      },
    ])
  })

  // @verifies REQ-0936, REQ-0937
  it('blocks saving a fixed list that is empty or has an unreadable value', () => {
    const el = mountCreate()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    typeInto(el, 'name', 'Valid Name')

    typeInto(el, 'fixed-list', ' ')
    expect(el.textContent ?? '').toContain('Add at least one fixed value.')
    typeInto(el, 'fixed-list', '10 abc')
    expect(el.textContent ?? '').toContain("Could not read 'abc' as a weight.")
    el.querySelector<HTMLButtonElement>(
      '[data-ui-action="save-load-profile"]',
    )!.click()

    expect(saveRequests(handler)).toEqual([])
  })

  // @verifies REQ-0938, REQ-0941
  it('requires a numeric minimum and a positive step for a formula and saves it as a formula', () => {
    const el = mountCreate()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    typeInto(el, 'name', 'Formula Draft')
    chooseDefinition(el, 'formula')
    expect(el.textContent ?? '').toContain('Formula minimum must be a number.')

    typeInto(el, 'formula-min', '20')
    expect(el.textContent ?? '').toContain(
      'Formula step must be a positive number.',
    )
    typeInto(el, 'formula-step', '0')
    expect(el.textContent ?? '').toContain(
      'Formula step must be a positive number.',
    )
    expect(
      el.querySelector<HTMLButtonElement>(
        '[data-ui-action="save-load-profile"]',
      )!.disabled,
    ).toBe(true)

    typeInto(el, 'formula-step', '2.5')
    const unit = el.querySelector<HTMLSelectElement>(
      '[data-field="weight-unit"]',
    )!
    unit.value = 'LBS'
    unit.dispatchEvent(new Event('change', { bubbles: true }))
    el.querySelector<HTMLButtonElement>(
      '[data-ui-action="save-load-profile"]',
    )!.click()

    expect(saveRequests(handler)).toEqual([
      {
        name: 'Formula Draft',
        weight_unit: 'LBS',
        definition: { kind: 'formula', min: 20, step: 2.5 },
      },
    ])
  })

  // @verifies REQ-0942
  it('enables saving an existing draft only for a valid changed name', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const saveDisabled = (): boolean =>
      el.querySelector<HTMLButtonElement>(
        '[data-ui-action="save-load-profile"]',
      )!.disabled

    expect(saveDisabled()).toBe(true)
    typeInto(el, 'name', 'Alpha Updated')
    expect(saveDisabled()).toBe(false)
    typeInto(el, 'name', '')
    expect(saveDisabled()).toBe(true)
    typeInto(el, 'name', 'Bravo Draft')
    expect(saveDisabled()).toBe(true)
  })

  // @verifies REQ-0927
  it('offers deletion only while the load profile is a Draft', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = createState()
    expect(
      el
        .querySelector('[data-ui-action="delete-load-profile"]')
        ?.textContent?.trim(),
    ).toBe('Delete Draft')

    for (const status of ['active', 'inactive'] as const) {
      el.state = {
        ...createState(),
        detail: { ...createState().detail!, status },
      }
      expect(
        el.querySelector('[data-ui-action="delete-load-profile"]'),
      ).toBeNull()
    }
  })

  // @verifies REQ-0925, REQ-0926
  it('locks the form while saving and keeps it open with the failure message', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = createState()
    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)
    typeInto(el, 'name', 'Alpha Updated')
    const save = (): HTMLButtonElement =>
      el.querySelector<HTMLButtonElement>(
        '[data-ui-action="save-load-profile"]',
      )!

    save().click()
    expect(save().textContent?.trim()).toBe('Saving...')
    expect(
      el.querySelector<HTMLInputElement>('[data-field="name"]')!.disabled,
    ).toBe(true)
    save().click()
    expect(saveRequests(handler)).toHaveLength(1)

    const saveEvent = handler.mock.calls.find(
      (call) => call[0].detail.action === 'save-configurator-load-profile',
    )![0]
    saveEvent.detail.respond({ ok: false, errorMessage: 'Name is taken.' })

    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Name is taken.',
    )
    expect(
      el.querySelector<HTMLInputElement>('[data-field="name"]')!.value,
    ).toBe('Alpha Updated')
    expect(
      el.querySelector<HTMLInputElement>('[data-field="name"]')!.disabled,
    ).toBe(false)
  })

  // @verifies REQ-0943
  it('keeps unsaved input across a refresh of the same profile and resets for another profile', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)
    el.state = createState()
    typeInto(el, 'name', 'Typed name')

    el.state = createState()
    expect(
      el.querySelector<HTMLInputElement>('[data-field="name"]')!.value,
    ).toBe('Typed name')

    el.state = {
      ...createState(),
      detail: {
        id: 'profile-2',
        name: 'Bravo Draft',
        status: 'new',
        weight_unit: 'LBS',
        station_count: 0,
        definition: { kind: 'formula', min: 5, step: 2.5 },
        possible_loads_kg: [],
      },
    }
    expect(
      el.querySelector<HTMLInputElement>('[data-field="name"]')!.value,
    ).toBe('Bravo Draft')
    expect(
      el.querySelector<HTMLInputElement>('[data-field="formula-min"]')!.value,
    ).toBe('5')
  })

  // @verifies REQ-0944
  it('replaces the form with a loading, error, or not-found message', () => {
    const el = document.createElement(
      pbConfiguratorLoadProfileEditorScreenTag,
    ) as HTMLElement & { state: ConfiguratorLoadProfileEditorScreenState }
    document.body.append(el)

    el.state = { ...createState(), isLoading: true }
    expect(el.querySelector('[role="status"]')?.textContent).toBe(
      'Loading load profile detail...',
    )
    expect(el.querySelector('[data-field="name"]')).toBeNull()

    el.state = { ...createState(), errorMessage: 'Unable to load profile.' }
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Unable to load profile.',
    )

    el.state = { ...createState(), detail: null }
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Unable to find that draft load profile right now.',
    )
  })
})
