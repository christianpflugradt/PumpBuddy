import type { GymSummary } from './workout-contract'
import { escapeHtml } from './escape-html'

const PASSWORD_MASK = '********'

const penIconSvg = (): string => `
  <svg
    class="settings-display-name-edit-icon"
    data-icon="pen"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5Z" />
  </svg>
`

const disabledIf = (condition: boolean): string => (condition ? 'disabled' : '')

type FieldView = {
  field: string
  label: string
  textMarkup: string
  isEditable?: boolean
}

const renderFieldView = ({
  field,
  label,
  textMarkup,
  isEditable = true,
}: FieldView): string => `
              <div class="settings-${field}-view">
                <span class="settings-${field}-text">${textMarkup}</span>
                <button
                  type="button"
                  class="settings-${field}-edit"
                  data-ui-action="enter-${field}-edit"
                  aria-label="Edit ${label}"
                  title="Edit ${label}"
                  ${disabledIf(!isEditable)}
                >
                  ${penIconSvg()}
                </button>
              </div>
            `

type EditorActions = {
  field: string
  isSaving: boolean
  isSaveDisabled: boolean
}

const renderEditorActions = ({
  field,
  isSaving,
  isSaveDisabled,
}: EditorActions): string => `
                <div class="settings-${field}-actions">
                  <button
                    type="button"
                    class="settings-${field}-save nav-button nav-button-primary action-button action-button-primary"
                    data-ui-action="save-${field}-edit"
                    ${disabledIf(isSaving || isSaveDisabled)}
                  >
                    ${isSaving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    class="settings-${field}-discard nav-button nav-button-secondary action-button action-button-secondary"
                    data-ui-action="discard-${field}-edit"
                    ${disabledIf(isSaving)}
                  >
                    Discard
                  </button>
                </div>
            `

const renderEditorError = (
  errorClass: string,
  message: string | null,
): string =>
  message
    ? `<p class="${errorClass}" role="alert">${escapeHtml(message)}</p>`
    : ''

type EditableField = {
  isEditing: boolean
  isSaving: boolean
  saveError: string | null
}

export type DisplayNameField = EditableField & {
  draft: string
  displayName: string
}

export const renderDisplayNameField = (field: DisplayNameField): string => {
  if (!field.isEditing) {
    return renderFieldView({
      field: 'display-name',
      label: 'display name',
      textMarkup: escapeHtml(field.displayName),
    })
  }
  return `
              <div class="settings-display-name-editor">
                <input
                  type="text"
                  class="weight-input settings-display-name-input"
                  data-ui-input="display-name-draft"
                  value="${escapeHtml(field.draft)}"
                  aria-label="Display name"
                  ${disabledIf(field.isSaving)}
                />
                ${renderEditorActions({
                  field: 'display-name',
                  isSaving: field.isSaving,
                  isSaveDisabled: field.draft.trim().length === 0,
                })}
                ${renderEditorError('settings-display-name-error', field.saveError)}
              </div>
            `
}

export type FavoriteGymField = EditableField & {
  draftId: string
  currentId: string | null
  label: string
  gyms: GymSummary[]
}

const renderFavoriteGymOptions = (field: FavoriteGymField): string =>
  [
    `<option value="" ${field.draftId === '' ? 'selected' : ''}>No favorite gym</option>`,
    ...field.gyms.map(
      (gym) =>
        `<option value="${escapeHtml(gym.id)}" ${gym.id === field.draftId ? 'selected' : ''}>${escapeHtml(gym.name)}</option>`,
    ),
  ].join('')

