import { html, type TemplateResult } from 'lit-html'
import type { AppState } from './workout-types'
import type { ConfirmDialogState } from './pb-confirm-dialog'
import type { ExerciseStepViewModel } from './pb-exercise-screen-view-model'

export const renderJumpToCurrentExercise = (
  view: ExerciseStepViewModel,
): TemplateResult | string =>
  view.isReadMode
    ? html`<div class="step-actions-read-primary">
                <button
                  type="button"
                  class="nav-button nav-button-primary action-button action-button-primary"
                  data-ui-action="jump-to-current-exercise"
                  ?disabled=${view.jumpToCurrentExerciseDisabled}
                >
                  Jump to Current Exercise
                </button>
              </div>`
    : ''

const renderForwardNavigation = (
  view: ExerciseStepViewModel,
): TemplateResult | string => {
  if (view.isLastStep) {
    return html`<button
                    type="button"
                    class="nav-button nav-button-secondary action-button action-button-secondary"
                    data-ui-action="finish-workout"
                    ?disabled=${view.forwardNavigationDisabled}
                  >
                    ${view.controlsDisabled ? 'Saving...' : 'Finish Workout'}
                  </button>`
  }
  if (view.requiresFallbackConfirmation) {
    return ''
  }
  return html`<button
                      type="button"
                      class="nav-button nav-button-secondary action-button action-button-secondary"
                      data-ui-action="next-exercise"
                      ?disabled=${view.forwardNavigationDisabled}
                    >
                      ${view.controlsDisabled ? 'Saving...' : 'Next'}
                    </button>`
}

export const renderStepActions = (
  view: ExerciseStepViewModel,
): TemplateResult => html`
        <div class="step-actions">
          <div class="step-actions-secondary">
            <button
              type="button"
              class="nav-button nav-button-secondary action-button action-button-secondary"
              data-ui-action="previous-exercise"
              ?disabled=${view.previousExerciseDisabled}
            >
              Back
            </button>
            ${renderForwardNavigation(view)}
          </div>
        </div>

        ${
          view.canCancelWorkout
            ? html`<div class="step-actions-tertiary">
                <button
                  type="button"
                  class="nav-button nav-button-tertiary action-button action-button-tertiary cancel-button"
                  data-ui-action="cancel-workout"
                >
                  Cancel Workout
                </button>
              </div>`
            : ''
        }
`

const titledDialogState = (
  confirmDialog: AppState['confirmDialog'],
  controlsDisabled: boolean,
): ConfirmDialogState | null =>
  confirmDialog.message && confirmDialog.title
    ? {
        accessibleName: confirmDialog.title,
        message: confirmDialog.message,
        dismissAction: 'confirm-dialog-dismiss',
        dismissLabel: confirmDialog.dismissActionLabel ?? 'Cancel',
        confirmAction: 'confirm-dialog-confirm',
        confirmLabel: confirmDialog.confirmActionLabel ?? 'Confirm',
        controlsDisabled,
      }
    : null

export const renderConfirmDialogs = (
  confirmDialog: AppState['confirmDialog'],
  controlsDisabled: boolean,
): TemplateResult => html`
        <pb-confirm-dialog
          .state=${titledDialogState(confirmDialog, controlsDisabled)}
        ></pb-confirm-dialog>
        ${
          confirmDialog.message && !confirmDialog.title
            ? html`
              <div class="confirm-dialog-layer" role="presentation">
                <div class="confirm-dialog-backdrop" role="presentation"></div>
                <section
                  class="confirm-dialog"
                  role="alertdialog"
                  aria-modal="true"
                  aria-label="Confirmation dialog"
                >
                  <p class="confirm-dialog-message">${confirmDialog.message}</p>
                  <div class="confirm-dialog-actions">
                    <button
                      type="button"
                      class="nav-button nav-button-secondary"
                      data-ui-action="confirm-dialog-dismiss"
                      ?disabled=${controlsDisabled}
                    >
                      ${confirmDialog.dismissActionLabel ?? 'Keep Editing'}
                    </button>
                    <button
                      type="button"
                      class="nav-button nav-button-primary"
                      data-ui-action="confirm-dialog-confirm"
                      ?disabled=${controlsDisabled}
                    >
                      ${confirmDialog.confirmActionLabel ?? 'Confirm'}
                    </button>
                  </div>
                </section>
              </div>
            `
            : ''
        }
`
