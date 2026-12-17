import type { WorkoutExercisesPerformanceRow } from './workout-contract'
import { escapeHtml } from './escape-html'

type StrengthMetricFamily = 'kg' | 'reps' | 'time'
export type StrengthStationMode = 'primary' | 'all'
type StrengthPoint = {
  timestampMs: number
  value: number
  stationId: string | null
  stationLabel: string
  isPrimaryStation: boolean
}
type StrengthMetricMode = {
  id: string
  label: string
  family: StrengthMetricFamily
  stationModes: StrengthStationMode[]
  points: StrengthPoint[]
}
type StrengthProgressionData = {
  metricModes: StrengthMetricMode[]
}
type StrengthChartRenderable = {
  modeId: string
  headline: string
  family: StrengthMetricFamily
  stationMode: StrengthStationMode
  basisSessionCount: number
  yTicks: number[]
  yAxisLabel: string
  segments: Array<{
    stationLabel: string
    points: Array<{ x: number; y: number }>
  }>
  xLabels: Array<{ text: string; x: number }>
  hasData: boolean
}
type StrengthProgressionRenderable = {
  metricModes: StrengthMetricMode[]
  selectedStationMode: StrengthStationMode
  supportsStationModeAll: boolean
  basisSessionCount: number
  charts: StrengthChartRenderable[]
}

const STRENGTH_PRIMARY_STATION_ID = '__primary__'
const STRENGTH_PRIMARY_STATION_LABEL = 'Primary station'

const clampToLast12Months = (timestampMs: number, nowMs: number): boolean =>
  timestampMs >= nowMs - 365 * 24 * 60 * 60 * 1000 &&
  timestampMs <= nowMs + 24 * 60 * 60 * 1000

type RawStrengthPoint = {
  occurred_at?: string
  value?: number
  station_id?: string | null
  station_label?: string | null
  is_primary_station?: boolean
}

type RawStrengthMetricMode = {
  id?: string
  label?: string
  family?: string
  station_modes?: string[]
  points?: RawStrengthPoint[]
}

const defaultMetricLabels: Record<StrengthMetricFamily, string> = {
  kg: 'Load',
  reps: 'Reps',
  time: 'Time',
}

const toMetricFamily = (
  family: string | undefined,
): StrengthMetricFamily | null =>
  family === 'kg' || family === 'reps' || family === 'time' ? family : null

const toStationMode = (value: string): StrengthStationMode | null =>
  value === 'all' || value === 'primary' ? value : null

const normalizeStationModes = (
  stationModes: string[] | undefined,
): StrengthStationMode[] => {
  const modes = Array.from(
    new Set(
      (stationModes ?? [])
        .map(toStationMode)
        .filter((value): value is StrengthStationMode => value !== null),
    ),
  )
  return modes.length === 0 ? ['primary', 'all'] : modes
}

const nonBlank = (value: string | null | undefined): string | null =>
  value && value.trim().length > 0 ? value : null

const resolveStationLabel = (
  point: RawStrengthPoint,
  stationId: string | null,
): string => {
  const stationLabel = nonBlank(point.station_label)
  if (stationLabel !== null) {
    return stationLabel
  }
  return stationId === null ? STRENGTH_PRIMARY_STATION_LABEL : 'Station'
}

const occurredAtTimestamp = (point: RawStrengthPoint): number =>
  typeof point.occurred_at === 'string'
    ? Number(new Date(point.occurred_at).getTime())
    : Number.NaN

const normalizeStrengthPoint = (
  point: RawStrengthPoint,
  nowMs: number,
): StrengthPoint | null => {
  const timestampMs = occurredAtTimestamp(point)
  if (
    !(Number.isFinite(timestampMs) && clampToLast12Months(timestampMs, nowMs))
  ) {
    return null
  }

  if (typeof point.value !== 'number' || !Number.isFinite(point.value)) {
    return null
  }

  const stationId = nonBlank(point.station_id)
  return {
    timestampMs,
    value: point.value,
    stationId,
    stationLabel: resolveStationLabel(point, stationId),
    isPrimaryStation: point.is_primary_station === true,
  }
}

const normalizeStrengthMetricMode = (
  mode: RawStrengthMetricMode,
  modeIndex: number,
  nowMs: number,
): StrengthMetricMode | null => {
  const family = toMetricFamily(mode.family)
  if (!family) {
    return null
  }

  const points = (mode.points ?? [])
    .map((point) => normalizeStrengthPoint(point, nowMs))
    .filter((point): point is StrengthPoint => point !== null)
    .sort((left, right) => left.timestampMs - right.timestampMs)

  return {
    id: mode.id && mode.id.length > 0 ? mode.id : `${family}-${modeIndex + 1}`,
    label:
      mode.label && mode.label.length > 0
        ? mode.label
        : defaultMetricLabels[family],
    family,
    stationModes: normalizeStationModes(mode.station_modes),
    points,
  }
}

