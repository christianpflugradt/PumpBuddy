import { describe, expect, it } from 'vitest'
import './pb-configurator-status'

describe('pb-configurator-status', () => {
  // @verifies REQ-0901
  it.each([
    ['new', 'Draft'],
    ['active', 'Active'],
    ['inactive', 'Inactive'],
  ] as const)('maps %s to %s with its semantic class', (value, label) => {
    const element = document.createElement('pb-configurator-status')
    element.setAttribute('value', value)
    document.body.append(element)

    expect(element.textContent).toBe(label)
    expect(element.classList.contains('configurator-status')).toBe(true)
    expect(element.classList.contains(`configurator-status--${value}`)).toBe(
      true,
    )
  })
  // @verifies REQ-0902
  it('renders no label for a missing or unknown status', () => {
    for (const value of [null, 'archived']) {
      const element = document.createElement('pb-configurator-status')
      if (value !== null) {
        element.setAttribute('value', value)
      }
      document.body.append(element)

      expect(element.textContent).toBe('')
      expect(element.className).toBe('configurator-status')
    }
  })
})
