import type {
  CompletionProgressCategory,
  CompletionSummary,
} from './completion-derivations'
import {
  completionArrowPath,
  completionStatIconPaths,
  completionWavePath,
} from './completion-visual-assets'
import { escapeHtml } from './escape-html'

export const shareCardWidth = 1080
export const shareCardHeight = 1920

const preferredScale = 2.7
const minClearMargin = 220
const panelWidth = 358
const panelInset = 18.6
const contentWidth = 320.8
const panelRadius = 20
const stackGap = 13.6
const bannerHeight = 46.8
const planNameLineHeight = 23.85
const planNameUnderlineSpace = 7.36
const titleHeight = 30.7
const titleMarginBottom = 21.6
const bandHeight = 94.4
const bandGlyphWidth = 48
const bandGlyphHeight = 19.2
const bandGlyphGap = 18.56
const messageLineHeight = 17.06
const durationPrimaryHeight = 19.15
const durationSecondaryHeight = 17.06
const durationGap = 2.6
const durationMarginTop = 5.4
const durationMarginBottom = 4.5
const tileWidth = 157.04
const tileHeight = 78.4
const tileGap = 6.72
const fontFamily = '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif'

const arrowBoxes = [
  { x: 2, opacity: 0.6 },
  { x: 13, opacity: 1 },
  { x: 24, opacity: 0.9 },
  { x: 35, opacity: 0.7 },
] as const

const categoryColors: Record<
  CompletionProgressCategory,
  { visual: string; line: string }
> = {
  higher: { visual: '#F59E0B', line: '#F59E0B' },
  stable: { visual: '#22C55E', line: '#22C55E' },
  lower: { visual: '#38BDF8', line: '#38BDF8' },
  unavailable: { visual: '#9CA3AF', line: '#22c55e' },
}

const num = (value: number): string => String(Math.round(value * 100) / 100)

const whitespace = /\s+/u

const wrapLines = (
  text: string,
  maxChars: number,
  maxLines: number,
): string[] => {
  const lines: string[] = []
  let current = ''
  for (const word of text.split(whitespace).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length > maxChars && current) {
      lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) {
    lines.push(current)
  }

  if (lines.length <= maxLines) {
    return lines
  }
  const kept = lines.slice(0, maxLines)
  const last = kept.at(-1) ?? ''
  kept[maxLines - 1] = `${last.slice(0, Math.max(0, maxChars - 1))}…`
  return kept
}

const horizontalFade = (
  id: string,
  color: string,
  strengths: [number, number, number],
): string => `
    <linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="${color}" stop-opacity="0"/>
      <stop offset="0.18" stop-color="${color}" stop-opacity="${strengths[0]}"/>
      <stop offset="0.5" stop-color="${color}" stop-opacity="${strengths[1]}"/>
      <stop offset="0.82" stop-color="${color}" stop-opacity="${strengths[0]}"/>
      <stop offset="1" stop-color="${color}" stop-opacity="${strengths[2]}"/>
    </linearGradient>`