export const renderFavoriteGymField = (field: FavoriteGymField): string => {
  if (!field.isEditing) {
    return renderFieldView({
      field: 'favorite-gym',
      label: 'favorite gym',
      textMarkup: escapeHtml(field.label),
    })
  }
  return `
              <div class="settings-favorite-gym-editor">
                <select
                  class="start-select settings-favorite-gym-select"
                  data-ui-input="favorite-gym-draft"
                  aria-label="Favorite gym"
                  ${disabledIf(field.isSaving)}
                >
                  ${renderFavoriteGymOptions(field)}
                </select>
                ${renderEditorActions({
                  field: 'favorite-gym',
                  isSaving: field.isSaving,
                  isSaveDisabled: (field.draftId || null) === field.currentId,
                })}
                ${renderEditorError('settings-favorite-gym-error', field.saveError)}
              </div>
            `
}

type NumericField = {
  field: string
  label: string
  inputLabel: string
  current: string
  description: string
  isEditable: boolean
  editor:
    | { draft: string; isSaving: boolean; saveError: string | null }
    | undefined
  validationError: string | null
}

export const renderNumericField = ({
  field,
  label,
  inputLabel,
  current,
  description,
  isEditable,
  editor,
  validationError,
}: NumericField): string => {
  const descriptionId = `settings-${field}-description`
  const descriptionMarkup = description
    ? `<p class="settings-field-description" id="${descriptionId}">${escapeHtml(description)}</p>`
    : ''
  if (!editor) {
    return (
      renderFieldView({
        field,
        label,
        textMarkup: escapeHtml(current),
        isEditable,
      }) + descriptionMarkup
    )
  }
  return `
              <div class="settings-${field}-editor">
                <input
                  type="text"
                  class="weight-input settings-${field}-input"
                  data-ui-input="${field}-draft"
                  value="${escapeHtml(editor.draft)}"
                  inputmode="numeric"
                  pattern="[0-9]*"
                  aria-label="${inputLabel}"
                  ${description ? `aria-describedby="${descriptionId}"` : ''}
                  ${disabledIf(editor.isSaving)}
                />
                ${renderEditorActions({
                  field,
                  isSaving: editor.isSaving,
                  isSaveDisabled: false,
                })}
                ${renderEditorError(
                  `settings-password-error settings-${field}-error`,
                  editor.saveError ?? validationError,
                )}
              </div>
              ${descriptionMarkup}
            `
}

export type PasswordField = {
  isEditing: boolean
  isSaving: boolean
  draftCurrent: string
  draftNext: string
  draftConfirm: string
  shownValidationError: string | null
  isDraftInvalid: boolean
}

type PasswordInput = {
  id: string
  label: string
  uiInput: string
  value: string
  autocomplete: string
  isSaving: boolean
}

const renderPasswordInput = (input: PasswordInput): string => `
                <label class="start-label" for="${input.id}">${input.label}</label>
                <input
                  id="${input.id}"
                  type="password"
                  class="weight-input settings-password-input"
                  data-ui-input="${input.uiInput}"
                  value="${escapeHtml(input.value)}"
                  autocomplete="${input.autocomplete}"
                  aria-label="${input.label}"
                  ${disabledIf(input.isSaving)}
                />`

export const renderPasswordField = (field: PasswordField): string => {
  if (!field.isEditing) {
    return renderFieldView({
      field: 'password',
      label: 'password',
      textMarkup: PASSWORD_MASK,
    })
  }
  const { isSaving } = field
  return `
              <div class="settings-password-editor">
                ${renderPasswordInput({ id: 'settings-password-current', label: 'Current password', uiInput: 'password-current-draft', value: field.draftCurrent, autocomplete: 'current-password', isSaving })}
                ${renderPasswordInput({ id: 'settings-password-new', label: 'New password', uiInput: 'password-new-draft', value: field.draftNext, autocomplete: 'new-password', isSaving })}
                ${renderPasswordInput({ id: 'settings-password-confirm', label: 'Confirm new password', uiInput: 'password-confirm-draft', value: field.draftConfirm, autocomplete: 'new-password', isSaving })}
                ${renderEditorActions({
                  field: 'password',
                  isSaving,
                  isSaveDisabled: field.isDraftInvalid,
                })}
                ${renderEditorError('settings-password-error', field.shownValidationError)}
              </div>
            `
}
