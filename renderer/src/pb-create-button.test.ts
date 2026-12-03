import { describe, expect, it } from 'vitest'
import './pb-create-button'

describe('pb-create-button', () => {
  // @verifies REQ-0683
  it('renders a page-level create action from its label and action attributes', () => {
    const element = document.createElement('pb-create-button')
    element.setAttribute('action', 'start-configurator-exercise-create')
    element.setAttribute('label', 'New Exercise')
    document.body.append(element)

    const button = element.querySelector('button')
    expect(button?.textContent).toBe('+ New Exercise')
    expect(button?.dataset.uiAction).toBe('start-configurator-exercise-create')
    expect(button?.classList.contains('nav-button-primary')).toBe(true)
    expect(button?.classList.contains('action-button-primary')).toBe(true)
  })

  // @verifies REQ-0684
  it('renders nothing when the label or action attribute is missing', () => {
    const withoutLabel = document.createElement('pb-create-button')
    withoutLabel.setAttribute('action', 'create-thing')
    const withoutAction = document.createElement('pb-create-button')
    withoutAction.setAttribute('label', 'New Thing')
    document.body.append(withoutLabel, withoutAction)

    expect(withoutLabel.querySelector('button')).toBeNull()
    expect(withoutAction.querySelector('button')).toBeNull()
  })
})
