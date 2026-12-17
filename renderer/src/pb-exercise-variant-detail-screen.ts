import type { WorkoutExercisesPerformanceRow } from './workout-contract'
import {
  countComparableScoredSessions,
  countValidScoreTrendEntries,
  deriveExercisePerformance,
  derivePersonalRecords,
  type DerivedPersonalRecords,
  type PersonalRecordMetricFamily,
} from './exercise-performance-derivation'
import { dispatchUiAction } from './ui-action-events'
import { escapeHtml } from './escape-html'
import {
  normalizeStrengthProgressionData,
  renderStrengthProgression,
  renderStrengthProgressionSection,
  type StrengthStationMode,
} from './pb-exercise-variant-detail-screen-strength-progression'

export const pbExerciseVariantDetailScreenTag =
  'pb-exercise-variant-detail-screen'

export type ExerciseVariantDetailScreenState = {
  variantId: string
  row: WorkoutExercisesPerformanceRow | null
  fallbackExerciseName?: string | null
  fallbackVariantName?: string | null
}

type UiAction = 'navigate-back-from-variant-detail'
type TrendHeroToneClass = 'green' | 'yellow' | 'red' | 'gray'
type ScoreTrendRenderable = {
  scoreToneClass: TrendHeroToneClass
  yTicks: number[]
  points: Array<{ x: number; y: number; tone: TrendHeroToneClass }>
  path: string
}
type PersonalRecordsRenderable = {
  columns: string[]
  rows: Array<{ key: string; values: string[] }>
}

const trendHeroCopy: Record<
  TrendHeroToneClass,
  { title: string; subtitle: string }
> = {
  green: {
    title: 'Improving',
    subtitle: 'Recent comparable sessions are trending above your baseline.',
  },
  yellow: {
    title: 'Stable',
    subtitle: 'Recent comparable sessions are holding near your baseline.',
  },
  red: {
    title: 'Lighter Phase',
    subtitle: 'Recent comparable sessions are trending below your baseline.',
  },
  gray: {
    title: 'Not enough data',
    subtitle: 'We need at least 3 scored sessions in the last 30 days.',
  },
}

const resolveTrendHeroToneClass = (
  tone: WorkoutExercisesPerformanceRow['performance_tone'],
): TrendHeroToneClass => {
  if (tone === 'GREEN') {
    return 'green'
  }

  if (tone === 'YELLOW') {
    return 'yellow'
  }

  if (tone === 'RED') {
    return 'red'
  }

  return 'gray'
}

const SCORE_TREND_AXIS_MIN = 0.7
const SCORE_TREND_AXIS_MAX = 1.2
const SCORE_TREND_MIN_COMPARABLE_SESSIONS = 3
const SCORE_TREND_Y_TICKS = [SCORE_TREND_AXIS_MAX, 0.95, SCORE_TREND_AXIS_MIN]

const scoreTone = (score: number): TrendHeroToneClass => {
  if (score < 0.95) {
    return 'red'
  }
  return score <= 1.03 ? 'yellow' : 'green'
}

const renderScoreTrend = (
  row: WorkoutExercisesPerformanceRow | null,
  trendToneClass: TrendHeroToneClass,
): ScoreTrendRenderable | null => {
  if (row?.performance_status !== 'AVAILABLE') {
    return null
  }

  const comparableSessionCount = countComparableScoredSessions(row)
  const sourceEntries = row.score_trend_30d?.entries ?? []
  const entries = sourceEntries
    .map((entry) => {
      if (!entry || typeof entry !== 'object') {
        return null
      }
      if (typeof entry.occurred_at !== 'string') {
        return null
      }
      const timestampMs = Number(new Date(entry.occurred_at).getTime())
      if (!Number.isFinite(timestampMs)) {
        return null
      }
      if (typeof entry.score !== 'number' || !Number.isFinite(entry.score)) {
        return null
      }
      return {
        timestampMs,
        score: Math.min(
          SCORE_TREND_AXIS_MAX,
          Math.max(SCORE_TREND_AXIS_MIN, entry.score),
        ),
      }
    })
    .filter(
      (entry): entry is { timestampMs: number; score: number } =>
        entry !== null,
    )
    .sort((left, right) => left.timestampMs - right.timestampMs)
  if (
    comparableSessionCount < SCORE_TREND_MIN_COMPARABLE_SESSIONS ||
    entries.length < SCORE_TREND_MIN_COMPARABLE_SESSIONS
  ) {
    return null
  }

  const width = 640
  const height = 220
  const padTop = 14
  const padRight = 12
  const padBottom = 18
  const padLeft = 34
  const innerWidth = width - padLeft - padRight
  const innerHeight = height - padTop - padBottom
  const points = entries.map((entry, index) => {
    const y =
      padTop +
      innerHeight -
      ((entry.score - SCORE_TREND_AXIS_MIN) /
        (SCORE_TREND_AXIS_MAX - SCORE_TREND_AXIS_MIN)) *
        innerHeight
    return {
      tone: scoreTone(entry.score),
      x:
        entries.length === 1
          ? padLeft + innerWidth / 2
          : padLeft + (innerWidth * index) / (entries.length - 1),
      y,
    }
  })
  const path = points
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
    )
    .join(' ')

  return {
    scoreToneClass: trendToneClass,
    yTicks: SCORE_TREND_Y_TICKS,
    points,
    path,
  }
}

