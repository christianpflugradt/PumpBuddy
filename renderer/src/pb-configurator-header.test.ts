import { describe, expect, it } from 'vitest'
import './pb-configurator-header'

describe('pb-configurator-header', () => {
  // @verifies REQ-0918
  it('renders its Configurator title, context, and accessible banner in light DOM', () => {
    const element = document.createElement('pb-configurator-header')
    element.setAttribute('title', 'Exercises')
    element.setAttribute(
      'context',
      'Manage the canonical movements and their variants.',
    )
    element.setAttribute('banner', '')
    document.body.append(element)

    expect(element.querySelector('header.configurator-header')).not.toBeNull()
    expect(element.querySelector('h1')?.textContent).toBe('Exercises')
    expect(element.querySelector('p')?.textContent).toBe(
      'Manage the canonical movements and their variants.',
    )
    expect(element.querySelector('img')?.alt).toBe('PumpBuddy banner')
  })

  // @verifies REQ-0918
  it('omits optional context and banner markup', () => {
    const element = document.createElement('pb-configurator-header')
    element.setAttribute('title', 'Current plan')
    document.body.append(element)

    expect(element.querySelector('h1')?.textContent).toBe('Current plan')
    expect(element.querySelector('p')).toBeNull()
    expect(element.querySelector('img')).toBeNull()
  })
  // @verifies REQ-0919
  it('renders a markup-like title and context as plain text', () => {
    const element = document.createElement('pb-configurator-header')
    element.setAttribute('title', '<b>Legs</b>')
    element.setAttribute('context', '<i>Heavy</i>')
    document.body.append(element)

    expect(element.querySelector('h1')?.textContent).toBe('<b>Legs</b>')
    expect(element.querySelector('p')?.textContent).toBe('<i>Heavy</i>')
    expect(element.querySelector('b, i')).toBeNull()
  })
})
