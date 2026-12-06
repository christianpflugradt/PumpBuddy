import type { CompletionStatKey } from './completion-derivations'

const bannerVersion = '20260401-2'

export const completionBannerSrc = `/images/banner.png?v=${bannerVersion}`

export const completionArrowPath = 'M3 2.5 L10 7 L3 11.5'

export const completionWavePath = [
  'M0 10',
  'C10 4, 20 4, 30 10',
  'S50 16, 60 10',
  'S80 4, 90 10',
  'S110 16, 120 10',
  'S140 4, 150 10',
  'S170 16, 180 10',
  'S200 10, 200 10',
].join(' ')

export const completionStatIconPaths: Record<CompletionStatKey, string> = {
  exercises:
    'M3 9h2v6H3V9zm3-2h2v10H6V7zm3 4h6v2H9v-2zm7-4h2v10h-2V7zm3 2h2v6h-2V9z',
  sets: 'M4 6h12v2H4V6zm0 5h16v2H4v-2zm0 5h10v2H4v-2z',
  reps: 'M12 4a8 8 0 0 1 7.2 4.5l-1.8.9A6 6 0 1 0 18 12h2a8 8 0 1 1-8-8zm5.6.4L21 5v3.4h-1.8V6.8L16.8 9 15.6 7.8l2-1.9z',
  'kg-moved':
    'M12 5c4.1 0 7 1.5 7 3.5S16.1 12 12 12s-7-1.5-7-3.5S7.9 5 12 5zm-7 6c0 2 2.9 3.5 7 3.5s7-1.5 7-3.5v2.5c0 2-2.9 3.5-7 3.5s-7-1.5-7-3.5V11zm0 5c0 2 2.9 3.5 7 3.5s7-1.5 7-3.5v2.5c0 2-2.9 3.5-7 3.5s-7-1.5-7-3.5V16z',
}
