import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuthGate } from './auth-gate'

describe('auth-gate', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  const flush = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

  // @verifies REQ-0604
  it('calls initApp when session is valid', async () => {
    const app = document.createElement('div')
    const initApp = vi.fn()

    const gate = createAuthGate(
      app,
      initApp,
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          authenticated: true,
          user: {
            id: 'user-1',
            display_name: 'Alice',
            login: 'alice',
            registration_date: '2026-04-10T09:15:00.000Z',
            favorite_gym_id: 'gym-1',
          },
        }),
      }),
    )

    await gate.init()

    expect(initApp).toHaveBeenCalledWith(app, {
      id: 'user-1',
      displayName: 'Alice',
      login: 'alice',
      registrationDate: '2026-04-10T09:15:00.000Z',
      favoriteGymId: 'gym-1',
    })
  })

  // @verifies REQ-0605
  it('renders login when unauthorized session is detected', async () => {
    const app = document.createElement('div')
    const initApp = vi.fn()

    const gate = createAuthGate(
      app,
      initApp,
      vi.fn().mockResolvedValue({ ok: false, status: 401 }),
    )

    await gate.init()

    const login = app.querySelector('pb-login')
    expect(login).toBeTruthy()
    expect(app.textContent ?? '').toContain('Login')
  })

  // @verifies REQ-0606
  it('renders verification error when session check fails with non-401', async () => {
    const app = document.createElement('div')

    const gate = createAuthGate(
      app,
      vi.fn(),
      vi.fn().mockResolvedValue({ ok: false, status: 500 }),
    )

    await gate.init()

    expect(app.textContent ?? '').toContain(
      'Unable to verify session. Please sign in.',
    )
  })

  // @verifies REQ-0607
  it('renders network error when session fetch throws', async () => {
    const app = document.createElement('div')

    const gate = createAuthGate(
      app,
      vi.fn(),
      vi.fn().mockRejectedValue(new Error('offline')),
    )

    await gate.init()

    expect(app.textContent ?? '').toContain(
      'Network error. Please sign in when online.',
    )
  })

  // @verifies REQ-0608, REQ-0613
  it('submits login with same-origin credentials', async () => {
    const app = document.createElement('div')
    const initApp = vi.fn()

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          authenticated: true,
          user: {
            id: 'user-2',
            display_name: 'Bob',
            login: 'bob',
            registration_date: '2026-04-10T09:15:00.000Z',
            favorite_gym_id: null,
          },
        }),
      })

    const gate = createAuthGate(app, initApp, fetchMock)
    await gate.init()

    const loginEl = app.querySelector('pb-login') as HTMLElement
    loginEl.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'auth-submit',
          payload: { login: 'bob', password: 'key' },
        },
      }),
    )

    await flush()

    expect(fetchMock).toHaveBeenNthCalledWith(2, '/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login: 'bob', password: 'key' }),
      credentials: 'same-origin',
    })
    expect(initApp).toHaveBeenCalledWith(app, {
      id: 'user-2',
      displayName: 'Bob',
      login: 'bob',
      registrationDate: '2026-04-10T09:15:00.000Z',
      favoriteGymId: null,
    })
  })

  // @verifies REQ-0610
  it('shows invalid key message on 401 login response', async () => {
    const app = document.createElement('div')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: false, status: 401 })

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.init()

    const loginEl = app.querySelector('pb-login') as HTMLElement
    loginEl.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'auth-submit',
          payload: { login: 'wrong', password: 'wrong-pass' },
        },
      }),
    )

    await flush()

    expect(app.textContent ?? '').toContain('Invalid login or password.')
  })

  // @verifies REQ-0609
  it('shows login-required message without posting blank login', async () => {
    const app = document.createElement('div')

    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 })

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.init()

    const loginEl = app.querySelector('pb-login') as HTMLElement
    loginEl.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'auth-submit',
          payload: { login: '   ', password: 'key' },
        },
      }),
    )

    await flush()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(app.textContent ?? '').toContain('Login is required.')
  })

  // @verifies REQ-0611
  it('shows generic login error on non-401 login response', async () => {
    const app = document.createElement('div')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: false, status: 500 })

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.init()

    const loginEl = app.querySelector('pb-login') as HTMLElement
    loginEl.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'auth-submit',
          payload: { login: 'user', password: 'key' },
        },
      }),
    )

    await flush()

    expect(app.textContent ?? '').toContain('Unable to sign in. Try again.')
  })

  // @verifies REQ-0611
  it('shows generic login error when login request throws', async () => {
    const app = document.createElement('div')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockRejectedValueOnce(new Error('offline'))

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.init()

    const loginEl = app.querySelector('pb-login') as HTMLElement
    loginEl.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: {
          action: 'auth-submit',
          payload: { login: 'user', password: 'key' },
        },
      }),
    )

    await flush()

    expect(app.textContent ?? '').toContain('Unable to sign in. Try again.')
  })

  // @verifies REQ-0614
  it('ignores non-auth-submit UI actions', async () => {
    const app = document.createElement('div')

    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401 })
    const gate = createAuthGate(app, vi.fn(), fetchMock)

    await gate.init()

    const loginEl = app.querySelector('pb-login') as HTMLElement
    loginEl.dispatchEvent(
      new CustomEvent('pb-ui-action', {
        bubbles: true,
        composed: true,
        detail: { action: 'toggle-password' },
      }),
    )

    await flush()

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  // @verifies REQ-0602
  it('checks session with same-origin credentials', async () => {
    const app = document.createElement('div')
    const initApp = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401 })

    const gate = createAuthGate(app, initApp, fetchMock)
    await gate.init()

    expect(fetchMock).toHaveBeenCalledWith('/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
    })
  })

  // @verifies REQ-0615
  it('posts to logout endpoint with same-origin credentials', async () => {
    const app = document.createElement('div')
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 })

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.logout()

    expect(fetchMock).toHaveBeenCalledWith('/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    })
  })

  // @verifies REQ-0616
  it('completes logout even when the logout request fails', async () => {
    const app = document.createElement('div')
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'))

    const gate = createAuthGate(app, vi.fn(), fetchMock)

    await expect(gate.logout()).resolves.toBeUndefined()
  })

  // @verifies REQ-0603
  it('shows a loading placeholder instead of the app while the session is being checked', async () => {
    const app = document.createElement('div')
    const initApp = vi.fn()
    let resolveSession: (value: { ok: boolean; status: number }) => void =
      () => {}
    const fetchMock = vi.fn().mockReturnValue(
      new Promise<{ ok: boolean; status: number }>((resolve) => {
        resolveSession = resolve
      }),
    )

    const gate = createAuthGate(app, initApp, fetchMock)
    const pending = gate.init()

    expect(app.querySelector('.auth-loading')).not.toBeNull()
    expect(app.querySelector('pb-login')).toBeNull()
    expect(initApp).not.toHaveBeenCalled()

    resolveSession({ ok: false, status: 401 })
    await pending

    expect(app.querySelector('.auth-loading')).toBeNull()
    expect(app.querySelector('pb-login')).not.toBeNull()
  })

  // @verifies REQ-0608
  it('posts the trimmed login and the unmodified password', async () => {
    const app = document.createElement('div')
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: true, status: 200 })

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.init()
    await gate.submitCredentials('  bob  ', ' key ')

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ login: 'bob', password: ' key ' }),
      }),
    )
  })

  // @verifies REQ-0612
  it('locks the sign-in form while the login request is in flight', async () => {
    const app = document.createElement('div')
    document.body.append(app)
    let resolveLogin: (value: { ok: boolean; status: number }) => void =
      () => {}
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockReturnValueOnce(
        new Promise<{ ok: boolean; status: number }>((resolve) => {
          resolveLogin = resolve
        }),
      )

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.init()
    const submitting = gate.submitCredentials('bob', 'key')

    expect(app.querySelector<HTMLInputElement>('#login')?.disabled).toBe(true)
    expect(app.querySelector<HTMLInputElement>('#password')?.disabled).toBe(
      true,
    )
    expect(
      app.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled,
    ).toBe(true)

    resolveLogin({ ok: false, status: 401 })
    await submitting

    expect(app.querySelector<HTMLInputElement>('#login')?.disabled).toBe(false)
  })

  // @verifies REQ-0621
  it('keeps credentials and session out of web storage and request headers', async () => {
    localStorage.clear()
    sessionStorage.clear()
    const app = document.createElement('div')
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: true, status: 200 })

    const gate = createAuthGate(app, vi.fn(), fetchMock)
    await gate.init()
    await gate.submitCredentials('bob', 'secret-key')
    await gate.logout()

    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    for (const [, init] of fetchMock.mock.calls) {
      const headerNames = Object.keys(init?.headers ?? {}).map((name) =>
        name.toLowerCase(),
      )
      expect(headerNames).not.toContain('authorization')
      expect(headerNames).not.toContain('cookie')
      expect(init?.credentials).toBe('same-origin')
    }
  })
})
