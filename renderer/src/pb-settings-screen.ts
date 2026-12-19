import type { GymSummary } from './workout-contract'
import type { SessionUser } from './workout-types'
import { escapeHtml } from './escape-html'
import {
  renderDisplayNameField,
  renderFavoriteGymField,
  renderNumericField,
  renderPasswordField,
} from './pb-settings-screen-fields'
import { dispatchUiAction, findClickedAction } from './ui-action-events'
import './pb-side-menu'
import {
  pbStravaSettingsTag,
  registerPbStravaSettings,
} from './pb-strava-settings'

export const pbSettingsScreenTag = 'pb-settings-screen'

const NEW_PASSWORD_MIN_LENGTH = 8
const NEW_PASSWORD_MIN_LENGTH_ERROR = `New password must be at least ${NEW_PASSWORD_MIN_LENGTH} characters.`
const PASSWORD_MISMATCH_ERROR = 'New password and confirmation must match.'
const numericFields = {
  'max-load': {
    key: 'maxLoadKg',
    label: 'Max load',
    inputLabel: 'Max load in kilograms',
    min: 100,
    max: 999,
    suffix: ' kg',
    wholeNumber: 'a whole number in kg',
  },
  'set-drop-percent': {
    key: 'setDropPercent',
    label: 'Set drop',
    inputLabel: 'Set drop in percent',
    min: 0,
    max: 30,
    suffix: '%',
    wholeNumber: 'a whole percentage',
    defaultValue: 10,
    description:
      'The percentage by which reps can drop in each later set and still count toward raising the load.',
  },
  'progression-gap-days': {
    key: 'progressionGapDays',
    label: 'Progression gap',
    inputLabel: 'Progression gap in days',
    min: 1,
    max: 365,
    suffix: ' days',
    wholeNumber: 'a whole number of days',
    defaultValue: 28,
    description:
      'After a break longer than this many days, the suggestion repeats the last session for the exercise.',
  },
} as const

type NumericField = keyof typeof numericFields
const numericFieldNames = Object.keys(numericFields) as NumericField[]

type NumericEditor = {
  draft: string
  isSaving: boolean
  saveError: string | null
}

const formatRegistrationDate = (value: string | undefined): string => {
  if (!value) {
    return 'Unavailable'
  }

  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return 'Unavailable'
  }

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(parsed)
}

export type SettingsScreenState = {
  sessionUser: SessionUser | null
  gyms: GymSummary[]
}

type SideMenuUiAction =
  | 'toggle-side-menu'
  | 'close-side-menu'
  | 'navigate-workout'
  | 'navigate-progress'
  | 'navigate-exercises'
  | 'navigate-training-plans'
  | 'navigate-gyms'
  | 'navigate-history'
  | 'navigate-about'
  | 'logout'
type DisplayNameUiAction =
  | 'enter-display-name-edit'
  | 'save-display-name-edit'
  | 'discard-display-name-edit'
type FavoriteGymUiAction =
  | 'enter-favorite-gym-edit'
  | 'save-favorite-gym-edit'
  | 'discard-favorite-gym-edit'
type PasswordUiAction =
  | 'enter-password-edit'
  | 'save-password-edit'
  | 'discard-password-edit'
type UiAction =
  | `${'enter' | 'save' | 'discard'}-${NumericField}-edit`
  | SideMenuUiAction
  | DisplayNameUiAction
  | FavoriteGymUiAction
  | PasswordUiAction

type SaveResult = {
  ok: boolean
  errorMessage?: string
}

type SaveDisplayNameUiActionDetail = {
  action: 'save-display-name'
  payload: {
    displayName: string
  }
  respond: (result: SaveResult) => void
}

type SaveFavoriteGymUiActionDetail = {
  action: 'save-favorite-gym'
  payload: {
    favoriteGymId: string | null
  }
  respond: (result: SaveResult) => void
}

type SavePasswordUiActionDetail = {
  action: 'save-password'
  payload: {
    currentPassword: string
    newPassword: string
    confirmNewPassword: string
  }
  respond: (result: SaveResult) => void
}

type PasswordFeedback = {
  kind: 'success' | 'error'
  message: string
}

