import { beforeEach, describe, expect, it, vi } from 'vitest'
import createAuthGate from './auth-gate'

describe('auth-gate', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  const flush = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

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
      }) as any,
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

  it('renders login when unauthorized session is detected', async () => {
    const app = document.createElement('div')
    const initApp = vi.fn()

    const gate = createAuthGate(
      app,
      initApp,
      vi.fn().mockResolvedValue({ ok: false, status: 401 }) as any,
    )

    await gate.init()

    const login = app.querySelector('pb-login')
    expect(login).toBeTruthy()
    expect(app.textContent ?? '').toContain('Login')
  })

  it('renders verification error when session check fails with non-401', async () => {
    const app = document.createElement('div')

    const gate = createAuthGate(
      app,
      vi.fn(),
      vi.fn().mockResolvedValue({ ok: false, status: 500 }) as any,
    )

    await gate.init()

    expect(app.textContent ?? '').toContain(
      'Unable to verify session. Please sign in.',
    )
  })

  it('renders network error when session fetch throws', async () => {
    const app = document.createElement('div')

    const gate = createAuthGate(
      app,
      vi.fn(),
      vi.fn().mockRejectedValue(new Error('offline')) as any,
    )

    await gate.init()

    expect(app.textContent ?? '').toContain(
      'Network error. Please sign in when online.',
    )
  })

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

    const gate = createAuthGate(app, initApp, fetchMock as any)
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

  it('shows invalid key message on 401 login response', async () => {
    const app = document.createElement('div')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: false, status: 401 })

    const gate = createAuthGate(app, vi.fn(), fetchMock as any)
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

  it('shows login-required message without posting blank login', async () => {
    const app = document.createElement('div')

    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 })

    const gate = createAuthGate(app, vi.fn(), fetchMock as any)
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

  it('shows generic login error on non-401 login response', async () => {
    const app = document.createElement('div')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: false, status: 500 })

    const gate = createAuthGate(app, vi.fn(), fetchMock as any)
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

  it('shows generic login error when login request throws', async () => {
    const app = document.createElement('div')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockRejectedValueOnce(new Error('offline'))

    const gate = createAuthGate(app, vi.fn(), fetchMock as any)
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

  it('ignores non-auth-submit UI actions', async () => {
    const app = document.createElement('div')

    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401 })
    const gate = createAuthGate(app, vi.fn(), fetchMock as any)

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

  it('checks session with same-origin credentials', async () => {
    const app = document.createElement('div')
    const initApp = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401 })

    const gate = createAuthGate(app, initApp, fetchMock as any)
    await gate.init()

    expect(fetchMock).toHaveBeenCalledWith('/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
    })
  })

  it('posts to logout endpoint with same-origin credentials', async () => {
    const app = document.createElement('div')
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 })

    const gate = createAuthGate(app, vi.fn(), fetchMock as any)
    await gate.logout()

    expect(fetchMock).toHaveBeenCalledWith('/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    })
  })
})