const renderDefs = (
  category: CompletionProgressCategory,
  panelHeight: number,
  statsCenterX: number,
  statsCenterY: number,
): string => {
  const { line } = categoryColors[category]
  const filterRegion = `filterUnits="userSpaceOnUse" x="-40" y="-40" width="${panelWidth + 80}" height="${num(panelHeight + 80)}"`
  return `
  <defs>
    <linearGradient id="app-bg" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#090c11"/>
      <stop offset="0.34" stop-color="#111827"/>
      <stop offset="1" stop-color="#090c11"/>
    </linearGradient>
    <radialGradient id="glow-green" gradientUnits="userSpaceOnUse" cx="540" cy="0" r="797">
      <stop offset="0" stop-color="#22c55e" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#22c55e" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow-orange" gradientUnits="userSpaceOnUse" cx="972" cy="230.4" r="857">
      <stop offset="0" stop-color="#f97316" stop-opacity="0.2"/>
      <stop offset="1" stop-color="#f97316" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="stats-glow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${num(statsCenterX)} ${num(statsCenterY)}) scale(226.8 115.6)">
      <stop offset="0" stop-color="#22c55e" stop-opacity="0.52"/>
      <stop offset="0.2" stop-color="#22c55e" stop-opacity="0.24"/>
      <stop offset="0.56" stop-color="#22c55e" stop-opacity="0"/>
    </radialGradient>${horizontalFade('line-fade', line, [0.34, 0.94, 0])}
    ${horizontalFade('underline-fade', '#ffffff', [0.42, 0.94, 0])}
    <mask id="glyph-fade" maskUnits="userSpaceOnUse" x="0" y="-5" width="${bandGlyphWidth}" height="${bandGlyphHeight + 10}">
      <linearGradient id="glyph-fade-gradient" gradientUnits="userSpaceOnUse" x1="0" x2="${bandGlyphWidth}" y1="0" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0"/>
        <stop offset="0.22" stop-color="#fff"/>
        <stop offset="0.78" stop-color="#fff"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
      <rect x="0" y="-5" width="${bandGlyphWidth}" height="${bandGlyphHeight + 10}" fill="url(#glyph-fade-gradient)"/>
    </mask>
    <filter id="blur-2" ${filterRegion}><feGaussianBlur stdDeviation="2"/></filter>
    <filter id="blur-5" ${filterRegion}><feGaussianBlur stdDeviation="5"/></filter>
    <filter id="blur-11" ${filterRegion}><feGaussianBlur stdDeviation="11"/></filter>
  </defs>`
}

const renderBand = (summary: CompletionSummary, top: number): string => {
  const { category, message } = summary
  const { visual, line } = categoryColors[category]
  const center = top + bandHeight / 2
  const glyphTop = center - bandGlyphHeight / 2
  const lines = wrapLines(message, 38, 3)
  const messageTop = center - (lines.length * messageLineHeight) / 2
  const messageX = panelInset + bandGlyphWidth + bandGlyphGap
  const bottomLineY = top + bandHeight - 2

  const arrows = arrowBoxes
    .map(
      ({ x, opacity }) => `
      <g transform="translate(${x} 2.4) scale(${num(14.4 / 14)})" opacity="${opacity}">
        <path d="${completionArrowPath}" fill="none" stroke="${visual}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`,
    )
    .join('')
  const wave = `
      <g transform="translate(-48 4.8) scale(0.48)">
        <path d="${completionWavePath}" fill="none" stroke="${visual}" stroke-width="2.5" stroke-linecap="round"/>
      </g>`
  const glyph =
    category === 'unavailable'
      ? `<g class="progress-wave">${wave}</g>`
      : `<g class="progress-arrows">${arrows}</g>`

  const text = lines
    .map(
      (value, index) =>
        `<text x="${num(messageX)}" y="${num(messageTop + index * messageLineHeight + 12.2)}" font-size="13.76" font-weight="440" fill="${visual}">${escapeHtml(value)}</text>`,
    )
    .join('')

  return `
    <g class="progress-band" data-progress-category="${category}">
      <g clip-path="url(#band-clip)">
        <rect x="${panelInset}" y="${num(top + 2)}" width="${contentWidth}" height="2" fill="${line}" opacity="0.56" filter="url(#blur-5)" transform="translate(0 6)"/>
        <rect x="${panelInset}" y="${num(top + 2)}" width="${contentWidth}" height="2" fill="${line}" opacity="0.34" filter="url(#blur-11)" transform="translate(0 10)"/>
        <rect x="${panelInset}" y="${num(bottomLineY - 2)}" width="${contentWidth}" height="2" fill="${line}" opacity="0.56" filter="url(#blur-5)" transform="translate(0 -6)"/>
        <rect x="${panelInset}" y="${num(bottomLineY - 2)}" width="${contentWidth}" height="2" fill="${line}" opacity="0.34" filter="url(#blur-11)" transform="translate(0 -10)"/>
      </g>
      <clipPath id="band-clip"><rect x="${panelInset}" y="${num(top)}" width="${contentWidth}" height="${bandHeight}"/></clipPath>
      <rect x="${panelInset}" y="${num(top)}" width="${contentWidth}" height="2" fill="url(#line-fade)"/>
      <rect x="${panelInset}" y="${num(bottomLineY)}" width="${contentWidth}" height="2" fill="url(#line-fade)"/>
      <g transform="translate(${panelInset} ${num(glyphTop)})" mask="url(#glyph-fade)">${glyph}</g>
      ${text}
    </g>`
}

