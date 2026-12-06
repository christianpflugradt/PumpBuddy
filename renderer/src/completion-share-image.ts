import type { CompletionSummary } from './completion-derivations'
import {
  buildCompletionShareCardSvg,
  shareCardHeight,
  shareCardWidth,
} from './completion-share-card'
import { completionBannerSrc } from './completion-visual-assets'

const shareImageFileName = 'pumpbuddy-workout.png'

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

type ShareTarget = {
  canShare?: (data: { files: File[] }) => boolean
  share?: (data: { files: File[] }) => Promise<void>
}

export type ShareImageDeps = {
  target: ShareTarget
  download: (file: File) => void
}

type RenderPngDeps = {
  createImage: () => HTMLImageElement
  createCanvas: () => HTMLCanvasElement
}

let bannerDataUrlPromise: Promise<string> | null = null

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result)))
    reader.addEventListener('error', () =>
      reject(new Error('banner unreadable')),
    )
    reader.readAsDataURL(blob)
  })

const loadBannerDataUrl = (
  fetchBanner: typeof fetch = (...args) => fetch(...args),
): Promise<string> => {
  bannerDataUrlPromise ??= fetchBanner(completionBannerSrc)
    .then((response) => {
      if (!response.ok) {
        throw new Error('banner unavailable')
      }
      return response.blob()
    })
    .then(readAsDataUrl)
    .catch((error: unknown) => {
      bannerDataUrlPromise = null
      throw error
    })
  return bannerDataUrlPromise
}

const defaultRenderDeps: RenderPngDeps = {
  createImage: () => new Image(),
  createCanvas: () => document.createElement('canvas'),
}

const renderSvgToPng = async (
  svg: string,
  deps: RenderPngDeps = defaultRenderDeps,
): Promise<Blob> => {
  const image = deps.createImage()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()

  const canvas = deps.createCanvas()
  canvas.width = shareCardWidth
  canvas.height = shareCardHeight
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('canvas unavailable')
  }
  context.drawImage(image, 0, 0, shareCardWidth, shareCardHeight)

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new Error('png export failed'))
      }
    }, 'image/png')
  })
}

export const prepareCompletionShareImage = async (
  summary: CompletionSummary,
  deps: { fetchBanner?: typeof fetch; render?: RenderPngDeps } = {},
): Promise<File> => {
  const banner = await loadBannerDataUrl(deps.fetchBanner)
  const blob = await renderSvgToPng(
    buildCompletionShareCardSvg(summary, banner),
    deps.render,
  )
  return new File([blob], shareImageFileName, { type: 'image/png' })
}

const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError'

export const shareOrDownloadImage = async (
  file: File,
  deps: ShareImageDeps,
): Promise<ShareOutcome> => {
  const { target } = deps
  const payload = { files: [file] }
  if (target.share && target.canShare?.(payload)) {
    try {
      await target.share(payload)
      return 'shared'
    } catch (error) {
      if (isAbort(error)) {
        return 'cancelled'
      }
      throw error
    }
  }

  deps.download(file)
  return 'downloaded'
}

const downloadFile = (file: File): void => {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const browserShareDeps = (): ShareImageDeps => ({
  target: {
    canShare: navigator.canShare?.bind(navigator),
    share: navigator.share?.bind(navigator),
  },
  download: downloadFile,
})
