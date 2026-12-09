import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pbCompletionScreenTag,
  registerPbCompletionScreen,
} from './pb-completion-screen'
import type { CompletionScreenState } from './pb-completion-screen'
import type { WorkoutPlan } from './workout-types'

const prepare = vi.hoisted(() => vi.fn())

vi.mock('./completion-share-image', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./completion-share-image')>()),
  prepareCompletionShareImage: prepare,
}))

type ScreenElement = HTMLElement & {
  state: CompletionScreenState | null
  shareDeps: {
    target: {
      canShare?: () => boolean
      share?: (data: { files: File[] }) => Promise<void>
    }
    download: (file: File) => void
  } | null
}

const state: CompletionScreenState = {
  plan: { id: 'p', name: 'Push', exercises: [] } as unknown as WorkoutPlan,
  completion: {
    startedAt: '2026-01-01T10:00:00Z',
    completedAt: '2026-01-01T11:00:00Z',
    workoutProgress: 1,
    workoutProgressStatus: 'AVAILABLE',
  },
}

const png = new File(['png'], 'pumpbuddy-workout.png', { type: 'image/png' })
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const mount = (): ScreenElement => {
  const element = document.createElement(pbCompletionScreenTag) as ScreenElement
  document.body.append(element)
  element.state = state
  return element
}

const shareButton = (element: HTMLElement) =>
  element.querySelector<HTMLButtonElement>('[data-share-image]')

describe('pb-completion-screen share image', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    prepare.mockReset()
    registerPbCompletionScreen()
  })

  // @verifies REQ-0769
  it('offers Share image next to Return to Start', () => {
    prepare.mockResolvedValue(png)
    const element = mount()

    const buttons = [...element.querySelectorAll('.step-actions button')].map(
      (button) => button.textContent?.trim(),
    )
    expect(buttons).toEqual(['Return to Start', 'Share image'])
    expect(shareButton(element)?.getAttribute('aria-label')).toBe('Share image')
  })

  // @verifies REQ-0776, REQ-0772
  it('prepares the image from the shown message before the tap and shares it synchronously', async () => {
    prepare.mockResolvedValue(png)
    const element = mount()
    await settle()
    const share = vi.fn().mockResolvedValue(undefined)
    element.shareDeps = {
      target: { canShare: () => true, share },
      download: vi.fn(),
    }

    shareButton(element)?.click()

    expect(share).toHaveBeenCalledTimes(1)
    expect(share).toHaveBeenCalledWith({ files: [png] })
    expect(prepare).toHaveBeenCalledTimes(1)
    const summary = prepare.mock.calls[0]?.[0] as { message: string }
    expect(
      element.querySelector('.completion-progress-message')?.textContent,
    ).toBe(summary.message)
  })

  // @verifies REQ-0776
  it('renders on the tap when the image is not ready and shows a busy state meanwhile', async () => {
    let resolve: (file: File) => void = () => undefined
    prepare.mockReturnValue(
      new Promise<File>((done) => {
        resolve = done
      }),
    )
    const element = mount()
    const share = vi.fn().mockResolvedValue(undefined)
    element.shareDeps = {
      target: { canShare: () => true, share },
      download: vi.fn(),
    }

    shareButton(element)?.click()

    expect(shareButton(element)?.disabled).toBe(true)
    expect(shareButton(element)?.getAttribute('aria-busy')).toBe('true')
    expect(share).not.toHaveBeenCalled()

    resolve(png)
    await settle()

    expect(share).toHaveBeenCalledWith({ files: [png] })
    expect(shareButton(element)?.disabled).toBe(false)
    expect(shareButton(element)?.getAttribute('aria-busy')).toBe('false')
  })

  // @verifies REQ-0775
  it('downloads when files cannot be shared', async () => {
    prepare.mockResolvedValue(png)
    const element = mount()
    await settle()
    const download = vi.fn()
    element.shareDeps = { target: {}, download }

    shareButton(element)?.click()
    await settle()

    expect(download).toHaveBeenCalledWith(png)
  })

  // @verifies REQ-0775
  it('shows no error when the share sheet is cancelled', async () => {
    prepare.mockResolvedValue(png)
    const element = mount()
    await settle()
    element.shareDeps = {
      target: {
        canShare: () => true,
        share: () => Promise.reject(new DOMException('x', 'AbortError')),
      },
      download: vi.fn(),
    }

    shareButton(element)?.click()
    await settle()

    expect(element.querySelector('.completion-share-status')?.textContent).toBe(
      '',
    )
  })

  // @verifies REQ-0775
  it('shows a failure and keeps the screen usable, then retries the render on the next tap', async () => {
    prepare.mockRejectedValueOnce(new Error('no banner')).mockResolvedValue(png)
    const element = mount()
    await settle()
    const download = vi.fn()
    element.shareDeps = { target: {}, download }

    shareButton(element)?.click()
    await settle()
    expect(download).toHaveBeenCalledWith(png)

    prepare.mockRejectedValue(new Error('still broken'))
    const second = mount()
    await settle()
    second.shareDeps = { target: {}, download: vi.fn() }
    shareButton(second)?.click()
    await settle()

    expect(
      second.querySelector('.completion-share-status')?.textContent,
    ).toContain('could not be shared')
    expect(shareButton(second)?.disabled).toBe(false)
    expect(
      second.querySelector('[data-ui-action="return-to-start"]'),
    ).not.toBeNull()
  })

  // @verifies REQ-1137
  it('shows nothing about Strava without a share', () => {
    prepare.mockResolvedValue(png)
    const element = mount()

    expect(element.querySelector('.strava-share')).toBeNull()
  })

  // @verifies REQ-1137
  it('shows the Strava share status and dispatches the share action with the workout id', () => {
    prepare.mockResolvedValue(png)
    const element = mount()
    element.state = {
      ...state,
      completion: {
        ...state.completion,
        workoutId: 'w1',
        stravaShare: { status: 'NOT_SHARED' },
      },
    }
    const actions: unknown[] = []
    element.addEventListener('pb-ui-action', (event) => {
      actions.push((event as CustomEvent).detail)
    })

    expect(
      element
        .querySelector('.strava-share')
        ?.getAttribute('data-strava-share-status'),
    ).toBe('NOT_SHARED')
    element
      .querySelector<HTMLButtonElement>('[data-ui-action="share-on-strava"]')
      ?.click()

    expect(actions).toEqual([
      { action: 'share-on-strava', payload: { workoutId: 'w1' } },
    ])
  })

  // @verifies REQ-1137
  it('shows the retry button for a failed share and the link for a shared one', () => {
    prepare.mockResolvedValue(png)
    const element = mount()
    element.state = {
      ...state,
      completion: {
        ...state.completion,
        workoutId: 'w1',
        stravaShare: { status: 'FAILED', error_code: 'UNAVAILABLE' },
      },
    }
    expect(
      element
        .querySelector('[data-ui-action="share-on-strava"]')
        ?.textContent?.trim(),
    ).toBe('Retry')

    element.state = {
      ...state,
      completion: {
        ...state.completion,
        workoutId: 'w1',
        stravaShare: { status: 'SHARED', strava_activity_id: 11 },
      },
    }
    expect(element.querySelector('a')?.getAttribute('href')).toBe(
      'https://www.strava.com/activities/11',
    )
  })
})
