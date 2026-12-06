import { describe, expect, it } from 'vitest'
import type {
  CompletionProgressCategory,
  CompletionSummary,
} from './completion-derivations'
import {
  buildCompletionShareCardSvg,
  shareCardHeight,
  shareCardWidth,
} from './completion-share-card'

const banner = 'data:image/png;base64,AAAA'
const numberPattern = /[\d.]+/gu
const strokeWidthPattern = /stroke-width="3.2"/gu
const externalUrlPattern = /url\((?!#)/u

const summaryOf = (
  category: CompletionProgressCategory,
  overrides: Partial<CompletionSummary> = {},
): CompletionSummary => ({
  planName: 'Push Day',
  category,
  message: "Keep doing what you're doing.",
  durationMinutes: 62,
  durationDeltaText: '8 min longer than usual',
  stats: [
    { key: 'exercises', value: '6', label: 'exercises' },
    { key: 'sets', value: '18', label: 'sets' },
    { key: 'reps', value: '1,142', label: 'reps' },
    { key: 'kg-moved', value: '12,480', label: 'kg moved' },
  ],
  ...overrides,
})

const colorOf = {
  higher: '#F59E0B',
  stable: '#22C55E',
  lower: '#38BDF8',
} as const

describe('completion-share-card', () => {
  // @verifies REQ-0770
  it('declares a 1080 x 1920 canvas in the fixed dark design', () => {
    const svg = buildCompletionShareCardSvg(summaryOf('stable'), banner)

    expect(svg).toContain(
      `width="${shareCardWidth}" height="${shareCardHeight}"`,
    )
    expect(shareCardWidth).toBe(1080)
    expect(shareCardHeight).toBe(1920)
    expect(svg).toContain('#090c11')
    expect(svg).toContain('#111827')
    expect(svg).not.toContain('prefers-color-scheme')
    expect(svg).not.toContain('foreignObject')
    expect(svg).not.toMatch(externalUrlPattern)
  })

  // @verifies REQ-0771, REQ-0772
  it('shows the values and the message it is given and nothing else', () => {
    const svg = buildCompletionShareCardSvg(
      summaryOf('lower', { message: 'Every workout has its place.' }),
      banner,
    )

    expect(svg).toContain(`href="${banner}"`)
    for (const text of [
      'Push Day',
      'Completed',
      'Every workout has its place.',
      'Duration: 62 min',
      '8 min longer than usual',
      '12,480',
      'kg moved',
      'exercises',
      'sets',
      'reps',
    ]) {
      expect(svg).toContain(text)
    }
    expect(svg).not.toContain('Return to Start')
    expect(svg).not.toContain('Share image')
  })

  // @verifies REQ-0771
  it('omits the deviation line when there is none', () => {
    const svg = buildCompletionShareCardSvg(
      summaryOf('stable', { durationDeltaText: null }),
      banner,
    )

    expect(svg).not.toContain('than usual')
  })

  // @verifies REQ-0773
  it.each(['higher', 'stable', 'lower'] as const)(
    'draws four static arrows in the colour of %s',
    (category) => {
      const svg = buildCompletionShareCardSvg(summaryOf(category), banner)

      expect(svg.match(strokeWidthPattern)).toHaveLength(4)
      expect(svg).toContain(`stroke="${colorOf[category]}" stroke-width="3.2"`)
      expect(svg).toContain(`fill="${colorOf[category]}"`)
      expect(svg).not.toContain('<animate')
      expect(svg).not.toContain('wave')
    },
  )

  // @verifies REQ-0773
  it('draws the grey wave without comparison data', () => {
    const svg = buildCompletionShareCardSvg(summaryOf('unavailable'), banner)

    expect(svg).toContain('progress-wave')
    expect(svg).toContain('#9CA3AF')
    expect(svg.match(strokeWidthPattern)).toBeNull()
    expect(svg).not.toContain('<animate')
  })

  // @verifies REQ-0771
  it('escapes user text', () => {
    const svg = buildCompletionShareCardSvg(
      summaryOf('stable', { planName: 'A & B <x> "q" \'s\'' }),
      banner,
    )

    expect(svg).toContain('A &amp; B &lt;x&gt; &quot;q&quot; &#39;s&#39;')
    expect(svg).not.toContain('<x>')
  })

  // @verifies REQ-0774
  it.each([true, false])(
    'keeps at least 220 px clear at the top and the bottom (deviation %s)',
    (withDelta) => {
      const svg = buildCompletionShareCardSvg(
        summaryOf('higher', {
          durationDeltaText: withDelta ? '8 min longer than usual' : null,
          planName:
            'A very long training plan name that wraps over several lines',
        }),
        banner,
      )

      const panel = new DOMParser()
        .parseFromString(svg, 'image/svg+xml')
        .querySelector('g.panel')
      const [x, top, scale] = [
        ...(panel?.getAttribute('transform') ?? '').matchAll(numberPattern),
      ].map((match) => Number(match[0]))
      const panelHeight =
        (Number(panel?.querySelector('rect')?.getAttribute('height')) + 1) *
        (scale ?? 1)

      expect(top).toBeGreaterThanOrEqual(220)
      expect((top ?? 0) + panelHeight).toBeLessThanOrEqual(1920 - 220)
      expect(x).toBeGreaterThan(0)
      expect(Math.abs(1920 - ((top ?? 0) * 2 + panelHeight))).toBeLessThan(2)
    },
  )

  // @verifies REQ-0770
  it('is deterministic', () => {
    expect(buildCompletionShareCardSvg(summaryOf('higher'), banner)).toBe(
      buildCompletionShareCardSvg(summaryOf('higher'), banner),
    )
  })
})
