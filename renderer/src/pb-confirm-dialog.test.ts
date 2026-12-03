import { describe, expect, it, vi } from 'vitest'
import './pb-confirm-dialog'
import type { ConfirmDialogState } from './pb-confirm-dialog'

describe('pb-confirm-dialog', () => {
  // @verifies REQ-0672, REQ-0674
  it('renders caller-supplied accessible content, actions, disabled state, and affirmative intent in light DOM', () => {
    const element = document.createElement(
      'pb-confirm-dialog',
    ) as HTMLElement & {
      state: ConfirmDialogState
    }
    document.body.append(element)
    element.state = {
      accessibleName: 'Historical rename warning',
      message: 'Save this name change?',
      dismissAction: 'dismiss-rename-warning',
      dismissLabel: 'Keep Editing',
      confirmAction: 'save-name',
      confirmLabel: 'Save Name',
      controlsDisabled: true,
    }

    expect(element.shadowRoot).toBeNull()
    expect(
      element
        .querySelector('[role="alertdialog"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('confirm-dialog-title')
    expect(element.querySelector('.confirm-dialog-title')?.textContent).toBe(
      'Historical rename warning',
    )
    expect(
      element.querySelector('[data-ui-action="dismiss-rename-warning"]')
        ?.textContent,
    ).toBe('Keep Editing')
    expect(
      element
        .querySelector('[data-ui-action="save-name"]')
        ?.classList.contains('configurator-action-primary'),
    ).toBe(true)
    expect(
      [...element.querySelectorAll<HTMLButtonElement>('button')].every(
        (button) => button.disabled,
      ),
    ).toBe(true)
  })

  // @verifies REQ-0673
  it('renders caller-supplied destructive confirmation presentation', () => {
    const element = document.createElement(
      'pb-confirm-dialog',
    ) as HTMLElement & {
      state: ConfirmDialogState
    }
    document.body.append(element)
    element.state = {
      accessibleName: 'Delete draft gym?',
      title: 'Delete draft gym?',
      message: 'This will also delete 1 station.',
      dismissAction: 'dismiss-delete-gym-warning',
      dismissLabel: 'Cancel',
      confirmAction: 'delete-gym',
      confirmLabel: 'Delete',
      intent: 'destructive',
    }

    expect(element.querySelector('.confirm-dialog-title')?.textContent).toBe(
      'Delete draft gym?',
    )
    expect(
      element
        .querySelector('[data-ui-action="delete-gym"]')
        ?.classList.contains('configurator-action-danger'),
    ).toBe(true)
  })

  // @verifies REQ-0675, REQ-0676, REQ-0678
  it('focuses the safe dismiss action, contains Tab, dismisses on Escape, and returns focus to its invoker', () => {
    const invoker = document.createElement('button')
    invoker.textContent = 'Delete gym'
    document.body.append(invoker)
    invoker.focus()
    const element = document.createElement(
      'pb-confirm-dialog',
    ) as HTMLElement & {
      state: ConfirmDialogState | null
    }
    document.body.append(element)
    element.state = {
      accessibleName: 'Delete gym?',
      message: 'This will delete the gym.',
      dismissAction: 'dismiss-delete-gym-warning',
      dismissLabel: 'Cancel',
      confirmAction: 'delete-gym',
      confirmLabel: 'Delete',
      intent: 'destructive',
    }

    const dismiss = element.querySelector<HTMLButtonElement>(
      '.configurator-action-dismiss',
    )!
    const confirm = element.querySelector<HTMLButtonElement>(
      '.configurator-action-danger',
    )!
    expect(document.activeElement).toBe(dismiss)
    confirm.focus()
    confirm.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    )
    expect(document.activeElement).toBe(dismiss)
    dismiss.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      }),
    )
    expect(document.activeElement).toBe(confirm)

    const dismissed = vi.fn()
    dismiss.addEventListener('click', dismissed)
    dismiss.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(dismissed).toHaveBeenCalledOnce()
    element.remove()
    expect(document.activeElement).toBe(invoker)
  })

  // @verifies REQ-0677, REQ-0679
  it('does not dismiss a disabled confirmation with Escape or return focus to a removed invoker', () => {
    const invoker = document.createElement('button')
    document.body.append(invoker)
    invoker.focus()
    const element = document.createElement(
      'pb-confirm-dialog',
    ) as HTMLElement & {
      state: ConfirmDialogState | null
    }
    document.body.append(element)
    element.state = {
      accessibleName: 'Saving changes',
      message: 'Saving is in progress.',
      dismissAction: 'dismiss-save',
      dismissLabel: 'Cancel',
      confirmAction: 'save',
      confirmLabel: 'Save',
      controlsDisabled: true,
    }

    const dismiss = element.querySelector<HTMLButtonElement>(
      '.configurator-action-dismiss',
    )!
    const dismissed = vi.fn()
    dismiss.addEventListener('click', dismissed)
    dismiss.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(dismissed).not.toHaveBeenCalled()
    invoker.remove()
    element.remove()
    expect(document.activeElement).not.toBe(invoker)
  })

  // @verifies REQ-0680
  it('renders caller-supplied text as text, never as markup', () => {
    const element = document.createElement(
      'pb-confirm-dialog',
    ) as HTMLElement & { state: ConfirmDialogState | null }
    document.body.append(element)
    element.state = {
      accessibleName: 'Delete <b>gym</b>?',
      message: '<i>Really</i> delete?',
      dismissAction: 'dismiss',
      dismissLabel: '<u>Cancel</u>',
      confirmAction: 'confirm',
      confirmLabel: 'Delete',
    }

    expect(element.querySelector('b, i, u')).toBeNull()
    expect(element.querySelector('.confirm-dialog-message')?.textContent).toBe(
      '<i>Really</i> delete?',
    )
  })

  // @verifies REQ-0681
  it('omits the backdrop when the caller disables it', () => {
    const element = document.createElement(
      'pb-confirm-dialog',
    ) as HTMLElement & { state: ConfirmDialogState | null }
    document.body.append(element)
    const state: ConfirmDialogState = {
      accessibleName: 'Leave?',
      message: 'Leave this page?',
      dismissAction: 'dismiss',
      dismissLabel: 'Stay',
      confirmAction: 'confirm',
      confirmLabel: 'Leave',
    }
    element.state = state
    expect(element.querySelector('.confirm-dialog-backdrop')).not.toBeNull()

    element.state = { ...state, backdrop: false }
    expect(element.querySelector('.confirm-dialog-backdrop')).toBeNull()
    expect(element.querySelector('.confirm-dialog')).not.toBeNull()
  })

  // @verifies REQ-0682
  it('renders nothing while the state is null', () => {
    const element = document.createElement(
      'pb-confirm-dialog',
    ) as HTMLElement & { state: ConfirmDialogState | null }
    document.body.append(element)
    element.state = null

    expect(element.innerHTML).toBe('')
  })
})