class PbSettingsScreenElement extends HTMLElement {
  #state: SettingsScreenState | null = null

  #isDisplayNameEditing = false
  #displayNameDraft = ''
  #displayNameSaveError: string | null = null
  #isDisplayNameSaving = false
  #savedDisplayName: string | null = null

  #isFavoriteGymEditing = false
  #favoriteGymDraftId = ''
  #favoriteGymSaveError: string | null = null
  #isFavoriteGymSaving = false
  #savedFavoriteGymId: string | null | undefined = undefined

  readonly #numericEditors = new Map<NumericField, NumericEditor>()
  readonly #savedNumericValues = new Map<NumericField, number>()

  #isPasswordEditing = false
  #isPasswordSaving = false
  #passwordDraftCurrent = ''
  #passwordDraftNext = ''
  #passwordDraftConfirm = ''
  #passwordValidationError: string | null = null
  #passwordFeedback: PasswordFeedback | null = null

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
    this.addEventListener('input', this.#onInput)
    this.addEventListener('change', this.#onChange)
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
    this.removeEventListener('input', this.#onInput)
    this.removeEventListener('change', this.#onChange)
  }

  get state(): SettingsScreenState | null {
    return this.#state
  }

  set state(value: SettingsScreenState | null) {
    const incomingDisplayName = value?.sessionUser?.displayName ?? null
    if (
      this.#savedDisplayName !== null &&
      incomingDisplayName === this.#savedDisplayName
    ) {
      this.#savedDisplayName = null
    }

    const incomingFavoriteGymId =
      typeof value?.sessionUser?.favoriteGymId === 'string' ||
      value?.sessionUser?.favoriteGymId === null
        ? value.sessionUser.favoriteGymId
        : null
    if (
      this.#savedFavoriteGymId !== undefined &&
      incomingFavoriteGymId === this.#savedFavoriteGymId
    ) {
      this.#savedFavoriteGymId = undefined
    }

    if (value?.sessionUser?.id !== this.#state?.sessionUser?.id) {
      this.#numericEditors.clear()
      this.#savedNumericValues.clear()
    }
    for (const field of numericFieldNames) {
      const key = numericFields[field].key
      const incoming = value?.sessionUser?.[key]
      if (incoming !== this.#state?.sessionUser?.[key]) {
        this.#savedNumericValues.delete(field)
      }
    }

    if (!this.#isDisplayNameEditing) {
      this.#displayNameDraft = incomingDisplayName ?? ''
      this.#displayNameSaveError = null
      this.#isDisplayNameSaving = false
    }

    if (!this.#isFavoriteGymEditing) {
      this.#favoriteGymDraftId = incomingFavoriteGymId ?? ''
      this.#favoriteGymSaveError = null
      this.#isFavoriteGymSaving = false
    }

    if (!this.#isPasswordEditing) {
      this.#resetPasswordDrafts()
      this.#passwordValidationError = null
      this.#isPasswordSaving = false
    }

    this.#state = value
    this.#render()
  }

  #getCurrentDisplayNameValue(): string {
    const stateValue = this.#state?.sessionUser?.displayName ?? null
    return this.#savedDisplayName ?? stateValue ?? 'Unavailable'
  }

  #getCurrentFavoriteGymId(): string | null {
    if (this.#savedFavoriteGymId !== undefined) {
      return this.#savedFavoriteGymId
    }

    const value = this.#state?.sessionUser?.favoriteGymId
    return typeof value === 'string' || value === null ? value : null
  }

  #getFavoriteGymLabel(favoriteGymId: string | null): string {
    if (favoriteGymId === null) {
      return 'Not set'
    }

    const gym =
      this.#state?.gyms.find((candidate) => candidate.id === favoriteGymId) ??
      null
    if (!gym) {
      return 'Not set'
    }

    return gym.name
  }