export const normalizeStrengthProgressionData = (
  row: WorkoutExercisesPerformanceRow | null,
): StrengthProgressionData => {
  const raw = (row ?? {}) as unknown as {
    strength_progression_12m?: {
      metric_modes?: RawStrengthMetricMode[]
    }
  }
  const nowMs = Date.now()
  const sourceModes = raw.strength_progression_12m?.metric_modes ?? []
  const metricModes = sourceModes
    .map((mode, modeIndex) =>
      normalizeStrengthMetricMode(mode, modeIndex, nowMs),
    )
    .filter((mode): mode is StrengthMetricMode => mode !== null)

  return { metricModes }
}

const formatStrengthValue = (
  value: number,
  family: StrengthMetricFamily,
): string => {
  if (family === 'kg') {
    return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)} kg`
  }

  if (family === 'reps') {
    return `${Math.round(value)} reps`
  }

  const wholeSeconds = Math.max(0, Math.round(value))
  const minutes = Math.floor(wholeSeconds / 60)
  const seconds = wholeSeconds % 60
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60)
    const remainingMinutes = minutes % 60
    return `${hours}:${String(remainingMinutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

const formatStrengthDateLabel = (timestampMs: number): string =>
  new Intl.DateTimeFormat('en-US', { month: 'short', year: '2-digit' }).format(
    timestampMs,
  )

const resolveTickStepCandidates = (
  family: StrengthMetricFamily,
): [number, ...number[]] => {
  if (family === 'kg') {
    return [2.5, 5, 10, 20, 25, 50]
  }
  if (family === 'reps') {
    return [1, 2, 3, 5, 10, 15]
  }
  return [15, 30, 60, 120, 300, 600]
}

const resolveVerticalAxisTicks = (
  values: number[],
  family: StrengthMetricFamily,
): { ticks: number[]; axisMin: number; axisMax: number } => {
  const candidates = resolveTickStepCandidates(family)
  if (values.length === 0) {
    const step = candidates[0]
    return {
      ticks: [0, step, step * 2],
      axisMin: 0,
      axisMax: step * 2,
    }
  }

  let min = Math.min(...values)
  let max = Math.max(...values)
  if (Math.abs(max - min) < Number.EPSILON) {
    const step = candidates[0]
    min -= step
    max += step
  }

  for (const step of candidates) {
    const axisMin = Math.floor(min / step) * step
    const axisMax = Math.ceil(max / step) * step
    const count = Math.round((axisMax - axisMin) / step) + 1
    if (count >= 2 && count <= 5) {
      return {
        ticks: Array.from(
          { length: count },
          (_, index) => axisMin + index * step,
        ),
        axisMin,
        axisMax,
      }
    }
  }

  const first = min
  const middle = min + (max - min) / 2
  const last = max
  return { ticks: [first, middle, last], axisMin: first, axisMax: last }
}

const resolveStrengthTrendHeadline = (mode: StrengthMetricMode): string => {
  if (mode.family === 'kg') {
    return mode.id === 'estimated-1rm' ? 'Estimated 1RM Trend' : 'Load Trend'
  }

  if (mode.family === 'reps') {
    return 'Rep Trend'
  }

  return 'Time Trend'
}

const strengthChartFrame = {
  width: 640,
  height: 244,
  padTop: 14,
  padRight: 12,
  padBottom: 42,
  padLeft: 76,
}
const strengthChartInnerWidth =
  strengthChartFrame.width -
  strengthChartFrame.padLeft -
  strengthChartFrame.padRight
const strengthChartInnerHeight =
  strengthChartFrame.height -
  strengthChartFrame.padTop -
  strengthChartFrame.padBottom
const DAY_MS = 24 * 60 * 60 * 1000

const yAxisLabels: Record<StrengthMetricFamily, string> = {
  kg: 'Load (kg)',
  reps: 'Reps',
  time: 'Time',
}

const pointsForStationMode = (
  mode: StrengthMetricMode,
  stationMode: StrengthStationMode,
): StrengthPoint[] =>
  stationMode === 'primary'
    ? mode.points.filter((point) => point.isPrimaryStation)
    : mode.points

const resolveTimestampDomain = (timestamps: number[]): [number, number] => {
  const minTimestamp =
    timestamps.length > 0 ? Math.min(...timestamps) : Date.now() - 365 * DAY_MS
  const maxTimestamp =
    timestamps.length > 0 ? Math.max(...timestamps) : Date.now()
  return Math.abs(maxTimestamp - minTimestamp) < 1000
    ? [minTimestamp - DAY_MS, maxTimestamp + DAY_MS]
    : [minTimestamp, maxTimestamp]
}

const groupPointsByStation = (
  points: StrengthPoint[],
): Array<{ stationLabel: string; points: StrengthPoint[] }> => {
  const byStation = new Map<
    string,
    { stationLabel: string; points: StrengthPoint[] }
  >()
  for (const point of points) {
    const stationKey = point.stationId ?? STRENGTH_PRIMARY_STATION_ID
    const station = byStation.get(stationKey)
    if (station) {
      station.points.push(point)
    } else {
      byStation.set(stationKey, {
        stationLabel: point.stationLabel,
        points: [point],
      })
    }
  }
  return Array.from(byStation.values())
}

const resolveXLabels = (
  timestamps: number[],
  timestampToX: (timestampMs: number) => number,
): Array<{ text: string; x: number }> => {
  const sortedUniqueTimestamps = Array.from(new Set(timestamps)).sort(
    (left, right) => left - right,
  )
  const desiredHorizontalLabelCount = Math.min(
    4,
    Math.max(2, sortedUniqueTimestamps.length),
  )
  const xLabelIndexes = Array.from(
    { length: desiredHorizontalLabelCount },
    (_, index) =>
      desiredHorizontalLabelCount === 1
        ? 0
        : Math.round(
            (index * (sortedUniqueTimestamps.length - 1)) /
              (desiredHorizontalLabelCount - 1),
          ),
  )
  return Array.from(new Set(xLabelIndexes))
    .map(
      (index) =>
        sortedUniqueTimestamps[index] ??
        sortedUniqueTimestamps[0] ??
        Date.now(),
    )
    .map((timestampMs) => ({
      text: formatStrengthDateLabel(timestampMs),
      x: timestampToX(timestampMs),
    }))
}

const buildStrengthChart = (
  mode: StrengthMetricMode,
  resolvedStationMode: StrengthStationMode,
): StrengthChartRenderable => {
  const { padTop, padLeft } = strengthChartFrame
  const modeStationMode = mode.stationModes.includes(resolvedStationMode)
    ? resolvedStationMode
    : (mode.stationModes[0] ?? 'primary')
  const pointsForStation = pointsForStationMode(mode, modeStationMode)
  const allTimestamps = pointsForStation.map((point) => point.timestampMs)
  const [domainStart, domainEnd] = resolveTimestampDomain(allTimestamps)
  const yAxis = resolveVerticalAxisTicks(
    pointsForStation.map((point) => point.value),
    mode.family,
  )
  const yRange = Math.max(1e-9, yAxis.axisMax - yAxis.axisMin)
  const xRange = Math.max(1, domainEnd - domainStart)
  const timestampToX = (timestampMs: number): number =>
    padLeft + ((timestampMs - domainStart) / xRange) * strengthChartInnerWidth

  const pointToSvg = (point: StrengthPoint): { x: number; y: number } => ({
    x: timestampToX(point.timestampMs),
    y:
      padTop +
      strengthChartInnerHeight -
      ((point.value - yAxis.axisMin) / yRange) * strengthChartInnerHeight,
  })

  const segments = groupPointsByStation(pointsForStation)
    .map((station) => ({
      stationLabel: station.stationLabel,
      points: station.points
        .sort((left, right) => left.timestampMs - right.timestampMs)
        .map(pointToSvg),
    }))
    .filter((segment) => segment.points.length > 0)

  return {
    modeId: mode.id,
    headline: resolveStrengthTrendHeadline(mode),
    family: mode.family,
    stationMode: modeStationMode,
    basisSessionCount: pointsForStation.length,
    yTicks: yAxis.ticks,
    yAxisLabel: yAxisLabels[mode.family],
    segments,
    xLabels: resolveXLabels(allTimestamps, timestampToX),
    hasData: pointsForStation.length > 0,
  }
}

export const renderStrengthProgression = (
  data: StrengthProgressionData,
  selectedStationMode: StrengthStationMode,
): StrengthProgressionRenderable => {
  const metricModes = data.metricModes
  if (metricModes.length === 0) {
    return {
      metricModes: [],
      selectedStationMode: 'primary',
      supportsStationModeAll: false,
      basisSessionCount: 0,
      charts: [],
    }
  }

  const hasOtherStationData = metricModes.some((mode) =>
    mode.points.some((point) => !point.isPrimaryStation),
  )
  const supportsStationModeAll =
    metricModes.some((mode) => mode.stationModes.includes('all')) &&
    hasOtherStationData
  const resolvedStationMode =
    selectedStationMode === 'all' && supportsStationModeAll ? 'all' : 'primary'
  const charts = metricModes.map((mode) =>
    buildStrengthChart(mode, resolvedStationMode),
  )

  return {
    metricModes,
    selectedStationMode: resolvedStationMode,
    supportsStationModeAll,
    basisSessionCount: charts[0]?.basisSessionCount ?? 0,
    charts,
  }
}

export const renderStrengthProgressionSection = (
  chart: StrengthProgressionRenderable,
): string => {
  if (chart.metricModes.length === 0) {
    return `
      <section class="progress-card progress-card--trend exercise-variant-strength-card exercise-variant-strength-card--gray" aria-label="Strength progression for last 12 months">
        <h3 class="exercise-variant-strength-title">Strength Progression</h3>
        <p class="exercise-variant-strength-subtitle">Last 12 months</p>
        <p class="progress-empty-copy exercise-variant-strength-empty">Not enough strength data yet.</p>
      </section>
    `
  }

  const { width, height, padTop, padRight, padLeft } = strengthChartFrame
  const innerHeight = strengthChartInnerHeight
  const stationModeOptions: StrengthStationMode[] = ['primary', 'all']

  return `
    <section class="progress-card progress-card--trend exercise-variant-strength-card" aria-label="Strength progression for last 12 months">
      <h3 class="exercise-variant-strength-title">Strength Progression</h3>
      <p class="exercise-variant-strength-subtitle">Last 12 months</p>
      <div class="exercise-variant-strength-controls">
        <div class="exercise-variant-strength-station-toggle" role="group" aria-label="Strength station mode">
          ${stationModeOptions
            .map((mode) => {
              const selected = chart.selectedStationMode === mode
              const allowed = mode === 'primary' || chart.supportsStationModeAll
              const label =
                mode === 'primary' ? 'Primary station' : 'All stations'
              return `<button type="button" class="exercise-variant-strength-station-button${selected ? ' is-selected' : ''}" data-strength-control="station-mode" data-strength-station-mode="${mode}"${allowed ? '' : ' disabled'}>${label}</button>`
            })
            .join('')}
        </div>
      </div>
      <div class="exercise-variant-strength-panels">
        ${chart.charts
          .map((metricChart) => {
            const yAxisMin = metricChart.yTicks[0] ?? 0
            const yAxisMax = metricChart.yTicks.at(-1) ?? 1
            const yAxisRange = Math.max(1e-9, yAxisMax - yAxisMin)

            if (!metricChart.hasData) {
              return `
                <article class="exercise-variant-strength-panel">
                  <h3 class="exercise-variant-strength-panel-title">${escapeHtml(metricChart.headline)}</h3>
                  <p class="progress-empty-copy exercise-variant-strength-empty">Not enough strength data for this mode.</p>
                </article>
              `
            }

            return `
              <article class="exercise-variant-strength-panel">
                <h3 class="exercise-variant-strength-panel-title">${escapeHtml(metricChart.headline)}</h3>
                <svg class="progress-trend-svg exercise-variant-strength-svg" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">
                  ${metricChart.yTicks
                    .map((value) => {
                      const y =
                        padTop +
                        innerHeight -
                        ((value - yAxisMin) / yAxisRange) * innerHeight
                      return `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" class="progress-trend-grid"></line><text x="8" y="${y}" class="progress-trend-axis-label exercise-variant-strength-axis-label" dominant-baseline="central">${escapeHtml(formatStrengthValue(value, metricChart.family))}</text>`
                    })
                    .join('')}
                  ${metricChart.segments
                    .map((segment, segmentIndex) => {
                      const path = segment.points
                        .map(
                          (point, pointIndex) =>
                            `${pointIndex === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
                        )
                        .join(' ')
                      const dots = segment.points
                        .map(
                          (point) =>
                            `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="4.5" class="progress-trend-dot exercise-variant-strength-dot exercise-variant-strength-dot--${segmentIndex % 4}"></circle>`,
                        )
                        .join('')
                      return `<path d="${path}" class="progress-trend-line exercise-variant-strength-line exercise-variant-strength-line--${segmentIndex % 4}"></path>${dots}`
                    })
                    .join('')}
                </svg>
                ${
                  metricChart.stationMode === 'all' &&
                  metricChart.segments.length > 1
                    ? `<ul class="exercise-variant-strength-legend">${metricChart.segments
                        .map(
                          (segment, segmentIndex) =>
                            `<li class="exercise-variant-strength-legend-item"><span class="exercise-variant-strength-legend-swatch exercise-variant-strength-legend-swatch--${segmentIndex % 4}" aria-hidden="true"></span>${escapeHtml(segment.stationLabel)}</li>`,
                        )
                        .join('')}</ul>`
                    : ''
                }
              </article>
            `
          })
          .join('')}
      </div>
    </section>
  `
}