const renderScoreTrendSection = (
  trend: ScoreTrendRenderable | null,
): string => {
  if (!trend) {
    return `
      <section class="progress-card progress-card--trend exercise-variant-score-trend-card exercise-variant-score-trend-card--gray" aria-label="Score trend for last 30 days">
        <p class="exercise-variant-score-trend-subtitle">Last 30 days</p>
        <p class="progress-empty-copy exercise-variant-score-trend-empty">Not enough sessions for a trend.</p>
      </section>
    `
  }

  const width = 640
  const height = 220
  const padTop = 14
  const padRight = 12
  const padBottom = 18
  const padLeft = 34
  const innerHeight = height - padTop - padBottom

  return `
    <section class="progress-card progress-card--trend exercise-variant-score-trend-card exercise-variant-score-trend-card--${trend.scoreToneClass}" aria-label="Score trend for last 30 days">
      <p class="exercise-variant-score-trend-subtitle">Last 30 days</p>
      <svg class="progress-trend-svg progress-trend-svg--${trend.scoreToneClass} exercise-variant-score-trend-svg" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">
        ${trend.yTicks
          .map((value) => {
            const y =
              padTop +
              innerHeight -
              ((value - SCORE_TREND_AXIS_MIN) /
                (SCORE_TREND_AXIS_MAX - SCORE_TREND_AXIS_MIN)) *
                innerHeight
            return `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" class="progress-trend-grid"></line>`
          })
          .join('')}
        <path d="${trend.path}" class="progress-trend-line"></path>
        ${trend.points
          .map(
            (point) =>
              `<circle cx="${point.x}" cy="${point.y}" r="5.5" class="progress-trend-dot progress-trend-dot--${point.tone}"></circle>`,
          )
          .join('')}
      </svg>
    </section>
  `
}

const resolvePersonalRecordColumns = (
  metricFamily: PersonalRecordMetricFamily | null,
): string[] => {
  if (metricFamily === 'LOAD_X_REPS') {
    return ['Load', 'Reps']
  }

  if (metricFamily === 'LOAD_X_SECONDS') {
    return ['Load', 'Duration']
  }

  if (metricFamily === 'REPS_ONLY') {
    return ['Reps']
  }

  if (metricFamily === 'SECONDS_ONLY') {
    return ['Duration']
  }

  return ['Value']
}

const toPersonalRecordsRenderable = (
  records: DerivedPersonalRecords,
): PersonalRecordsRenderable => {
  const columns = resolvePersonalRecordColumns(records.metricFamily)
  const rows = records.rows.map((row) => {
    if (records.metricFamily === 'LOAD_X_REPS') {
      return {
        key: row.groupKey,
        values: [row.loadLabel ?? '--', row.repsLabel ?? '--'],
      }
    }

    if (records.metricFamily === 'LOAD_X_SECONDS') {
      return {
        key: row.groupKey,
        values: [row.loadLabel ?? '--', row.secondsLabel ?? '--'],
      }
    }

    if (records.metricFamily === 'REPS_ONLY') {
      return {
        key: row.groupKey,
        values: [row.repsLabel ?? '--'],
      }
    }

    return {
      key: row.groupKey,
      values: [row.secondsLabel ?? '--'],
    }
  })

  return {
    columns,
    rows,
  }
}

const renderPersonalRecordsSection = (
  records: DerivedPersonalRecords,
): string => {
  const view = toPersonalRecordsRenderable(records)
  if (view.rows.length === 0) {
    return `
      <section class="progress-card progress-card--trend exercise-variant-records-card exercise-variant-records-card--empty" aria-label="Personal records for last 12 months">
        <h3 class="exercise-variant-records-title">Personal Records</h3>
        <p class="exercise-variant-records-subtitle">Last 12 months</p>
        <p class="progress-empty-copy exercise-variant-records-empty">No personal records yet.</p>
      </section>
    `
  }

  return `
    <section class="progress-card progress-card--trend exercise-variant-records-card" aria-label="Personal records for last 12 months">
      <h3 class="exercise-variant-records-title">Personal Records</h3>
      <p class="exercise-variant-records-subtitle">Last 12 months</p>
      <div class="exercise-variant-records-table" role="table" aria-label="Personal records table" style="--exercise-variant-record-columns:${view.columns.length};">
        <div class="exercise-variant-records-row exercise-variant-records-row--head" role="row">
          ${view.columns
            .map(
              (column) =>
                `<span class="exercise-variant-records-cell exercise-variant-records-cell--head" role="columnheader">${escapeHtml(column)}</span>`,
            )
            .join('')}
        </div>
        <div class="exercise-variant-records-body" role="rowgroup">
          ${view.rows
            .map(
              (row) => `
                <div class="exercise-variant-records-row" role="row" data-record-key="${escapeHtml(row.key)}">
                  ${row.values
                    .map(
                      (value) =>
                        `<span class="exercise-variant-records-cell" role="cell">${escapeHtml(value)}</span>`,
                    )
                    .join('')}
                </div>
              `,
            )
            .join('')}
        </div>
      </div>
    </section>
  `
}

const resolveExerciseAndVariantTitle = (
  exerciseName: string | null | undefined,
  variantName: string,
): { exerciseTitle: string; variantSubtitle: string } => {
  const normalizedExerciseName = (exerciseName ?? '').trim()
  if (normalizedExerciseName.length > 0) {
    return {
      exerciseTitle: normalizedExerciseName,
      variantSubtitle:
        variantName.trim().length > 0
          ? variantName.trim()
          : normalizedExerciseName,
    }
  }

  const normalized = variantName.trim()
  if (normalized.length === 0) {
    return {
      exerciseTitle: 'Exercise Variant',
      variantSubtitle: 'Variant context unavailable',
    }
  }

  const parsed =
    normalized.match(/^(?<exercise>.+?)\s+(?:-|–|—)\s+(?<variant>.+)$/u) ??
    normalized.match(/^(?<exercise>.+?)\s+\((?<variant>.+)\)$/u)
  const { exercise, variant } = parsed?.groups ?? {}
  if (exercise !== undefined && variant !== undefined) {
    return {
      exerciseTitle: exercise.trim(),
      variantSubtitle: variant.trim(),
    }
  }

  return {
    exerciseTitle: normalized,
    variantSubtitle: normalized,
  }
}

const renderTrendHeroIcon = (toneClass: TrendHeroToneClass): string => {
  if (toneClass === 'gray') {
    return `
      <svg viewBox="0 0 88 88" width="72" height="72" aria-hidden="true" focusable="false">
        <circle cx="44" cy="44" r="34" fill="none" stroke="currentColor" stroke-width="2.5"></circle>
        <path d="M22 49 C30 40, 38 40, 46 49 S62 58, 69 49" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"></path>
      </svg>
    `
  }

  if (toneClass === 'red') {
    return `
      <svg viewBox="0 0 88 88" width="72" height="72" aria-hidden="true" focusable="false">
        <circle cx="44" cy="44" r="34" fill="none" stroke="currentColor" stroke-width="2.5"></circle>
        <path d="M26 32 C40 32, 50 40, 60 52" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"></path>
        <path d="M48 53 L61 53 L61 40" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"></path>
      </svg>
    `
  }

  if (toneClass === 'yellow') {
    return `
      <svg viewBox="0 0 88 88" width="72" height="72" aria-hidden="true" focusable="false">
        <circle cx="44" cy="44" r="34" fill="none" stroke="currentColor" stroke-width="2.5"></circle>
        <path d="M26 44 L60 44" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"></path>
        <path d="M49 34 L61 44 L49 54" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"></path>
      </svg>
    `
  }

  return `
    <svg viewBox="0 0 88 88" width="72" height="72" aria-hidden="true" focusable="false">
      <circle cx="44" cy="44" r="34" fill="none" stroke="currentColor" stroke-width="2.5"></circle>
      <path d="M26 58 C40 58, 50 48, 60 37" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"></path>
      <path d="M48 34 L61 34 L61 48" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"></path>
    </svg>
  `
}

class PbExerciseVariantDetailScreenElement extends HTMLElement {
  #state: ExerciseVariantDetailScreenState = {
    variantId: '',
    row: null,
    fallbackExerciseName: null,
    fallbackVariantName: null,
  }
  #selectedStrengthStationMode: StrengthStationMode = 'primary'

  connectedCallback(): void {
    this.#render()
    this.addEventListener('click', this.#onClick)
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.#onClick)
  }

  get state(): ExerciseVariantDetailScreenState {
    return this.#state
  }

  set state(value: ExerciseVariantDetailScreenState) {
    const variantChanged = this.#state.variantId !== value.variantId
    this.#state = value
    if (variantChanged) {
      this.#selectedStrengthStationMode = 'primary'
    }
    this.#render()
  }

  readonly #onClick = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }

    const stationModeElement = target.closest<HTMLElement>(
      '[data-strength-control="station-mode"]',
    )
    if (stationModeElement && this.contains(stationModeElement)) {
      const stationMode = stationModeElement.dataset.strengthStationMode
      if (stationMode === 'primary' || stationMode === 'all') {
        this.#selectedStrengthStationMode = stationMode
        this.#render()
      }
      return
    }

    const actionElement = target.closest<HTMLElement>('[data-ui-action]')
    if (!(actionElement && this.contains(actionElement))) {
      return
    }

    const action = actionElement.dataset.uiAction as UiAction | undefined
    if (!action) {
      return
    }

    dispatchUiAction(this, action)
  }

  #render(): void {
    const row = this.#state.row
    const derived = deriveExercisePerformance(row)
    const header = resolveExerciseAndVariantTitle(
      row?.exercise_name ?? this.#state.fallbackExerciseName,
      row?.variant_name ?? this.#state.fallbackVariantName ?? '',
    )
    const hasFallbackContext = Boolean(
      (this.#state.fallbackExerciseName?.trim()?.length ?? 0) > 0 ||
        (this.#state.fallbackVariantName?.trim()?.length ?? 0) > 0,
    )
    const comparableScoredSessionsCount = derived.comparableScoredSessions.count
    const validTrendEntriesCount = countValidScoreTrendEntries(row)
    const hasSufficientComparableData =
      comparableScoredSessionsCount >= SCORE_TREND_MIN_COMPARABLE_SESSIONS &&
      validTrendEntriesCount >= SCORE_TREND_MIN_COMPARABLE_SESSIONS
    const toneClass =
      row && derived.trendStatus === 'AVAILABLE' && hasSufficientComparableData
        ? resolveTrendHeroToneClass(derived.trendTone)
        : 'gray'
    const heroCopy = trendHeroCopy[toneClass]
    const scoreTrend = renderScoreTrend(row, toneClass)
    const strengthData = normalizeStrengthProgressionData(row)
    const personalRecords = derivePersonalRecords(row)
    const strengthProgression = renderStrengthProgression(
      strengthData,
      this.#selectedStrengthStationMode,
    )
    if (
      this.#selectedStrengthStationMode !==
      strengthProgression.selectedStationMode
    ) {
      this.#selectedStrengthStationMode =
        strengthProgression.selectedStationMode
    }

    this.innerHTML = `
      <div class="app-screen-shell start-screen-shell">
        <button
          type="button"
          class="side-menu-toggle detail-back-button"
          data-ui-action="navigate-back-from-variant-detail"
          aria-label="Back"
        >
          <span aria-hidden="true">←</span>
        </button>
        <section class="screen-panel start-screen workout-detail-screen exercise-variant-detail-screen" aria-label="Exercise variant detail screen">
          <header class="exercise-variant-detail-header">
            <h2 class="exercise-variant-detail-header-title">${escapeHtml(header.exerciseTitle)}</h2>
            <p class="exercise-variant-detail-header-subtitle">${escapeHtml(header.variantSubtitle)}</p>
          </header>
          <section class="progress-hero exercise-variant-trend-hero exercise-variant-trend-hero--${toneClass}" aria-label="Trend hero">
            <div class="progress-hero-icon" aria-hidden="true">${renderTrendHeroIcon(toneClass)}</div>
            <div class="progress-hero-copy">
              <h3 class="progress-hero-title">${escapeHtml(heroCopy.title)}</h3>
              <p class="progress-hero-subtitle">${escapeHtml(heroCopy.subtitle)}</p>
            </div>
          </section>
          ${
            row || hasFallbackContext
              ? ''
              : '<p class="start-copy" role="status" aria-live="polite">Variant context unavailable.</p>'
          }
          ${renderScoreTrendSection(scoreTrend)}
          ${renderStrengthProgressionSection(strengthProgression)}
          ${renderPersonalRecordsSection(personalRecords)}
        </section>
      </div>
    `
  }
}

export const registerPbExerciseVariantDetailScreen = (): void => {
  if (!customElements.get(pbExerciseVariantDetailScreenTag)) {
    customElements.define(
      pbExerciseVariantDetailScreenTag,
      PbExerciseVariantDetailScreenElement,
    )
  }
}
