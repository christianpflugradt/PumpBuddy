import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModalFocus } from './modal-focus'

const mount = (html: string): HTMLElement => {
  const root = document.createElement('div')
  root.innerHTML = html
  document.body.append(root)
  return root
}

const dialogOf = (inner: string): string => `<div role="dialog">${inner}</div>`

const key = (name: string, shiftKey = false): KeyboardEvent =>
  new KeyboardEvent('keydown', { key: name, shiftKey, cancelable: true })

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ModalFocus', () => {
  // @verifies REQ-0959, REQ-0961
  it('focuses the initial control and returns focus to the invoker on close', () => {
    const root = mount(
      [
        '<button id="opener">Open</button>',
        dialogOf('<input id="first">'),
      ].join(''),
    )
    const modal = new ModalFocus(root)

    modal.open(root.querySelector<HTMLElement>('#opener'), '#first')
    expect(document.activeElement?.id).toBe('first')
    modal.close()
    expect(document.activeElement?.id).toBe('opener')
  })

  // @verifies REQ-0961
  it('returns focus to the re-rendered twin of an invoker without id', () => {
    const root = mount(
      '<button data-ui-action="open" data-variant-id="v-1">Open</button><input id="first">',
    )
    const modal = new ModalFocus(root)
    modal.open(root.querySelector<HTMLElement>('button'), '#first')

    root.innerHTML =
      '<button data-ui-action="open" data-variant-id="v-1">Open</button>'
    modal.close()

    expect(document.activeElement).toBe(root.querySelector('button'))
  })

  // @verifies REQ-0962
  it('focuses the fallback when the invoker is gone or disabled', () => {
    const root = mount(
      '<button id="opener">Open</button><input id="first"><input id="fallback">',
    )
    const modal = new ModalFocus(root)
    modal.open(root.querySelector<HTMLElement>('#opener'), '#first')
    root.querySelector('#opener')?.remove()
    modal.close('#fallback')
    expect(document.activeElement?.id).toBe('fallback')

    root.insertAdjacentHTML('afterbegin', '<button id="opener">Open</button>')
    modal.open(root.querySelector<HTMLElement>('#opener'), '#first')
    root.querySelector<HTMLButtonElement>('#opener')!.disabled = true
    modal.close('#fallback')
    expect(document.activeElement?.id).toBe('fallback')
  })

  // @verifies REQ-0961
  it('dismisses on Escape and ignores keys without a dialog', () => {
    const root = mount(dialogOf('<input>'))
    const modal = new ModalFocus(root)
    const dismiss = vi.fn()
    const dialog = root.querySelector<HTMLElement>('[role=dialog]')

    const escapeEvent = key('Escape')
    expect(modal.handleKeyDown(escapeEvent, dialog, dismiss)).toBe(true)
    expect(escapeEvent.defaultPrevented).toBe(true)
    expect(dismiss).toHaveBeenCalledTimes(1)

    expect(modal.handleKeyDown(key('Escape'), null, dismiss)).toBe(false)
    expect(modal.handleKeyDown(key('a'), dialog, dismiss)).toBe(false)
    expect(dismiss).toHaveBeenCalledTimes(1)
  })

  // @verifies REQ-0960
  it('cycles Tab and Shift+Tab inside the visible controls of the dialog', () => {
    const root = mount(
      dialogOf(
        '<input id="a"><button id="b">B</button><button id="c" hidden>C</button>',
      ),
    )
    const modal = new ModalFocus(root)
    const dialog = root.querySelector<HTMLElement>('[role=dialog]')
    const dismiss = vi.fn()
    const focusId = (id: string): void =>
      root.querySelector<HTMLElement>(`#${id}`)!.focus()

    focusId('b')
    const forward = key('Tab')
    modal.handleKeyDown(forward, dialog, dismiss)
    expect(forward.defaultPrevented).toBe(true)
    expect(document.activeElement?.id).toBe('a')

    const backward = key('Tab', true)
    modal.handleKeyDown(backward, dialog, dismiss)
    expect(backward.defaultPrevented).toBe(true)
    expect(document.activeElement?.id).toBe('b')

    focusId('a')
    const inside = key('Tab')
    modal.handleKeyDown(inside, dialog, dismiss)
    expect(inside.defaultPrevented).toBe(false)

    const outside = mount('<button id="out">Out</button>')
    outside.querySelector<HTMLElement>('#out')!.focus()
    modal.handleKeyDown(key('Tab'), dialog, dismiss)
    expect(document.activeElement?.id).toBe('a')
  })
})
