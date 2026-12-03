import { describe, expect, it } from 'vitest'
import { TextInputBinding } from './text-input-binding'

describe('TextInputBinding', () => {
  // @verifies REQ-0963
  it('restores focus and caret after a renderer replaces the input', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    host.innerHTML = '<input data-field="name" value="">'
    const binding = new TextInputBinding(host, ({ value }) => {
      host.innerHTML = `<input data-field="name" value="${value}">`
    })
    binding.connect()

    const first = host.querySelector<HTMLInputElement>('[data-field="name"]')!
    first.focus()
    first.value = 'Ca'
    first.setSelectionRange(2, 2)
    first.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()

    const updatedInput = host.querySelector<HTMLInputElement>(
      '[data-field="name"]',
    )!
    expect(updatedInput).toBe(first)
    expect(updatedInput.value).toBe('Ca')
    expect(document.activeElement).toBe(updatedInput)
    expect(updatedInput.selectionStart).toBe(2)
    binding.disconnect()
  })

  // @verifies REQ-0964
  it('keeps focus on the next field when the input restore is queued', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const renderFields = (value: string) => {
      const firstField = document.createElement('input')
      firstField.dataset.field = 'a'
      firstField.value = value
      const nextField = document.createElement('input')
      nextField.dataset.field = 'b'
      host.replaceChildren(firstField, nextField)
    }
    renderFields('')
    const binding = new TextInputBinding(host, ({ value }) =>
      renderFields(value),
    )
    binding.connect()
    try {
      const first = host.querySelector<HTMLInputElement>('[data-field="a"]')!
      first.focus()
      first.value = 'a'
      first.dispatchEvent(new Event('input', { bubbles: true }))

      const next = host.querySelector<HTMLInputElement>('[data-field="b"]')!
      next.focus()
      await Promise.resolve()
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      })

      expect(document.activeElement).toBe(next)
    } finally {
      binding.disconnect()
      host.remove()
    }
  })
})
