import type { GymSummary } from './workout-contract'
import type { SessionUser } from './workout-types'
import { escapeHtml } from './escape-html'
import {
  renderDisplayNameField,
  renderFavoriteGymField,
  renderMaxLoadField,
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
const MIN_EDITABLE_MAX_LOAD_KG = 100
const MAX_EDITABLE_MAX_LOAD_KG = 999
const MAX_LOAD_BOUNDS_ERROR = `Max load must be between ${MIN_EDITABLE_MAX_LOAD_KG} and ${MAX_EDITABLE_MAX_LOAD_KG} kg.`
const MAX_LOAD_INTEGER_ONLY_ERROR = 'Max load must be a whole number in kg.'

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
type MaxLoadUiAction =
  | 'enter-max-load-edit'
  | 'save-max-load-edit'
  | 'discard-max-load-edit'
type PasswordUiAction =
  | 'enter-password-edit'
  | 'save-password-edit'
  | 'discard-password-edit'
type UiAction =
  | SideMenuUiAction
  | DisplayNameUiAction
  | FavoriteGymUiAction
  | MaxLoadUiAction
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

type SaveMaxLoadUiActionDetail = {
  action: 'save-max-load'
  payload: {
    maxLoadKg: number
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

  #isMaxLoadEditing = false
  #maxLoadDraft = ''
  #maxLoadSaveError: string | null = null
  #isMaxLoadSaving = false
  #savedMaxLoadKg: number | undefined = undefined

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

    const incomingMaxLoadKg = Number.isFinite(value?.sessionUser?.maxLoadKg)
      ? Math.floor(value?.sessionUser?.maxLoadKg ?? 0)
      : null
    if (
      this.#savedMaxLoadKg !== undefined &&
      incomingMaxLoadKg === this.#savedMaxLoadKg
    ) {
      this.#savedMaxLoadKg = undefined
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

    if (!this.#isMaxLoadEditing) {
      this.#maxLoadDraft =
        incomingMaxLoadKg === null ? '' : String(incomingMaxLoadKg)
      this.#maxLoadSaveError = null
      this.#isMaxLoadSaving = false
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

  #getCurrentMaxLoadKg(): number | null {
    if (this.#savedMaxLoadKg !== undefined) {
      return this.#savedMaxLoadKg
    }

    const value = this.#state?.sessionUser?.maxLoadKg
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return null
    }

    return Math.floor(value)
  }

  #parseMaxLoadDraftValue(value: string): number | null {
    const trimmed = value.trim()
    if (trimmed.length === 0) {
      return null
    }

    if (!/^\d+$/u.test(trimmed)) {
      return null
    }

    const parsed = Number.parseInt(trimmed, 10)
    if (!Number.isFinite(parsed)) {
      return null
    }

    if (
      parsed < MIN_EDITABLE_MAX_LOAD_KG ||
      parsed > MAX_EDITABLE_MAX_LOAD_KG
    ) {
      return null
    }

    return parsed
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

  #setMaxLoadEditing(isEditing: boolean): void {
    this.#isMaxLoadEditing = isEditing
    const currentMaxLoadKg = this.#getCurrentMaxLoadKg()
    this.#maxLoadDraft =
      currentMaxLoadKg === null ? '' : String(currentMaxLoadKg)
    this.#maxLoadSaveError = null
    this.#isMaxLoadSaving = false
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
    'enter-max-load-edit': () => this.#setMaxLoadEditing(true),
    'discard-max-load-edit': () => this.#setMaxLoadEditing(false),
    'save-max-load-edit': () => {
      if (this.#isMaxLoadEditing && !this.#isMaxLoadSaving) {
        void this.#saveMaxLoadDraft()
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

    if (target.dataset.uiInput === 'max-load-draft') {
      this.#maxLoadDraft = target.value
      if (this.#maxLoadSaveError) {
        this.#maxLoadSaveError = null
      }

      this.#syncMaxLoadEditorUi()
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

  #getMaxLoadValidationError(value: string): string | null {
    const trimmed = value.trim()
    if (trimmed.length === 0) {
      return null
    }

    if (!/^\d+$/u.test(trimmed)) {
      return MAX_LOAD_INTEGER_ONLY_ERROR
    }

    const parsed = Number.parseInt(trimmed, 10)
    if (
      !Number.isFinite(parsed) ||
      parsed < MIN_EDITABLE_MAX_LOAD_KG ||
      parsed > MAX_EDITABLE_MAX_LOAD_KG
    ) {
      return MAX_LOAD_BOUNDS_ERROR
    }

    return null
  }

  #syncMaxLoadEditorUi(): void {
    const saveButton = this.querySelector(
      '[data-ui-action="save-max-load-edit"]',
    )
    if (saveButton instanceof HTMLButtonElement) {
      saveButton.disabled = this.#isMaxLoadSaving
    }

    const editor = this.querySelector('.settings-max-load-editor')
    if (!(editor instanceof HTMLElement)) {
      return
    }

    const validationError = this.#getMaxLoadValidationError(this.#maxLoadDraft)
    const existingError = editor.querySelector('.settings-max-load-error')
    if (validationError) {
      if (existingError instanceof HTMLElement) {
        existingError.textContent = validationError
        return
      }

      const error = document.createElement('p')
      error.className = 'settings-password-error settings-max-load-error'
      error.setAttribute('role', 'alert')
      error.textContent = validationError
      editor.append(error)
      return
    }

    if (existingError instanceof HTMLElement) {
      existingError.remove()
    }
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

  #requestMaxLoadSave(maxLoadKg: number): Promise<SaveResult> {
    return new Promise((resolve) => {
      let hasResolved = false
      const respond = (result: SaveResult): void => {
        if (hasResolved) {
          return
        }
        hasResolved = true
        resolve(result)
      }

      const actionDetail: SaveMaxLoadUiActionDetail = {
        action: 'save-max-load',
        payload: { maxLoadKg },
        respond,
      }

      const saveEvent = new CustomEvent<SaveMaxLoadUiActionDetail>(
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

  async #saveMaxLoadDraft(): Promise<void> {
    const validationError = this.#getMaxLoadValidationError(this.#maxLoadDraft)
    if (validationError) {
      this.#maxLoadSaveError = validationError
      this.#render()
      return
    }

    const draftMaxLoadKg = this.#parseMaxLoadDraftValue(this.#maxLoadDraft)
    if (draftMaxLoadKg === null) {
      this.#maxLoadSaveError = MAX_LOAD_BOUNDS_ERROR
      this.#render()
      return
    }

    const currentMaxLoadKg = this.#getCurrentMaxLoadKg()
    if (draftMaxLoadKg === currentMaxLoadKg) {
      this.#isMaxLoadEditing = false
      this.#isMaxLoadSaving = false
      this.#maxLoadSaveError = null
      this.#maxLoadDraft =
        currentMaxLoadKg === null ? '' : String(currentMaxLoadKg)
      this.#render()
      return
    }

    this.#isMaxLoadSaving = true
    this.#maxLoadSaveError = null
    this.#render()

    const result = await this.#requestMaxLoadSave(draftMaxLoadKg)

    if (result.ok) {
      this.#savedMaxLoadKg = draftMaxLoadKg
      this.#isMaxLoadEditing = false
      this.#isMaxLoadSaving = false
      this.#maxLoadSaveError = null
      this.#maxLoadDraft = String(draftMaxLoadKg)
      this.#render()
      return
    }

    this.#isMaxLoadSaving = false
    this.#maxLoadSaveError =
      result.errorMessage ?? 'Unable to save max load. Retry.'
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
    const maxLoadFieldMarkup = renderMaxLoadField({
      isEditing: this.#isMaxLoadEditing,
      isSaving: this.#isMaxLoadSaving,
      saveError: this.#maxLoadSaveError,
      draft: this.#maxLoadDraft,
      currentKg: this.#getCurrentMaxLoadKg(),
      validationError: this.#isMaxLoadEditing
        ? this.#getMaxLoadValidationError(this.#maxLoadDraft)
        : null,
    })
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
            <div class="settings-detail-row">
              <dt class="settings-detail-key">Max load</dt>
              <dd class="settings-detail-value">
                ${maxLoadFieldMarkup}
              </dd>
            </div>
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
