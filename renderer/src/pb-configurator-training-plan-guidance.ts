import { escapeHtml } from './escape-html'
import type {
  TrainingPlanDetailResponse,
  TrainingPlanGuidanceValues,
} from './workout-contract'

export type GuidanceDraft = {
  defaults: TrainingPlanGuidanceValues
  overrides: Record<string, TrainingPlanGuidanceValues>
  setDropPercent: number | null
}

export type GuidanceOverlay = {
  exerciseId: string
  variantId: string | null
  targetSets: string
  repMin: string
  repMax: string
  setDropPercent: string
  error: string | null
}

type DetailExercise = TrainingPlanDetailResponse['exercises'][number]

export const emptyGuidance = (): TrainingPlanGuidanceValues => ({
  target_sets: null,
  rep_min: null,
  rep_max: null,
})

const sameGuidance = (
  left: TrainingPlanGuidanceValues,
  right: TrainingPlanGuidanceValues,
): boolean =>
  left.target_sets === right.target_sets &&
  left.rep_min === right.rep_min &&
  left.rep_max === right.rep_max

export const variantOverridesOf = (
  exercise: DetailExercise,
): Record<string, TrainingPlanGuidanceValues> =>
  Object.fromEntries(
    exercise.variants.flatMap((variant) =>
      variant.guidance_override
        ? [[variant.variant_id, { ...variant.guidance_override }] as const]
        : [],
    ),
  )

export const guidanceDraftDiffers = (
  draft: GuidanceDraft,
  exercise: DetailExercise,
): boolean => {
  if (
    !sameGuidance(draft.defaults, exercise.default_guidance) ||
    draft.setDropPercent !== (exercise.set_drop_percent ?? null)
  ) {
    return true
  }
  const expected = variantOverridesOf(exercise)
  const ids = new Set([
    ...Object.keys(expected),
    ...Object.keys(draft.overrides),
  ])
  return [...ids].some((id) => {
    const expectedOverride = expected[id]
    const draftOverride = draft.overrides[id]
    return !(
      expectedOverride &&
      draftOverride &&
      sameGuidance(draftOverride, expectedOverride)
    )
  })
}

const repetitionSummary = (guidance: TrainingPlanGuidanceValues): string => {
  if (guidance.rep_min === null || guidance.rep_max === null) {
    return 'reps not set'
  }
  if (guidance.rep_min === guidance.rep_max) {
    return `${guidance.rep_min} reps`
  }
  return `${guidance.rep_min}–${guidance.rep_max} reps`
}

export const guidanceSummary = (
  guidance: TrainingPlanGuidanceValues,
): string => {
  const sets =
    guidance.target_sets === null
      ? 'Sets not set'
      : `${guidance.target_sets} sets`
  return `${sets} · ${repetitionSummary(guidance)}`
}

export const guidanceOverlayFor = (
  exerciseId: string,
  variantId: string | null,
  values: TrainingPlanGuidanceValues,
  setDropPercent: number | null,
): GuidanceOverlay => ({
  exerciseId,
  variantId,
  targetSets: values.target_sets?.toString() ?? '',
  repMin: values.rep_min?.toString() ?? '',
  repMax: values.rep_max?.toString() ?? '',
  setDropPercent: setDropPercent?.toString() ?? '',
  error: null,
})

const parseGuidanceValue = (value: string): number | null | 'invalid' => {
  if (!value.trim()) {
    return null
  }
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 'invalid'
}

const maxSetDropPercent = 30

const parseSetDropPercent = (value: string): number | null | 'invalid' => {
  if (!value.trim()) {
    return null
  }
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= maxSetDropPercent
    ? parsed
    : 'invalid'
}

export const parseGuidanceOverlay = (
  overlay: GuidanceOverlay,
):
  | { values: TrainingPlanGuidanceValues; setDropPercent: number | null }
  | { error: string } => {
  const targetSets = parseGuidanceValue(overlay.targetSets)
  const repMin = parseGuidanceValue(overlay.repMin)
  const repMax = parseGuidanceValue(overlay.repMax)
  if (
    targetSets === 'invalid' ||
    repMin === 'invalid' ||
    repMax === 'invalid'
  ) {
    return { error: 'Guidance values must be positive whole numbers.' }
  }
  if ((repMin === null) !== (repMax === null)) {
    return { error: 'Enter both repetition bounds, or leave both blank.' }
  }
  if (repMin !== null && repMax !== null && repMin > repMax) {
    return {
      error: 'Minimum repetitions cannot exceed maximum repetitions.',
    }
  }
  const setDropPercent =
    overlay.variantId === null
      ? parseSetDropPercent(overlay.setDropPercent)
      : null
  if (setDropPercent === 'invalid') {
    return {
      error: `Set drop must be a whole number from 0 to ${maxSetDropPercent}.`,
    }
  }
  return {
    values: { target_sets: targetSets, rep_min: repMin, rep_max: repMax },
    setDropPercent,
  }
}

