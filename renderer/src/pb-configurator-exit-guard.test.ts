import { describe, expect, it } from 'vitest'
import './pb-configurator-exit-guard'

describe('pb-configurator-exit-guard', () => {
  // @verifies REQ-0966
  it('uses the shared confirmation dialog with the required discard choices', () => {
    const element = document.createElement(
      'pb-configurator-exit-guard',
    ) as HTMLElement & {
      state: { open: boolean }
    }
    document.body.append(element)
    element.state = { open: true }

    expect(element.querySelector('.confirm-dialog-title')?.textContent).toBe(
      'Discard changes?',
    )
    expect(
      element.querySelector(
        '[data-ui-action="continue-configurator-draft-editing"]',
      )?.textContent,
    ).toBe('Continue Editing')
    expect(
      element.querySelector('[data-ui-action="discard-configurator-draft"]')
        ?.textContent,
    ).toBe('Discard Changes')
  })
})