const renderStatTile = (
  stat: CompletionSummary['stats'][number],
  x: number,
  y: number,
): string => {
  const iconSize = 20.48
  const centerX = x + tileWidth / 2
  return `
      <g class="stat-tile" data-stat="${stat.key}">
        <rect x="${num(x + 0.5)}" y="${num(y + 0.5)}" width="${num(tileWidth - 1)}" height="${num(tileHeight - 1)}" rx="7.2" fill="none" stroke="#f8fafc" stroke-opacity="0.46"/>
        <path d="${completionStatIconPaths[stat.key]}" fill="#f8fafc" fill-opacity="0.96" transform="translate(${num(centerX - iconSize / 2)} ${num(y + 16.9)}) scale(${num(iconSize / 24)})"/>
        <text x="${num(centerX)}" y="${num(y + 57.2)}" text-anchor="middle" fill="#ffffff"><tspan font-size="19.2" font-weight="640">${escapeHtml(stat.value)}</tspan><tspan dx="4.2" font-size="13.76" font-weight="500">${escapeHtml(stat.label)}</tspan></text>
      </g>`
}

type CardLayout = {
  nameLines: string[]
  nameBlockHeight: number
  nameWidth: number
  bannerY: number
  nameY: number
  titleY: number
  bandTop: number
  durationY: number
  statsY: number
  statsHeight: number
  panelHeight: number
  scale: number
}

const computeLayout = (summary: CompletionSummary): CardLayout => {
  const nameLines = wrapLines(summary.planName, 26, 2)
  const nameBlockHeight =
    nameLines.length * planNameLineHeight + planNameUnderlineSpace
  const nameWidth = Math.min(
    contentWidth,
    Math.max(...nameLines.map((value) => value.length)) * 11.4,
  )
  const durationHeight =
    durationMarginTop +
    durationPrimaryHeight +
    (summary.durationDeltaText ? durationGap + durationSecondaryHeight : 0) +
    durationMarginBottom
  const statsHeight = tileHeight * 2 + tileGap

  const bannerY = panelInset
  const nameY = bannerY + bannerHeight + stackGap
  const titleY = nameY + nameBlockHeight + stackGap
  const bandTop = titleY + titleHeight + titleMarginBottom + stackGap
  const durationY = bandTop + bandHeight + stackGap
  const statsY = durationY + durationHeight + stackGap
  const panelHeight = statsY + statsHeight + panelInset
  const scale =
    Math.floor(
      Math.min(
        preferredScale,
        (shareCardHeight - 2 * minClearMargin) / panelHeight,
      ) * 1000,
    ) / 1000

  return {
    nameLines,
    nameBlockHeight,
    nameWidth,
    bannerY,
    nameY,
    titleY,
    bandTop,
    durationY,
    statsY,
    statsHeight,
    panelHeight,
    scale,
  }
}