type GuidanceOverlayView = {
  overlay: GuidanceOverlay
  subject: string
  inheritedSummary: string
  hasVariantOverride: boolean
  defaultSetDropPercent: number | null
}

export type GuidanceField =
  | 'targetSets'
  | 'repMin'
  | 'repMax'
  | 'setDropPercent'

const renderGuidanceInput = (
  overlay: GuidanceOverlay,
  field: GuidanceField,
  id: string,
  label: string,
  range = ' min="1"',
): string => {
  const errorAttributes = overlay.error
    ? ' aria-describedby="configurator-training-plan-guidance-error"'
    : ''
  return `<label class="configurator-field" for="${id}"><span class="configurator-field-label">${label}</span><input id="${id}" class="configurator-control" type="number"${range} inputmode="numeric" data-field="guidance-${field}" value="${escapeHtml(overlay[field])}" aria-required="false" aria-invalid="${overlay.error ? 'true' : 'false'}"${errorAttributes} /></label>`
}

const renderSetDropInput = (
  overlay: GuidanceOverlay,
  defaultSetDropPercent: number | null,
): string =>
  renderGuidanceInput(
    overlay,
    'setDropPercent',
    'configurator-training-plan-guidance-set-drop',
    'Set drop (%)',
    ` min="0" max="${maxSetDropPercent}"${defaultSetDropPercent === null ? '' : ` placeholder="${defaultSetDropPercent}"`}`,
  )

export const renderGuidanceOverlay = ({
  overlay,
  subject,
  inheritedSummary,
  hasVariantOverride,
  defaultSetDropPercent,
}: GuidanceOverlayView): string => {
  const isException = overlay.variantId !== null
  const inherited = isException
    ? `<p class="start-copy">Inherited: ${escapeHtml(inheritedSummary)}</p>`
    : ''
  const fields = [
    renderGuidanceInput(
      overlay,
      'targetSets',
      'configurator-training-plan-guidance-target-sets',
      'Target sets',
    ),
    renderGuidanceInput(
      overlay,
      'repMin',
      'configurator-training-plan-guidance-min-reps',
      'Min reps',
    ),
    renderGuidanceInput(
      overlay,
      'repMax',
      'configurator-training-plan-guidance-max-reps',
      'Max reps',
    ),
    isException ? '' : renderSetDropInput(overlay, defaultSetDropPercent),
  ].join('')
  const error = overlay.error
    ? `<p id="configurator-training-plan-guidance-error" class="start-error" role="alert">${escapeHtml(overlay.error)}</p>`
    : ''
  const inheritButton = hasVariantOverride
    ? '<button type="button" class="configurator-action-secondary configurator-guidance-inherit" data-ui-action="clear-variant-guidance">Use inherited guidance</button>'
    : ''
  return `<div class="secs-picker-layer" role="presentation"><button type="button" class="secs-picker-backdrop" data-ui-action="dismiss-guidance-overlay" aria-label="Close guidance editor"></button><section class="secs-picker-sheet configurator-load-profile-picker configurator-guidance-overlay" role="dialog" aria-modal="true" aria-labelledby="configurator-guidance-title"><header class="configurator-load-profile-picker-header"><h2 id="configurator-guidance-title" class="secs-picker-title">${escapeHtml(subject)} · Guidance</h2>${inherited}</header><div class="configurator-guidance-fields">${fields}</div>${error}<div class="configurator-guidance-actions">${inheritButton}<div class="configurator-guidance-primary-actions"><button type="button" class="configurator-action-dismiss" data-ui-action="dismiss-guidance-overlay">Cancel</button><button type="button" class="configurator-action-primary" data-ui-action="save-guidance-overlay">Save guidance</button></div></div></section></div>`
}
