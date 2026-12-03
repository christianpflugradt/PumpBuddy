import { beforeEach, describe, expect, it, vi } from 'vitest'

const { registerAppShellMock } = vi.hoisted(() => ({
  registerAppShellMock: vi.fn(),
}))

vi.mock('./styles.scss', () => ({}))
vi.mock('./pumpbuddy-app', () => ({
  pumpbuddyAppTag: 'pumpbuddy-app',
  registerAppShell: registerAppShellMock,
}))

describe('main', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    registerAppShellMock.mockClear()
    vi.resetModules()
  })

  // @verifies REQ-0601
  it('mounts one application shell and registers it', async () => {
    await import('./main')

    expect(registerAppShellMock).toHaveBeenCalledTimes(1)
    expect(document.querySelectorAll('pumpbuddy-app')).toHaveLength(1)
  })

  // @verifies REQ-0601
  it('reuses an application shell that is already in the document', async () => {
    const existing = document.createElement('pumpbuddy-app')
    document.body.append(existing)

    await import('./main')

    const shells = document.querySelectorAll('pumpbuddy-app')
    expect(shells).toHaveLength(1)
    expect(shells[0]).toBe(existing)
  })
})
