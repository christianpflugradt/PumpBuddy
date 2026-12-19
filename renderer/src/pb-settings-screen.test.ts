import { requireFixtureValue } from '../test-support/fixtures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbSettingsScreenTag,
  registerPbSettingsScreen,
  type SettingsScreenState,
} from './pb-settings-screen'

describe('pb-settings-screen', () => {
  const originalTimeZone = process.env.TZ

  beforeEach(() => {
    process.env.TZ = originalTimeZone
    registerPbSettingsScreen()
  })

  afterEach(() => {
    process.env.TZ = originalTimeZone
  })

  const createState = (): SettingsScreenState => ({
    sessionUser: {
      id: 'f8e58e03-f5f2-4923-bec6-4d2c0ecdb126',
      displayName: 'Jordan',
      maxLoadKg: 200,
      setDropPercent: 12,
      progressionGapDays: 42,
      login: 'jordan-login',
      registrationDate: '2026-04-11T23:30:00.000Z',
      favoriteGymId: 'gym-1',
    },
    gyms: [
      { id: 'gym-1', name: 'Downtown' },
      { id: 'gym-2', name: 'North' },
    ],
  })

  const flush = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
  }

  // @verifies REQ-1129
  it('embeds the Strava section', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)

    el.state = createState()

    expect(el.querySelector('pb-strava-settings')).not.toBeNull()
  })

  // @verifies REQ-0649, REQ-0651
  it('renders session user fields with registration date before display name and editable entries after display name', () => {
    process.env.TZ = 'Asia/Dubai'

    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)

    el.state = createState()

    const text = el.textContent ?? ''
    expect(text).toContain('User login')
    expect(text).toContain('Display name')
    expect(text).toContain('Favorite gym')
    expect(text).toContain('Max load')
    expect(text).toContain('Password')
    expect(text).toContain('Registration date')
    expect(text).toContain('jordan-login')
    expect(text).toContain('Jordan')
    expect(text).toContain('Downtown')
    expect(text).toContain('200 kg')
    expect(text).toContain('********')
    expect(text).toContain('April 12, 2026')
    expect(text.indexOf('Registration date')).toBeLessThan(
      text.indexOf('Display name'),
    )
    expect(text.indexOf('Display name')).toBeLessThan(
      text.indexOf('Favorite gym'),
    )

    const registrationRow = Array.from(
      el.querySelectorAll('.settings-detail-row'),
    ).find((row) =>
      (row.textContent ?? '').includes('Registration date'),
    ) as HTMLElement
    expect(registrationRow.querySelector('button')).toBeNull()

    const displayNameRow = Array.from(
      el.querySelectorAll('.settings-detail-row'),
    ).find((row) =>
      (row.textContent ?? '').includes('Display name'),
    ) as HTMLElement
    expect(
      displayNameRow.querySelector(
        '[data-ui-action="enter-display-name-edit"]',
      ),
    ).toBeTruthy()
  })

  // @verifies REQ-0650
  it('uses unavailable fallback values when session user is missing', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)

    el.state = { sessionUser: null, gyms: [] }

    const text = el.textContent ?? ''
    expect(text).toContain('Unavailable')
    expect(text).toContain('Not set')
    expect(
      el.querySelector('.settings-set-drop-percent-text')?.textContent,
    ).toBe('Not set')
    expect(
      el.querySelector('.settings-progression-gap-days-text')?.textContent,
    ).toBe('Not set')
  })

  // @verifies REQ-0640
  it('toggles side menu from burger button', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    let menuShell = el.querySelector('.side-menu-shell') as HTMLElement
    expect(menuShell.classList.contains('is-open')).toBe(false)

    const toggle = el.querySelector(
      '[data-ui-action="toggle-side-menu"]',
    ) as HTMLButtonElement
    toggle.click()

    menuShell = el.querySelector('.side-menu-shell') as HTMLElement
    expect(menuShell.classList.contains('is-open')).toBe(true)
  })

  it('closes side menu when clicking outside menu panel', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const toggle = el.querySelector(
      '[data-ui-action="toggle-side-menu"]',
    ) as HTMLButtonElement
    toggle.click()

    let menuShell = el.querySelector('.side-menu-shell') as HTMLElement
    expect(menuShell.classList.contains('is-open')).toBe(true)

    document.body.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true }),
    )

    menuShell = el.querySelector('.side-menu-shell') as HTMLElement
    expect(menuShell.classList.contains('is-open')).toBe(false)
  })

  it('emits navigate-workout action from side menu entry', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const workoutEntry = el.querySelector(
      '[data-ui-action="navigate-workout"]',
    ) as HTMLButtonElement
    workoutEntry.click()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail.action).toBe(
      'navigate-workout',
    )
  })

  it('emits gyms and history navigation from side menu entries in menu order', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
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
      '[data-ui-action="navigate-history"]',
    ) as HTMLButtonElement
    const settingsEntry = el.querySelector(
      '[data-ui-action="close-side-menu"]',
    ) as HTMLButtonElement
    expect(workoutEntry).toBeTruthy()
    expect(progressEntry).toBeTruthy()
    expect(exercisesEntry).toBeTruthy()
    expect(gymsEntry).toBeTruthy()
    expect(historyEntry).toBeTruthy()
    expect(settingsEntry).toBeTruthy()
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

    gymsEntry.click()
    historyEntry.click()

    expect(handler).toHaveBeenCalledTimes(2)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail.action).toBe(
      'navigate-gyms',
    )
    expect(requireFixtureValue(handler.mock.calls[1])[0].detail.action).toBe(
      'navigate-history',
    )
  })

  it('emits logout action from side menu entry', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const logoutEntry = el.querySelector(
      '[data-ui-action="logout"]',
    ) as HTMLButtonElement
    logoutEntry.click()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail.action).toBe(
      'logout',
    )
  })

  it('emits navigate-about action from side menu entry and keeps About above logout', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const handler = vi.fn()
    el.addEventListener('pb-ui-action', handler)

    const aboutEntry = el.querySelector(
      '[data-ui-action="navigate-about"]',
    ) as HTMLButtonElement
    const logoutEntry = el.querySelector(
      '[data-ui-action="logout"]',
    ) as HTMLButtonElement
    expect(aboutEntry).toBeTruthy()
    expect(logoutEntry).toBeTruthy()
    expect(
      aboutEntry.compareDocumentPosition(logoutEntry) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    aboutEntry.click()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(requireFixtureValue(handler.mock.calls[0])[0].detail.action).toBe(
      'navigate-about',
    )
  })

  // @verifies REQ-0640
  it('closes side menu when clicking settings entry while already on settings screen', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const toggle = el.querySelector(
      '[data-ui-action="toggle-side-menu"]',
    ) as HTMLButtonElement
    toggle.click()

    let menuShell = el.querySelector('.side-menu-shell') as HTMLElement
    expect(menuShell.classList.contains('is-open')).toBe(true)

    const settingsEntry = el.querySelector(
      '[data-ui-action="close-side-menu"]',
    ) as HTMLButtonElement
    settingsEntry.click()

    menuShell = el.querySelector('.side-menu-shell') as HTMLElement
    expect(menuShell.classList.contains('is-open')).toBe(false)
  })

  // @verifies REQ-0652
  it('enters display-name edit mode from the pen button and exits after save success', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-display-name-edit"]',
    ) as HTMLButtonElement
    expect(penButton.querySelector('svg[data-icon="pen"]')).not.toBeNull()
    penButton.click()

    const draftInput = el.querySelector(
      '[data-ui-input="display-name-draft"]',
    ) as HTMLInputElement
    expect(draftInput).toBeTruthy()
    expect(
      el.querySelector('[data-ui-action="save-display-name-edit"]'),
    ).toBeTruthy()
    expect(
      el.querySelector('[data-ui-action="discard-display-name-edit"]'),
    ).toBeTruthy()

    draftInput.value = 'Jordan Prime'
    draftInput.dispatchEvent(new Event('input', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-display-name') {
        return
      }

      event.preventDefault()
      customEvent.detail.respond?.({ ok: true })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-display-name-edit"]',
    ) as HTMLButtonElement
    saveButton.click()
    await flush()

    expect(el.querySelector('[data-ui-input="display-name-draft"]')).toBeNull()
    expect(el.textContent ?? '').toContain('Jordan Prime')
    const editButton = el.querySelector(
      '[data-ui-action="enter-display-name-edit"]',
    ) as HTMLButtonElement
    expect(editButton.querySelector('svg[data-icon="pen"]')).not.toBeNull()
  })

  // @verifies REQ-0653
  it('exits display-name edit mode and restores previous value after discard', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-display-name-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftInput = el.querySelector(
      '[data-ui-input="display-name-draft"]',
    ) as HTMLInputElement
    draftInput.value = 'Changed Name'
    draftInput.dispatchEvent(new Event('input', { bubbles: true }))

    const discardButton = el.querySelector(
      '[data-ui-action="discard-display-name-edit"]',
    ) as HTMLButtonElement
    discardButton.click()

    expect(el.querySelector('[data-ui-input="display-name-draft"]')).toBeNull()
    expect(el.textContent ?? '').toContain('Jordan')
    expect(el.textContent ?? '').not.toContain('Changed Name')
  })

  // @verifies REQ-0654
  it('keeps edit mode open with draft value after display-name save failure', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-display-name-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftInput = el.querySelector(
      '[data-ui-input="display-name-draft"]',
    ) as HTMLInputElement
    draftInput.value = 'Jordan Retry'
    draftInput.dispatchEvent(new Event('input', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-display-name') {
        return
      }

      event.preventDefault()
      customEvent.detail.respond?.({
        ok: false,
        errorMessage: 'Unable to save display name right now.',
      })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-display-name-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.classList.contains('nav-button-primary')).toBe(true)
    saveButton.click()
    await flush()

    const retryInput = el.querySelector(
      '[data-ui-input="display-name-draft"]',
    ) as HTMLInputElement
    expect(retryInput).toBeTruthy()
    expect(retryInput.value).toBe('Jordan Retry')
    expect(el.textContent ?? '').toContain(
      'Unable to save display name right now.',
    )
    expect(
      el.querySelector('[data-ui-action="save-display-name-edit"]'),
    ).toBeTruthy()
    const discardButton = el.querySelector(
      '[data-ui-action="discard-display-name-edit"]',
    ) as HTMLButtonElement
    expect(discardButton).toBeTruthy()
    expect(discardButton.classList.contains('nav-button-secondary')).toBe(true)
  })

  // @verifies REQ-0652
  it('enters favorite-gym edit mode and exits after save success', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-favorite-gym-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftSelect = el.querySelector(
      '[data-ui-input="favorite-gym-draft"]',
    ) as HTMLSelectElement
    expect(draftSelect).toBeTruthy()
    expect(draftSelect.classList.contains('start-select')).toBe(true)
    expect(draftSelect.classList.contains('settings-favorite-gym-select')).toBe(
      true,
    )
    draftSelect.value = 'gym-2'
    draftSelect.dispatchEvent(new Event('change', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-favorite-gym') {
        return
      }

      event.preventDefault()
      customEvent.detail.respond?.({ ok: true })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-favorite-gym-edit"]',
    ) as HTMLButtonElement
    saveButton.click()
    await flush()

    expect(el.querySelector('[data-ui-input="favorite-gym-draft"]')).toBeNull()
    expect(el.textContent ?? '').toContain('North')
  })

  // @verifies REQ-0653
  it('exits favorite-gym edit mode and restores previous value after discard', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-favorite-gym-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftSelect = el.querySelector(
      '[data-ui-input="favorite-gym-draft"]',
    ) as HTMLSelectElement
    draftSelect.value = 'gym-2'
    draftSelect.dispatchEvent(new Event('change', { bubbles: true }))

    const discardButton = el.querySelector(
      '[data-ui-action="discard-favorite-gym-edit"]',
    ) as HTMLButtonElement
    discardButton.click()

    expect(el.querySelector('[data-ui-input="favorite-gym-draft"]')).toBeNull()
    expect(el.textContent ?? '').toContain('Downtown')
    expect(el.textContent ?? '').not.toContain('North')
  })

  // @verifies REQ-0654
  it('keeps favorite-gym edit mode open after save failure', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-favorite-gym-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftSelect = el.querySelector(
      '[data-ui-input="favorite-gym-draft"]',
    ) as HTMLSelectElement
    draftSelect.value = 'gym-2'
    draftSelect.dispatchEvent(new Event('change', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-favorite-gym') {
        return
      }

      event.preventDefault()
      customEvent.detail.respond?.({
        ok: false,
        errorMessage: 'Unable to save favorite gym right now.',
      })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-favorite-gym-edit"]',
    ) as HTMLButtonElement
    saveButton.click()
    await flush()

    const retrySelect = el.querySelector(
      '[data-ui-input="favorite-gym-draft"]',
    ) as HTMLSelectElement
    expect(retrySelect).toBeTruthy()
    expect(retrySelect.value).toBe('gym-2')
    expect(el.textContent ?? '').toContain(
      'Unable to save favorite gym right now.',
    )
  })

  // @verifies REQ-0652
  it('enters max-load edit mode and exits after save success', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-max-load-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    expect(draftInput).toBeTruthy()
    expect(draftInput.type).toBe('text')
    expect(draftInput.inputMode).toBe('numeric')
    expect(draftInput.pattern).toBe('[0-9]*')
    draftInput.value = '275'
    draftInput.dispatchEvent(new Event('input', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        payload?: { maxLoadKg?: number }
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-max-load') {
        return
      }

      event.preventDefault()
      expect(customEvent.detail.payload?.maxLoadKg).toBe(275)
      customEvent.detail.respond?.({ ok: true })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(false)
    saveButton.click()
    await flush()

    expect(el.querySelector('[data-ui-input="max-load-draft"]')).toBeNull()
    expect(el.textContent ?? '').toContain('275 kg')
  })

  // @verifies REQ-0657
  it('keeps max-load save action available while showing inline validation hints for invalid input', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-max-load-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    let saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    const actionHandler = vi.fn()
    el.addEventListener('pb-ui-action', actionHandler)

    draftInput.value = '99'
    draftInput.dispatchEvent(new Event('input', { bubbles: true }))
    expect(saveButton.disabled).toBe(false)
    expect(el.textContent ?? '').toContain(
      'Max load must be between 100 and 999 kg.',
    )
    saveButton.click()
    expect(
      actionHandler.mock.calls.some(
        ([event]) =>
          (event as CustomEvent<{ action?: string }>).detail?.action ===
          'save-max-load',
      ),
    ).toBe(false)

    const decimalDraftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    decimalDraftInput.value = '200.25'
    decimalDraftInput.dispatchEvent(new Event('input', { bubbles: true }))
    expect(saveButton.disabled).toBe(false)
    expect(el.textContent ?? '').toContain(
      'Max load must be a whole number in kg.',
    )
    saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    saveButton.click()
    expect(
      actionHandler.mock.calls.some(
        ([event]) =>
          (event as CustomEvent<{ action?: string }>).detail?.action ===
          'save-max-load',
      ),
    ).toBe(false)

    const localizedDecimalDraftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    localizedDecimalDraftInput.value = '200,25'
    localizedDecimalDraftInput.dispatchEvent(
      new Event('input', { bubbles: true }),
    )
    saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(false)
    expect(el.textContent ?? '').toContain(
      'Max load must be a whole number in kg.',
    )

    const minBoundaryDraftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    minBoundaryDraftInput.value = '100'
    minBoundaryDraftInput.dispatchEvent(new Event('input', { bubbles: true }))
    saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(false)
    expect(el.textContent ?? '').not.toContain(
      'Max load must be a whole number in kg.',
    )
    expect(el.textContent ?? '').not.toContain(
      'Max load must be between 100 and 999 kg.',
    )

    const maxBoundaryDraftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    maxBoundaryDraftInput.value = '999'
    maxBoundaryDraftInput.dispatchEvent(new Event('input', { bubbles: true }))
    saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(false)
  })

  // @verifies REQ-0658
  it('shows Not set for unset max-load and keeps edit field empty until a value is entered', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = {
      ...createState(),
      sessionUser: {
        ...createState().sessionUser!,
        maxLoadKg: undefined,
      },
    }

    expect(el.textContent ?? '').toContain('Not set')

    const penButton = el.querySelector(
      '[data-ui-action="enter-max-load-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    expect(draftInput.value).toBe('')
  })

  it('uses display-name parity classes for max-load edit controls', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const maxLoadPenButton = el.querySelector(
      '[data-ui-action="enter-max-load-edit"]',
    ) as HTMLButtonElement
    expect(maxLoadPenButton.classList.contains('settings-max-load-edit')).toBe(
      true,
    )
    expect(
      maxLoadPenButton.querySelector('svg[data-icon="pen"]'),
    ).not.toBeNull()

    maxLoadPenButton.click()

    const actions = el.querySelector(
      '.settings-max-load-actions',
    ) as HTMLElement
    expect(actions).toBeTruthy()
    const saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    const discardButton = el.querySelector(
      '[data-ui-action="discard-max-load-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.classList.contains('action-button')).toBe(true)
    expect(saveButton.classList.contains('nav-button-primary')).toBe(true)
    expect(discardButton.classList.contains('action-button')).toBe(true)
    expect(discardButton.classList.contains('nav-button-secondary')).toBe(true)
  })

  // @verifies REQ-0654
  it('keeps max-load edit mode open after save failure', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-max-load-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const draftInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    draftInput.value = '250'
    draftInput.dispatchEvent(new Event('input', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-max-load') {
        return
      }

      event.preventDefault()
      customEvent.detail.respond?.({
        ok: false,
        errorMessage: 'Unable to save max load right now.',
      })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    ) as HTMLButtonElement
    saveButton.click()
    await flush()

    const retryInput = el.querySelector(
      '[data-ui-input="max-load-draft"]',
    ) as HTMLInputElement
    expect(retryInput).toBeTruthy()
    expect(retryInput.value).toBe('250')
    expect(el.textContent ?? '').toContain('Unable to save max load right now.')
  })

  // @verifies REQ-0661
  it('shows password mismatch validation and blocks save until values match', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const actionHandler = vi.fn()
    el.addEventListener('pb-ui-action', actionHandler)

    const penButton = el.querySelector(
      '[data-ui-action="enter-password-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const currentInput = el.querySelector(
      '[data-ui-input="password-current-draft"]',
    ) as HTMLInputElement
    currentInput.value = 'old-secret'
    currentInput.dispatchEvent(new Event('input', { bubbles: true }))

    const newInput = el.querySelector(
      '[data-ui-input="password-new-draft"]',
    ) as HTMLInputElement
    newInput.value = 'new-secret'
    newInput.dispatchEvent(new Event('input', { bubbles: true }))

    const confirmInput = el.querySelector(
      '[data-ui-input="password-confirm-draft"]',
    ) as HTMLInputElement
    confirmInput.value = 'different-secret'
    confirmInput.dispatchEvent(new Event('input', { bubbles: true }))

    const saveButton = el.querySelector(
      '[data-ui-action="save-password-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(true)
    expect(el.textContent ?? '').toContain(
      'New password and confirmation must match.',
    )
    saveButton.click()
    expect(
      actionHandler.mock.calls.some(
        ([event]) =>
          (event as CustomEvent<{ action?: string }>).detail?.action ===
          'save-password',
      ),
    ).toBe(false)

    const refreshedConfirmInput = el.querySelector(
      '[data-ui-input="password-confirm-draft"]',
    ) as HTMLInputElement
    refreshedConfirmInput.value = 'new-secret'
    refreshedConfirmInput.dispatchEvent(new Event('input', { bubbles: true }))

    const enabledSaveButton = el.querySelector(
      '[data-ui-action="save-password-edit"]',
    ) as HTMLButtonElement
    expect(enabledSaveButton.disabled).toBe(false)
  })

  // @verifies REQ-0666
  it('keeps focus in password inputs while typing', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-password-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const newInput = el.querySelector(
      '[data-ui-input="password-new-draft"]',
    ) as HTMLInputElement
    newInput.focus()
    expect(document.activeElement).toBe(newInput)

    newInput.value = 'new-secr'
    newInput.dispatchEvent(new Event('input', { bubbles: true }))
    expect(newInput.isConnected).toBe(true)
    expect(document.activeElement).toBe(newInput)

    newInput.value = 'new-secret'
    newInput.dispatchEvent(new Event('input', { bubbles: true }))
    expect(document.activeElement).toBe(newInput)
  })

  // @verifies REQ-0660
  it('shows minimum-length validation and blocks save until new password has at least 8 characters', () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const actionHandler = vi.fn()
    el.addEventListener('pb-ui-action', actionHandler)

    const penButton = el.querySelector(
      '[data-ui-action="enter-password-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const currentInput = el.querySelector(
      '[data-ui-input="password-current-draft"]',
    ) as HTMLInputElement
    currentInput.value = 'old-secret'
    currentInput.dispatchEvent(new Event('input', { bubbles: true }))

    const newInput = el.querySelector(
      '[data-ui-input="password-new-draft"]',
    ) as HTMLInputElement
    newInput.value = '1234567'
    newInput.dispatchEvent(new Event('input', { bubbles: true }))

    const confirmInput = el.querySelector(
      '[data-ui-input="password-confirm-draft"]',
    ) as HTMLInputElement
    confirmInput.value = '1234567'
    confirmInput.dispatchEvent(new Event('input', { bubbles: true }))

    const saveButton = el.querySelector(
      '[data-ui-action="save-password-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(true)
    expect(el.textContent ?? '').toContain(
      'New password must be at least 8 characters.',
    )
    saveButton.click()
    expect(
      actionHandler.mock.calls.some(
        ([event]) =>
          (event as CustomEvent<{ action?: string }>).detail?.action ===
          'save-password',
      ),
    ).toBe(false)

    const refreshedNewInput = el.querySelector(
      '[data-ui-input="password-new-draft"]',
    ) as HTMLInputElement
    refreshedNewInput.value = '12345678'
    refreshedNewInput.dispatchEvent(new Event('input', { bubbles: true }))
    const refreshedConfirmInput = el.querySelector(
      '[data-ui-input="password-confirm-draft"]',
    ) as HTMLInputElement
    refreshedConfirmInput.value = '12345678'
    refreshedConfirmInput.dispatchEvent(new Event('input', { bubbles: true }))

    const enabledSaveButton = el.querySelector(
      '[data-ui-action="save-password-edit"]',
    ) as HTMLButtonElement
    expect(enabledSaveButton.disabled).toBe(false)
    expect(el.textContent ?? '').not.toContain(
      'New password must be at least 8 characters.',
    )
  })

  // @verifies REQ-0662
  it('returns to read-only password mode and shows success feedback after save', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-password-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const currentInput = el.querySelector(
      '[data-ui-input="password-current-draft"]',
    ) as HTMLInputElement
    const newInput = el.querySelector(
      '[data-ui-input="password-new-draft"]',
    ) as HTMLInputElement
    const confirmInput = el.querySelector(
      '[data-ui-input="password-confirm-draft"]',
    ) as HTMLInputElement
    currentInput.value = 'old-secret'
    currentInput.dispatchEvent(new Event('input', { bubbles: true }))
    newInput.value = 'new-secret'
    newInput.dispatchEvent(new Event('input', { bubbles: true }))
    confirmInput.value = 'new-secret'
    confirmInput.dispatchEvent(new Event('input', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-password') {
        return
      }

      event.preventDefault()
      customEvent.detail.respond?.({ ok: true })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-password-edit"]',
    ) as HTMLButtonElement
    saveButton.click()
    await flush()

    expect(
      el.querySelector('[data-ui-input="password-current-draft"]'),
    ).toBeNull()
    expect(el.textContent ?? '').toContain('********')
    expect(el.textContent ?? '').toContain('Password updated successfully.')
  })

  // @verifies REQ-0663
  it('returns to read-only password mode and shows error feedback after save failure', async () => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = createState()

    const penButton = el.querySelector(
      '[data-ui-action="enter-password-edit"]',
    ) as HTMLButtonElement
    penButton.click()

    const currentInput = el.querySelector(
      '[data-ui-input="password-current-draft"]',
    ) as HTMLInputElement
    const newInput = el.querySelector(
      '[data-ui-input="password-new-draft"]',
    ) as HTMLInputElement
    const confirmInput = el.querySelector(
      '[data-ui-input="password-confirm-draft"]',
    ) as HTMLInputElement
    currentInput.value = 'old-secret'
    currentInput.dispatchEvent(new Event('input', { bubbles: true }))
    newInput.value = 'new-secret'
    newInput.dispatchEvent(new Event('input', { bubbles: true }))
    confirmInput.value = 'new-secret'
    confirmInput.dispatchEvent(new Event('input', { bubbles: true }))

    el.addEventListener('pb-ui-action', (event: Event) => {
      const customEvent = event as CustomEvent<{
        action?: string
        respond?: (result: { ok: boolean; errorMessage?: string }) => void
      }>
      if (customEvent.detail?.action !== 'save-password') {
        return
      }

      event.preventDefault()
      customEvent.detail.respond?.({
        ok: false,
        errorMessage: 'Current password is incorrect.',
      })
    })

    const saveButton = el.querySelector(
      '[data-ui-action="save-password-edit"]',
    ) as HTMLButtonElement
    saveButton.click()
    await flush()

    expect(
      el.querySelector('[data-ui-input="password-current-draft"]'),
    ).toBeNull()
    expect(el.textContent ?? '').toContain('Current password is incorrect.')
  })

  const mountSettings = (
    state: SettingsScreenState = createState(),
  ): HTMLElement & { state: SettingsScreenState } => {
    const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
      state: SettingsScreenState
    }
    document.body.append(el)
    el.state = state
    return el
  }

  const clickAction = (el: HTMLElement, action: string): void => {
    ;(
      el.querySelector(`[data-ui-action="${action}"]`) as HTMLButtonElement
    ).click()
  }

  const typeInto = (el: HTMLElement, input: string, value: string): void => {
    const field = el.querySelector(
      `[data-ui-input="${input}"]`,
    ) as HTMLInputElement
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const recordSaveRequests = (el: HTMLElement, action: string): string[] => {
    const requests: string[] = []
    el.addEventListener('pb-ui-action', (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string }>).detail
      if (detail?.action === action) {
        requests.push(action)
      }
    })
    return requests
  }

  const holdSaveRequests = (el: HTMLElement, action: string): void => {
    el.addEventListener('pb-ui-action', (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string }>).detail
      if (detail?.action === action) {
        event.preventDefault()
      }
    })
  }

  const suggestionPreferences = [
    {
      field: 'set-drop-percent',
      key: 'setDropPercent',
      label: 'Set drop',
      inputLabel: 'Set drop in percent',
      description:
        'The percentage by which reps can drop in each later set and still count toward raising the load.',
      current: 12,
      valid: 0,
      suffix: '%',
      invalid: ['30.5', '31', '-1', ''] as const,
      wholeNumberError: 'Set drop must be a whole percentage.',
      boundsError: 'Set drop must be between 0 and 30%.',
    },
    {
      field: 'progression-gap-days',
      key: 'progressionGapDays',
      label: 'Progression gap',
      inputLabel: 'Progression gap in days',
      description:
        'After a break longer than this many days, the suggestion repeats the last session for the exercise.',
      current: 42,
      valid: 365,
      suffix: ' days',
      invalid: ['1.5', '366', '0', ''] as const,
      wholeNumberError: 'Progression gap must be a whole number of days.',
      boundsError: 'Progression gap must be between 1 and 365 days.',
    },
  ]

  // @verifies REQ-0649, REQ-1197, REQ-1198
  it.each(suggestionPreferences)(
    'shows and saves $label',
    async (preference) => {
      const {
        field,
        key,
        label,
        inputLabel,
        description,
        current,
        valid,
        suffix,
      } = preference
      const el = mountSettings()
      const labels = Array.from(
        el.querySelectorAll('.settings-detail-key'),
        (node) => node.textContent,
      )
      expect(labels.slice(-4)).toEqual([
        'Max load',
        'Set drop',
        'Progression gap',
        'Password',
      ])
      expect(el.querySelector(`.settings-${field}-text`)?.textContent).toBe(
        `${current}${suffix}`,
      )
      expect(el.textContent).toContain(description)
      const save = vi.fn()
      el.addEventListener('pb-ui-action', (event) => {
        const detail = (event as CustomEvent).detail
        if (detail.action === `save-${field}`) {
          save(detail.payload)
        }
      })

      clickAction(el, `enter-${field}-edit`)
      const input = el.querySelector<HTMLInputElement>(
        `[aria-label="${inputLabel}"]`,
      )
      expect(input?.value).toBe(String(current))
      expect(
        el.querySelector(`#${input?.getAttribute('aria-describedby')}`)
          ?.textContent,
      ).toBe(description)
      typeInto(el, `${field}-draft`, String(valid))
      clickAction(el, `save-${field}-edit`)
      await flush()

      expect(save).toHaveBeenCalledExactlyOnceWith({ [key]: valid })
      expect(el.querySelector(`[data-ui-input="${field}-draft"]`)).toBeNull()
      expect(el.querySelector(`.settings-${field}-text`)?.textContent).toBe(
        `${valid}${suffix}`,
      )
      expect(
        el.querySelector(`[aria-label="Edit ${label.toLowerCase()}"]`),
      ).toBeTruthy()
    },
  )

  // @verifies REQ-1199
  it.each(suggestionPreferences)(
    'validates $label drafts inline before requesting a save',
    (preference) => {
      const { field, invalid, wholeNumberError, boundsError, current } =
        preference
      const el = mountSettings()
      const requests = recordSaveRequests(el, `save-${field}`)
      const [decimal, tooHigh, tooLow, blank] = invalid
      const alert = () =>
        el.querySelector(`.settings-${field}-editor [role="alert"]`)

      clickAction(el, `enter-${field}-edit`)
      for (const [draft, message] of [
        [decimal, wholeNumberError],
        [tooHigh, boundsError],
        [tooLow, boundsError],
        [blank, boundsError],
      ] as const) {
        typeInto(el, `${field}-draft`, draft)
        expect(alert()?.textContent).toBe(message)
        clickAction(el, `save-${field}-edit`)
        expect(alert()?.textContent).toBe(message)
      }
      expect(requests).toEqual([])

      typeInto(el, `${field}-draft`, String(current))
      expect(alert()).toBeNull()
    },
  )

  // @verifies REQ-0655
  it('does not allow saving a blank display name', () => {
    const el = mountSettings()
    const requests = recordSaveRequests(el, 'save-display-name')

    clickAction(el, 'enter-display-name-edit')
    typeInto(el, 'display-name-draft', '   ')

    const saveButton = el.querySelector(
      '[data-ui-action="save-display-name-edit"]',
    ) as HTMLButtonElement
    expect(saveButton.disabled).toBe(true)
    saveButton.click()
    expect(requests).toEqual([])
    expect(
      el.querySelector('[data-ui-input="display-name-draft"]'),
    ).toBeTruthy()
  })

  // @verifies REQ-0656
  it('offers the gyms and a no-favorite choice and requires a changed selection to save', () => {
    const el = mountSettings()

    clickAction(el, 'enter-favorite-gym-edit')

    const select = el.querySelector(
      '[data-ui-input="favorite-gym-draft"]',
    ) as HTMLSelectElement
    expect(
      Array.from(select.options).map((option) => [
        option.value,
        option.textContent?.trim(),
      ]),
    ).toEqual([
      ['', 'No favorite gym'],
      ['gym-1', 'Downtown'],
      ['gym-2', 'North'],
    ])
    expect(select.value).toBe('gym-1')

    const saveButton = (): HTMLButtonElement =>
      el.querySelector(
        '[data-ui-action="save-favorite-gym-edit"]',
      ) as HTMLButtonElement
    expect(saveButton().disabled).toBe(true)

    select.value = 'gym-2'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(saveButton().disabled).toBe(false)

    select.value = ''
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(saveButton().disabled).toBe(false)

    select.value = 'gym-1'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(saveButton().disabled).toBe(true)
  })

  // @verifies REQ-0653
  it('exits max-load edit mode and restores the previous value after discard', () => {
    const el = mountSettings()

    clickAction(el, 'enter-max-load-edit')
    typeInto(el, 'max-load-draft', '350')
    clickAction(el, 'discard-max-load-edit')

    expect(el.querySelector('[data-ui-input="max-load-draft"]')).toBeNull()
    expect(el.textContent ?? '').toContain('200 kg')
    expect(el.textContent ?? '').not.toContain('350 kg')
  })

  // @verifies REQ-0659
  it('does not request a save when the max load is unchanged', () => {
    const el = mountSettings()
    const requests = recordSaveRequests(el, 'save-max-load')

    clickAction(el, 'enter-max-load-edit')
    clickAction(el, 'save-max-load-edit')

    expect(requests).toEqual([])
    expect(el.querySelector('[data-ui-input="max-load-draft"]')).toBeNull()
    expect(el.textContent ?? '').toContain('200 kg')
  })

  // @verifies REQ-0664, REQ-0665
  it('masks password fields, hints autocomplete and keeps no draft after discarding', () => {
    const el = mountSettings()

    clickAction(el, 'enter-password-edit')

    const field = (name: string): HTMLInputElement =>
      el.querySelector(`[data-ui-input="${name}"]`) as HTMLInputElement
    expect(field('password-current-draft').type).toBe('password')
    expect(field('password-new-draft').type).toBe('password')
    expect(field('password-confirm-draft').type).toBe('password')
    expect(field('password-current-draft').getAttribute('autocomplete')).toBe(
      'current-password',
    )
    expect(field('password-new-draft').getAttribute('autocomplete')).toBe(
      'new-password',
    )
    expect(field('password-confirm-draft').getAttribute('autocomplete')).toBe(
      'new-password',
    )

    typeInto(el, 'password-current-draft', 'old-secret')
    typeInto(el, 'password-new-draft', 'new-secret')
    typeInto(el, 'password-confirm-draft', 'new-secret')
    clickAction(el, 'discard-password-edit')
    expect(el.textContent ?? '').toContain('********')
    expect(el.querySelector('[data-ui-input="password-new-draft"]')).toBeNull()

    clickAction(el, 'enter-password-edit')
    expect(field('password-current-draft').value).toBe('')
    expect(field('password-new-draft').value).toBe('')
    expect(field('password-confirm-draft').value).toBe('')
  })

  // @verifies REQ-0667
  it('locks the edit controls while a save is pending', async () => {
    const el = mountSettings()
    const disabledWhileSaving = (action: string, input: string): void => {
      const saveButton = el.querySelector(
        `[data-ui-action="save-${action}-edit"]`,
      ) as HTMLButtonElement
      expect(saveButton.disabled).toBe(true)
      expect(saveButton.textContent?.trim()).toBe('Saving...')
      expect(
        (
          el.querySelector(
            `[data-ui-action="discard-${action}-edit"]`,
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true)
      expect(
        (el.querySelector(`[data-ui-input="${input}"]`) as HTMLInputElement)
          .disabled,
      ).toBe(true)
    }

    holdSaveRequests(el, 'save-display-name')
    clickAction(el, 'enter-display-name-edit')
    typeInto(el, 'display-name-draft', 'Jordan Prime')
    clickAction(el, 'save-display-name-edit')
    await flush()
    disabledWhileSaving('display-name', 'display-name-draft')

    holdSaveRequests(el, 'save-max-load')
    clickAction(el, 'enter-max-load-edit')
    typeInto(el, 'max-load-draft', '250')
    clickAction(el, 'save-max-load-edit')
    await flush()
    disabledWhileSaving('max-load', 'max-load-draft')

    holdSaveRequests(el, 'save-favorite-gym')
    clickAction(el, 'enter-favorite-gym-edit')
    const select = el.querySelector(
      '[data-ui-input="favorite-gym-draft"]',
    ) as HTMLSelectElement
    select.value = 'gym-2'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    clickAction(el, 'save-favorite-gym-edit')
    await flush()
    disabledWhileSaving('favorite-gym', 'favorite-gym-draft')

    holdSaveRequests(el, 'save-password')
    clickAction(el, 'enter-password-edit')
    typeInto(el, 'password-current-draft', 'old-secret')
    typeInto(el, 'password-new-draft', 'new-secret')
    typeInto(el, 'password-confirm-draft', 'new-secret')
    clickAction(el, 'save-password-edit')
    await flush()
    disabledWhileSaving('password', 'password-new-draft')
  })

  // @verifies REQ-0668
  it('renders profile values as text and never as markup', () => {
    const el = mountSettings({
      sessionUser: {
        id: 'user-1',
        displayName: '<img src=x onerror=alert(1)>',
        login: '<b>login</b>',
        registrationDate: '2026-04-11T23:30:00.000Z',
        favoriteGymId: 'gym-1',
      },
      gyms: [{ id: 'gym-1', name: '<i>Gym</i>' }],
    })

    const details = el.querySelector('.settings-details') as HTMLElement
    expect(details.querySelector('img')).toBeNull()
    expect(details.querySelector('b')).toBeNull()
    expect(details.querySelector('i')).toBeNull()
    expect(details.textContent ?? '').toContain('<b>login</b>')
    expect(details.textContent ?? '').toContain('<i>Gym</i>')
  })
})