  #getCurrentNumericValue(field: NumericField): number | undefined {
    const user = this.#state?.sessionUser
    if (!user) {
      return undefined
    }
    const config = numericFields[field]
    const value = this.#savedNumericValues.get(field) ?? user[config.key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      return Math.floor(value)
    }
    return 'defaultValue' in config ? config.defaultValue : undefined
  }

  #setDisplayNameEditing(isEditing: boolean): void {
    const currentDisplayName = this.#getCurrentDisplayNameValue()
    this.#isDisplayNameEditing = isEditing
    this.#displayNameDraft =
      currentDisplayName === 'Unavailable' ? '' : currentDisplayName
    this.#displayNameSaveError = null
    this.#isDisplayNameSaving = false
    this.#render()
  }

  #setFavoriteGymEditing(isEditing: boolean): void {
    this.#isFavoriteGymEditing = isEditing
    this.#favoriteGymDraftId = this.#getCurrentFavoriteGymId() ?? ''
    this.#favoriteGymSaveError = null
    this.#isFavoriteGymSaving = false
    this.#render()
  }

  #setPasswordEditing(isEditing: boolean): void {
    this.#isPasswordEditing = isEditing
    this.#resetPasswordDrafts()
    this.#passwordValidationError = null
    this.#passwordFeedback = null
    this.#isPasswordSaving = false
    this.#render()
  }

  readonly #clickHandlers: Partial<Record<UiAction, () => void>> = {
    'enter-display-name-edit': () => this.#setDisplayNameEditing(true),
    'discard-display-name-edit': () => this.#setDisplayNameEditing(false),
    'save-display-name-edit': () => {
      if (this.#isDisplayNameEditing && !this.#isDisplayNameSaving) {
        void this.#saveDisplayNameDraft()
      }
    },
    'enter-favorite-gym-edit': () => this.#setFavoriteGymEditing(true),
    'discard-favorite-gym-edit': () => this.#setFavoriteGymEditing(false),
    'save-favorite-gym-edit': () => {
      if (this.#isFavoriteGymEditing && !this.#isFavoriteGymSaving) {
        void this.#saveFavoriteGymDraft()
      }
    },
    'enter-password-edit': () => this.#setPasswordEditing(true),
    'discard-password-edit': () => this.#setPasswordEditing(false),
    'save-password-edit': () => {
      if (this.#isPasswordEditing && !this.#isPasswordSaving) {
        void this.#savePasswordDraft()
      }
    },
  }

  readonly #onClick = (event: Event): void => {
    const clicked = findClickedAction<UiAction>(this, event)
    if (!clicked) {
      return
    }
    for (const field of numericFieldNames) {
      if (this.#handleNumericAction(field, clicked.action)) {
        return
      }
    }
    const handler = this.#clickHandlers[clicked.action]
    if (handler) {
      handler()
      return
    }
    dispatchUiAction(this, clicked.action)
  }

  readonly #onInput = (event: Event): void => {
    const target = event.target
    if (!(target instanceof HTMLInputElement)) {
      return
    }

    if (target.dataset.uiInput === 'display-name-draft') {
      this.#displayNameDraft = target.value
      if (this.#displayNameSaveError) {
        this.#displayNameSaveError = null
        const error = this.querySelector('.settings-display-name-error')
        if (error) {
          error.remove()
        }
      }

      const saveButton = this.querySelector(
        '[data-ui-action="save-display-name-edit"]',
      )
      if (saveButton instanceof HTMLButtonElement) {
        saveButton.disabled =
          this.#isDisplayNameSaving ||
          this.#displayNameDraft.trim().length === 0
      }
      return
    }

    const numericField = numericFieldNames.find(
      (field) => target.dataset.uiInput === `${field}-draft`,
    )
    if (numericField && this.#updateNumericDraft(numericField, target.value)) {
      return
    }

    const passwordInput = target.dataset.uiInput
    if (passwordInput === 'password-current-draft') {
      this.#passwordDraftCurrent = target.value
    } else if (passwordInput === 'password-new-draft') {
      this.#passwordDraftNext = target.value
    } else if (passwordInput === 'password-confirm-draft') {
      this.#passwordDraftConfirm = target.value
    } else {
      return
    }

    this.#passwordValidationError = this.#getPasswordValidationError(
      this.#passwordDraftNext,
      this.#passwordDraftConfirm,
    )
    this.#passwordFeedback = null
    this.#syncPasswordEditorUi()
  }

  #syncPasswordEditorUi(): void {
    const saveButton = this.querySelector(
      '[data-ui-action="save-password-edit"]',
    )
    if (saveButton instanceof HTMLButtonElement) {
      saveButton.disabled =
        this.#isPasswordSaving || Boolean(this.#passwordValidationError)
    }

    const editor = this.querySelector('.settings-password-editor')
    if (!(editor instanceof HTMLElement)) {
      return
    }

    const feedback = this.querySelector('.settings-password-feedback')
    if (feedback instanceof HTMLElement) {
      feedback.remove()
    }

    const existingError = editor.querySelector('.settings-password-error')
    if (this.#passwordValidationError) {
      if (existingError instanceof HTMLElement) {
        existingError.textContent = this.#passwordValidationError
        return
      }

      const error = document.createElement('p')
      error.className = 'settings-password-error'
      error.setAttribute('role', 'alert')
      error.textContent = this.#passwordValidationError
      editor.append(error)
      return
    }

    if (existingError instanceof HTMLElement) {
      existingError.remove()
    }
  }

  #handleNumericAction(field: NumericField, action: string): boolean {
    const editor = this.#numericEditors.get(field)
    if (action === `enter-${field}-edit`) {
      const current = this.#getCurrentNumericValue(field)
      this.#numericEditors.set(field, {
        draft: current === undefined ? '' : String(current),
        isSaving: false,
        saveError: null,
      })
      this.#render()
    } else if (action === `discard-${field}-edit`) {
      this.#numericEditors.delete(field)
      this.#render()
    } else if (action === `save-${field}-edit`) {
      if (editor && !editor.isSaving) {
        void this.#saveNumericDraft(field, editor)
      }
    } else {
      return false
    }
    return true
  }

  #getNumericValidationError(
    field: NumericField,
    draft: string,
  ): string | null {
    const { label, min, max, suffix, wholeNumber } = numericFields[field]
    const trimmed = draft.trim()
    if (trimmed && !/^-?\d+$/u.test(trimmed)) {
      return `${label} must be ${wholeNumber}.`
    }
    const value = Number(trimmed)
    if (!trimmed || value < min || value > max) {
      return `${label} must be between ${min} and ${max}${suffix}.`
    }
    return null
  }

  #updateNumericDraft(field: NumericField, draft: string): boolean {
    const editor = this.#numericEditors.get(field)
    if (!editor || editor.isSaving) {
      return false
    }
    editor.draft = draft
    editor.saveError = null

    const container = this.querySelector(`.settings-${field}-editor`)
    const existingError = container?.querySelector(`.settings-${field}-error`)
    const validationError =
      field === 'max-load' && !draft.trim()
        ? null
        : this.#getNumericValidationError(field, draft)
    if (validationError) {
      const error = existingError ?? document.createElement('p')
      if (!existingError) {
        error.className = `settings-password-error settings-${field}-error`
        error.setAttribute('role', 'alert')
      }
      error.textContent = validationError
      if (!existingError) {
        container?.append(error)
      }
    } else {
      existingError?.remove()
    }
    return true
  }

  readonly #onChange = (event: Event): void => {
    const target = event.target
    if (
      !(target instanceof HTMLSelectElement) ||
      target.dataset.uiInput !== 'favorite-gym-draft'
    ) {
      return
    }

    this.#favoriteGymDraftId = target.value
    if (this.#favoriteGymSaveError) {
      this.#favoriteGymSaveError = null
      const error = this.querySelector('.settings-favorite-gym-error')
      if (error) {
        error.remove()
      }
    }

    const currentFavoriteGymId = this.#getCurrentFavoriteGymId()
    const saveButton = this.querySelector(
      '[data-ui-action="save-favorite-gym-edit"]',
    )
    if (saveButton instanceof HTMLButtonElement) {
      saveButton.disabled =
        this.#isFavoriteGymSaving ||
        (this.#favoriteGymDraftId || null) === currentFavoriteGymId
    }
  }

  #requestDisplayNameSave(displayName: string): Promise<SaveResult> {
    return new Promise((resolve) => {
      let hasResolved = false
      const respond = (result: SaveResult): void => {
        if (hasResolved) {
          return
        }
        hasResolved = true
        resolve(result)
      }

      const actionDetail: SaveDisplayNameUiActionDetail = {
        action: 'save-display-name',
        payload: { displayName },
        respond,
      }

      const saveEvent = new CustomEvent<SaveDisplayNameUiActionDetail>(
        'pb-ui-action',
        {
          bubbles: true,
          composed: true,
          cancelable: true,
          detail: actionDetail,
        },
      )

      this.dispatchEvent(saveEvent)

      // Default to local success when no external save handler takes ownership.
      if (!saveEvent.defaultPrevented) {
        respond({ ok: true })
      }
    })
  }

  #requestFavoriteGymSave(favoriteGymId: string | null): Promise<SaveResult> {
    return new Promise((resolve) => {
      let hasResolved = false
      const respond = (result: SaveResult): void => {
        if (hasResolved) {
          return
        }
        hasResolved = true
        resolve(result)
      }

      const actionDetail: SaveFavoriteGymUiActionDetail = {
        action: 'save-favorite-gym',
        payload: { favoriteGymId },
        respond,
      }

      const saveEvent = new CustomEvent<SaveFavoriteGymUiActionDetail>(
        'pb-ui-action',
        {
          bubbles: true,
          composed: true,
          cancelable: true,
          detail: actionDetail,
        },
      )

      this.dispatchEvent(saveEvent)

      // Default to local success when no external save handler takes ownership.
      if (!saveEvent.defaultPrevented) {
        respond({ ok: true })
      }
    })
  }

  #requestNumericSave(field: NumericField, value: number): Promise<SaveResult> {
    return new Promise((respond) => {
      const saveEvent = new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: {
          action: `save-${field}`,
          payload: { [numericFields[field].key]: value },
          respond,
        },
      })
      this.dispatchEvent(saveEvent)
      if (!saveEvent.defaultPrevented) {
        respond({ ok: true })
      }
    })
  }

  #requestPasswordSave(
    currentPassword: string,
    newPassword: string,
    confirmNewPassword: string,
  ): Promise<SaveResult> {
    return new Promise((resolve) => {
      let hasResolved = false
      const respond = (result: SaveResult): void => {
        if (hasResolved) {
          return
        }
        hasResolved = true
        resolve(result)
      }

      const actionDetail: SavePasswordUiActionDetail = {
        action: 'save-password',
        payload: {
          currentPassword,
          newPassword,
          confirmNewPassword,
        },
        respond,
      }

      const saveEvent = new CustomEvent<SavePasswordUiActionDetail>(
        'pb-ui-action',
        {
          bubbles: true,
          composed: true,
          cancelable: true,
          detail: actionDetail,
        },
      )

      this.dispatchEvent(saveEvent)

      // Default to local success when no external save handler takes ownership.
      if (!saveEvent.defaultPrevented) {
        respond({ ok: true })
      }
    })
  }

  async #saveDisplayNameDraft(): Promise<void> {
    const draft = this.#displayNameDraft.trim()
    if (draft.length === 0) {
      this.#displayNameSaveError = 'Display name cannot be empty.'
      this.#render()
      return
    }

    this.#isDisplayNameSaving = true
    this.#displayNameSaveError = null
    this.#render()

    const result = await this.#requestDisplayNameSave(draft)

    if (result.ok) {
      this.#savedDisplayName = draft
      this.#isDisplayNameEditing = false
      this.#isDisplayNameSaving = false
      this.#displayNameSaveError = null
      this.#displayNameDraft = draft
      this.#render()
      return
    }

    this.#isDisplayNameSaving = false
    this.#displayNameSaveError =
      result.errorMessage ?? 'Unable to save display name. Retry.'
    this.#render()
  }

  async #saveFavoriteGymDraft(): Promise<void> {
    const draftFavoriteGymId = this.#favoriteGymDraftId || null
    this.#isFavoriteGymSaving = true
    this.#favoriteGymSaveError = null
    this.#render()

    const result = await this.#requestFavoriteGymSave(draftFavoriteGymId)

    if (result.ok) {
      this.#savedFavoriteGymId = draftFavoriteGymId
      this.#isFavoriteGymEditing = false
      this.#isFavoriteGymSaving = false
      this.#favoriteGymSaveError = null
      this.#favoriteGymDraftId = draftFavoriteGymId ?? ''
      this.#render()
      return
    }

    this.#isFavoriteGymSaving = false
    this.#favoriteGymSaveError =
      result.errorMessage ?? 'Unable to save favorite gym. Retry.'
    this.#render()
  }

  async #saveNumericDraft(
    field: NumericField,
    editor: NumericEditor,
  ): Promise<void> {
    const validationError = this.#getNumericValidationError(field, editor.draft)
    if (validationError) {
      editor.saveError = validationError
      this.#render()
      return
    }

    const value = Number(editor.draft)
    if (value === this.#getCurrentNumericValue(field)) {
      this.#numericEditors.delete(field)
      this.#render()
      return
    }

    editor.isSaving = true
    editor.saveError = null
    this.#render()

    const result = await this.#requestNumericSave(field, value)
    if (this.#numericEditors.get(field) !== editor) {
      return
    }
    if (result.ok) {
      if (this.#state?.sessionUser?.[numericFields[field].key] !== value) {
        this.#savedNumericValues.set(field, value)
      }
      this.#numericEditors.delete(field)
    } else {
      editor.isSaving = false
      editor.saveError =
        result.errorMessage ??
        `Unable to save ${numericFields[field].label.toLowerCase()}. Retry.`
    }
    this.#render()
  }

  #resetPasswordDrafts(): void {
    this.#passwordDraftCurrent = ''
    this.#passwordDraftNext = ''
    this.#passwordDraftConfirm = ''
  }

  #getPasswordValidationError(
    newPassword: string,
    confirmNewPassword: string,
  ): string | null {
    if (
      newPassword.length > 0 &&
      newPassword.length < NEW_PASSWORD_MIN_LENGTH
    ) {
      return NEW_PASSWORD_MIN_LENGTH_ERROR
    }

    if (
      newPassword.length > 0 &&
      confirmNewPassword.length > 0 &&
      newPassword !== confirmNewPassword
    ) {
      return PASSWORD_MISMATCH_ERROR
    }

    return null
  }

  async #savePasswordDraft(): Promise<void> {
    const currentPassword = this.#passwordDraftCurrent
    const newPassword = this.#passwordDraftNext
    const confirmNewPassword = this.#passwordDraftConfirm

    const validationError = this.#getPasswordValidationError(
      newPassword,
      confirmNewPassword,
    )
    if (validationError) {
      this.#passwordValidationError = validationError
      this.#render()
      return
    }

    this.#isPasswordSaving = true
    this.#passwordValidationError = null
    this.#passwordFeedback = null
    this.#render()

    const result = await this.#requestPasswordSave(
      currentPassword,
      newPassword,
      confirmNewPassword,
    )

    this.#isPasswordSaving = false
    this.#isPasswordEditing = false
    this.#passwordValidationError = null
    this.#resetPasswordDrafts()
    this.#passwordFeedback = result.ok
      ? { kind: 'success', message: 'Password updated successfully.' }
      : {
          kind: 'error',
          message:
            result.errorMessage ?? 'Unable to update password right now.',
        }
    this.#render()
  }

  #render(): void {
    const state = this.#state
    if (!state) {
      this.innerHTML = ''
      return
    }

    const loginIdentity = state.sessionUser?.login ?? 'Unavailable'
    const registrationDate = formatRegistrationDate(
      state.sessionUser?.registrationDate,
    )
    const currentFavoriteGymId = this.#getCurrentFavoriteGymId()
    const displayNameFieldMarkup = renderDisplayNameField({
      isEditing: this.#isDisplayNameEditing,
      isSaving: this.#isDisplayNameSaving,
      saveError: this.#displayNameSaveError,
      draft: this.#displayNameDraft,
      displayName: this.#getCurrentDisplayNameValue(),
    })
    const favoriteGymFieldMarkup = renderFavoriteGymField({
      isEditing: this.#isFavoriteGymEditing,
      isSaving: this.#isFavoriteGymSaving,
      saveError: this.#favoriteGymSaveError,
      draftId: this.#favoriteGymDraftId,
      currentId: currentFavoriteGymId,
      label: this.#getFavoriteGymLabel(currentFavoriteGymId),
      gyms: state.gyms,
    })
    const numericFieldMarkup = numericFieldNames
      .map((field) => {
        const config = numericFields[field]
        const editor = this.#numericEditors.get(field)
        const current = this.#getCurrentNumericValue(field)
        const suffix =
          field === 'progression-gap-days' && current === 1
            ? ' day'
            : config.suffix
        const description = 'description' in config ? config.description : ''
        return `
            <div class="settings-detail-row">
              <dt class="settings-detail-key">${config.label}</dt>
              <dd class="settings-detail-value">
                ${renderNumericField({
                  field,
                  label: config.label.toLowerCase(),
                  inputLabel: config.inputLabel,
                  current:
                    current === undefined ? 'Not set' : `${current}${suffix}`,
                  description,
                  isEditable:
                    field === 'max-load' || state.sessionUser !== null,
                  editor,
                  validationError:
                    editor && (field !== 'max-load' || editor.draft.trim())
                      ? this.#getNumericValidationError(field, editor.draft)
                      : null,
                })}
              </dd>
            </div>`
      })
      .join('')
    const passwordFieldMarkup = renderPasswordField({
      isEditing: this.#isPasswordEditing,
      isSaving: this.#isPasswordSaving,
      draftCurrent: this.#passwordDraftCurrent,
      draftNext: this.#passwordDraftNext,
      draftConfirm: this.#passwordDraftConfirm,
      shownValidationError: this.#passwordValidationError,
      isDraftInvalid: Boolean(
        this.#getPasswordValidationError(
          this.#passwordDraftNext,
          this.#passwordDraftConfirm,
        ),
      ),
    })
    const passwordFeedbackMarkup = this.#passwordFeedback
      ? `<p class="settings-password-feedback settings-password-feedback-${this.#passwordFeedback.kind}" role="status">${escapeHtml(this.#passwordFeedback.message)}</p>`
      : ''

    this.innerHTML = `
      <div class="app-screen-shell start-screen-shell">
        <pb-side-menu active-screen="settings" menu-id="settings-screen-side-menu"></pb-side-menu>
        <section class="screen-panel settings-screen" aria-label="Settings screen">
          <header class="app-header">
            <img
              class="start-banner"
              src="/images/banner.png?v=20260401-2"
              alt="PumpBuddy banner"
            />
          </header>
          <h2 class="settings-title">Settings</h2>
          <dl class="settings-details" aria-label="Session user details">
            <div class="settings-detail-row">
              <dt class="settings-detail-key">User login</dt>
              <dd class="settings-detail-value">${escapeHtml(loginIdentity)}</dd>
            </div>
            <div class="settings-detail-row">
              <dt class="settings-detail-key">Registration date</dt>
              <dd class="settings-detail-value">
                ${escapeHtml(registrationDate)}
              </dd>
            </div>
            <div class="settings-detail-row">
              <dt class="settings-detail-key">Display name</dt>
              <dd class="settings-detail-value">
                ${displayNameFieldMarkup}
              </dd>
            </div>
            <div class="settings-detail-row">
              <dt class="settings-detail-key">Favorite gym</dt>
              <dd class="settings-detail-value">
                ${favoriteGymFieldMarkup}
              </dd>
            </div>
            ${numericFieldMarkup}
            <div class="settings-detail-row">
              <dt class="settings-detail-key">Password</dt>
              <dd class="settings-detail-value">
                ${passwordFieldMarkup}
                ${passwordFeedbackMarkup}
              </dd>
            </div>
          </dl>
          <${pbStravaSettingsTag}></${pbStravaSettingsTag}>
        </section>
      </div>
    `
  }
}

export const registerPbSettingsScreen = (): void => {
  registerPbStravaSettings()
  if (!customElements.get(pbSettingsScreenTag)) {
    customElements.define(pbSettingsScreenTag, PbSettingsScreenElement)
  }
}
