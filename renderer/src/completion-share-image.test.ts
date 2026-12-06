import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompletionSummary } from './completion-derivations'
const loadModule = async () => await import('./completion-share-image')

const file = new File(['png'], 'pumpbuddy-workout.png', { type: 'image/png' })

const summary: CompletionSummary = {
  planName: 'Push',
  category: 'stable',
  message: 'Steady today.',
  durationMinutes: 40,
  durationDeltaText: null,
  stats: [],
}

const bannerFetch = () =>
  vi.fn().mockResolvedValue({
    ok: true,
    blob: () => Promise.resolve(new Blob(['png'], { type: 'image/png' })),
  })

const fakeImage = () =>
  ({ src: '', decode: () => Promise.resolve() }) as unknown as HTMLImageElement

const fakeCanvas = () =>
  ({
    getContext: () => ({ drawImage: vi.fn() }),
    toBlob: (callback: (value: Blob | null) => void) =>
      callback(new Blob(['x'], { type: 'image/png' })),
  }) as unknown as HTMLCanvasElement

describe('completion-share-image', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  // @verifies REQ-0775, REQ-0777
  it('hands the PNG as the only payload to the share sheet when files can be shared', async () => {
    const { shareOrDownloadImage } = await loadModule()
    const share = vi.fn().mockResolvedValue(undefined)
    const download = vi.fn()

    const outcome = await shareOrDownloadImage(file, {
      target: { canShare: () => true, share },
      download,
    })

    expect(outcome).toBe('shared')
    expect(share).toHaveBeenCalledWith({ files: [file] })
    expect(download).not.toHaveBeenCalled()
  })

  // @verifies REQ-0775, REQ-0777
  it.each([
    ['no share function', {}],
    ['files not shareable', { canShare: () => false, share: vi.fn() }],
    ['no canShare function', { share: vi.fn() }],
  ])('downloads the PNG when %s', async (_name, target) => {
    const { shareOrDownloadImage } = await loadModule()
    const download = vi.fn()

    const outcome = await shareOrDownloadImage(file, { target, download })

    expect(outcome).toBe('downloaded')
    expect(download).toHaveBeenCalledWith(file)
  })

  // @verifies REQ-0775, REQ-0777
  it('treats a cancelled share sheet as no error', async () => {
    const { shareOrDownloadImage } = await loadModule()
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException('cancelled', 'AbortError'))

    await expect(
      shareOrDownloadImage(file, {
        target: { canShare: () => true, share },
        download: vi.fn(),
      }),
    ).resolves.toBe('cancelled')
  })

  // @verifies REQ-0775, REQ-0777
  it('rethrows other share failures', async () => {
    const { shareOrDownloadImage } = await loadModule()
    const share = vi.fn().mockRejectedValue(new Error('boom'))

    await expect(
      shareOrDownloadImage(file, {
        target: { canShare: () => true, share },
        download: vi.fn(),
      }),
    ).rejects.toThrow('boom')
  })

  // @verifies REQ-0770, REQ-0776, REQ-0777
  it('prepares a 1080 x 1920 PNG file with the fixed name from the decoded SVG', async () => {
    const { prepareCompletionShareImage } = await loadModule()
    const drawImage = vi.fn()
    const blob = new Blob(['x'], { type: 'image/png' })
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (callback: (value: Blob | null) => void, type: string) => {
        expect(type).toBe('image/png')
        callback(blob)
      },
    }
    const image = { src: '', decode: vi.fn().mockResolvedValue(undefined) }

    const prepared = await prepareCompletionShareImage(summary, {
      fetchBanner: bannerFetch(),
      render: {
        createImage: () => image as unknown as HTMLImageElement,
        createCanvas: () => canvas as unknown as HTMLCanvasElement,
      },
    })

    expect(prepared.name).toBe('pumpbuddy-workout.png')
    expect(prepared.type).toBe('image/png')
    expect(decodeURIComponent(image.src)).toContain('Steady today.')
    expect(image.src.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true)
    expect(canvas.width).toBe(1080)
    expect(canvas.height).toBe(1920)
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 1080, 1920)
    expect(image.decode.mock.invocationCallOrder[0]).toBeLessThan(
      drawImage.mock.invocationCallOrder[0] ?? 0,
    )
  })

  // @verifies REQ-0777
  it('fails when the canvas cannot export', async () => {
    const { prepareCompletionShareImage } = await loadModule()

    await expect(
      prepareCompletionShareImage(summary, {
        fetchBanner: bannerFetch(),
        render: {
          createImage: () =>
            ({
              decode: () => Promise.resolve(),
            }) as unknown as HTMLImageElement,
          createCanvas: () =>
            ({
              getContext: () => ({ drawImage: vi.fn() }),
              toBlob: (callback: (value: Blob | null) => void) =>
                callback(null),
            }) as unknown as HTMLCanvasElement,
        },
      }),
    ).rejects.toThrow('png export failed')
  })

  // @verifies REQ-0777
  it('fetches the banner once per session but retries after a failure', async () => {
    const { prepareCompletionShareImage } = await loadModule()
    const fetchBanner = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValue({
        ok: true,
        blob: () => Promise.resolve(new Blob(['png'], { type: 'image/png' })),
      })
    const render = {
      createImage: () => fakeImage(),
      createCanvas: () => fakeCanvas(),
    }

    await expect(
      prepareCompletionShareImage(summary, { fetchBanner, render }),
    ).rejects.toThrow('banner unavailable')
    await prepareCompletionShareImage(summary, { fetchBanner, render })
    await prepareCompletionShareImage(summary, { fetchBanner, render })

    expect(fetchBanner).toHaveBeenCalledTimes(2)
  })
})