const renderPlanName = (layout: CardLayout): string => {
  const centerX = panelWidth / 2
  const underlineY = layout.nameY + layout.nameBlockHeight - 1
  const underlineX = centerX - layout.nameWidth / 2
  const lines = layout.nameLines
    .map(
      (value, index) =>
        `<text x="${centerX}" y="${num(layout.nameY + 19 + index * planNameLineHeight)}" text-anchor="middle" font-size="22.08" font-weight="620" fill="#ffffff">${escapeHtml(value)}</text>`,
    )
    .join('')
  return `${lines}
    <rect x="${num(underlineX)}" y="${num(underlineY)}" width="${num(layout.nameWidth)}" height="1" fill="#ffffff" opacity="0.25" filter="url(#blur-2)"/>
    <rect x="${num(underlineX)}" y="${num(underlineY)}" width="${num(layout.nameWidth)}" height="1" fill="url(#underline-fade)"/>`
}

const renderDuration = (
  summary: CompletionSummary,
  layout: CardLayout,
): string => {
  const centerX = panelWidth / 2
  const secondary = summary.durationDeltaText
    ? `<text x="${centerX}" y="${num(layout.durationY + durationMarginTop + durationPrimaryHeight + durationGap + 13)}" text-anchor="middle" font-size="13.76" font-weight="440" fill="#ffffff">${escapeHtml(summary.durationDeltaText)}</text>`
    : ''
  return `<text x="${centerX}" y="${num(layout.durationY + durationMarginTop + 15)}" text-anchor="middle" font-size="16.8" font-weight="560" fill="#ffffff">Duration: ${summary.durationMinutes} min</text>
    ${secondary}`
}

const renderStats = (
  summary: CompletionSummary,
  layout: CardLayout,
): string => {
  const tiles = summary.stats
    .map((stat, index) =>
      renderStatTile(
        stat,
        panelInset + (index % 2) * (tileWidth + tileGap),
        layout.statsY + Math.floor(index / 2) * (tileHeight + tileGap),
      ),
    )
    .join('')
  return `<rect x="${panelInset}" y="${num(layout.statsY)}" width="${contentWidth}" height="${num(layout.statsHeight)}" fill="url(#stats-glow)"/>
    ${tiles}`
}

export const buildCompletionShareCardSvg = (
  summary: CompletionSummary,
  bannerDataUrl: string,
): string => {
  const layout = computeLayout(summary)
  const { scale, panelHeight } = layout
  const panelX = (shareCardWidth - panelWidth * scale) / 2
  const panelTop = (shareCardHeight - panelHeight * scale) / 2
  const defs = renderDefs(
    summary.category,
    panelHeight,
    panelInset + contentWidth / 2,
    layout.statsY + layout.statsHeight / 2,
  )

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${shareCardWidth}" height="${shareCardHeight}" viewBox="0 0 ${shareCardWidth} ${shareCardHeight}" font-family='${fontFamily}'>${defs}
  <rect width="${shareCardWidth}" height="${shareCardHeight}" fill="url(#app-bg)"/>
  <rect width="${shareCardWidth}" height="${shareCardHeight}" fill="url(#glow-green)"/>
  <rect width="${shareCardWidth}" height="${shareCardHeight}" fill="url(#glow-orange)"/>
  <g class="panel" transform="translate(${num(panelX)} ${num(panelTop)}) scale(${scale})">
    <rect x="0.5" y="0.5" width="${panelWidth - 1}" height="${num(panelHeight - 1)}" rx="${panelRadius}" fill="#111827" stroke="#94a3b8" stroke-opacity="0.45"/>
    <image href="${bannerDataUrl}" x="${panelInset}" y="${num(layout.bannerY)}" width="${contentWidth}" height="${bannerHeight}"/>
    ${renderPlanName(layout)}
    <text x="${panelWidth / 2}" y="${num(layout.titleY + 24.5)}" text-anchor="middle" font-size="25.6" font-weight="700" fill="#f8fafc">Completed</text>
    ${renderBand(summary, layout.bandTop)}
    ${renderDuration(summary, layout)}
    ${renderStats(summary, layout)}
  </g>
</svg>`
}
