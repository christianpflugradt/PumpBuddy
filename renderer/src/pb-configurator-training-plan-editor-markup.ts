import { escapeHtml } from './escape-html'
import {
  type GuidanceDraft,
  guidanceSummary,
} from './pb-configurator-training-plan-guidance'
import type {
  ConfiguratorExerciseVariant,
  ExerciseSummary,
} from './workout-contract'

export type ExerciseOption = ExerciseSummary & {
  variants: ConfiguratorExerciseVariant[]
}

export type DraftExercise = {
  exerciseId: string
  variantIds: string[]
  position: number
  original: boolean
}

type PlanExerciseCard = {
  draft: DraftExercise
  exercise: ExerciseOption
  guidance: GuidanceDraft
  variantPickerOpen: boolean
}

type ReorderRow = {
  draft: DraftExercise
  exercise: ExerciseOption
  moving: boolean
  insertion: boolean
  insertionAfter: boolean
}

const penIconSvg =
  '<svg class="configurator-training-plan-edit-icon" data-icon="pen" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5Z" /></svg>'

const renderPlanVariant = (
  { draft, exercise, guidance }: PlanExerciseCard,
  variantId: string,
): string => {
  const name =
    exercise.variants.find((candidate) => candidate.id === variantId)?.name ??
    variantId
  const override = guidance.overrides[variantId]
  const exerciseId = escapeHtml(draft.exerciseId)
  const id = escapeHtml(variantId)
  const summary = override
    ? `<small>${escapeHtml(guidanceSummary(override))}</small>`
    : ''
  return `<li class="configurator-training-plan-variant"><span><strong>${escapeHtml(name)}</strong>${summary}</span><div class="configurator-training-plan-variant-actions"><button type="button" class="configurator-training-plan-edit" data-ui-action="open-variant-guidance" data-exercise-id="${exerciseId}" data-variant-id="${id}" aria-haspopup="dialog" aria-label="Edit guidance for ${escapeHtml(name)}">${penIconSvg}</button><button type="button" class="configurator-training-plan-remove" data-ui-action="remove-plan-variant" data-exercise-id="${exerciseId}" data-variant-id="${id}" aria-label="Remove ${escapeHtml(name)}"${draft.variantIds.length === 1 ? ' disabled' : ''}><span aria-hidden="true">×</span></button></div></li>`
}

export const renderPlanExerciseCard = (card: PlanExerciseCard): string => {
  const { draft, exercise, guidance, variantPickerOpen } = card
  const exerciseId = escapeHtml(draft.exerciseId)
  const chosen = draft.variantIds
    .map((variantId) => renderPlanVariant(card, variantId))
    .join('')
  const hasAvailableVariant = exercise.variants.some(
    (variant) => !draft.variantIds.includes(variant.id),
  )
  const addVariant = hasAvailableVariant
    ? `<button type="button" class="configurator-action-nested-add" data-ui-action="open-plan-variant-picker" data-exercise-id="${exerciseId}" aria-haspopup="dialog" aria-expanded="${variantPickerOpen}">+ Add Variant</button>`
    : ''
  return `<section class="configurator-training-plan-exercise-card" data-exercise-id="${exerciseId}"><div class="configurator-training-plan-exercise-heading"><h3>${draft.position}. ${escapeHtml(exercise.name)} <span class="configurator-training-plan-variant-count">${draft.variantIds.length}/${exercise.variants.length} variants</span></h3><div class="configurator-training-plan-exercise-actions"><button type="button" class="configurator-training-plan-edit" data-ui-action="open-exercise-guidance" data-exercise-id="${exerciseId}" aria-haspopup="dialog" aria-label="Edit guidance for ${escapeHtml(exercise.name)}">${penIconSvg}</button><button type="button" class="configurator-training-plan-remove" data-ui-action="remove-plan-exercise" data-exercise-id="${exerciseId}" aria-label="Remove ${escapeHtml(exercise.name)}"><span aria-hidden="true">×</span></button></div></div><div class="configurator-training-plan-guidance"><small>${escapeHtml(guidanceSummary(guidance.defaults))}</small></div><ul class="configurator-training-plan-variant-list">${chosen}</ul>${addVariant}</section>`
}

export const renderReorderRow = ({
  draft,
  exercise,
  moving,
  insertion,
  insertionAfter,
}: ReorderRow): string => {
  const exerciseId = escapeHtml(draft.exerciseId)
  const modifiers = [
    moving ? ' configurator-training-plan-reorder-row--moving' : '',
    insertion ? ' configurator-training-plan-reorder-row--insertion' : '',
    insertionAfter
      ? ' configurator-training-plan-reorder-row--insertion-after'
      : '',
  ].join('')
  return `<li class="configurator-training-plan-reorder-row${modifiers}" data-exercise-id="${exerciseId}"><button type="button" class="configurator-training-plan-reorder-handle" data-reorder-handle data-exercise-id="${exerciseId}" aria-label="Move ${escapeHtml(exercise.name)}" aria-pressed="${moving}">⠿</button><span class="configurator-training-plan-reorder-position">${draft.position}</span><span class="configurator-training-plan-reorder-name">${escapeHtml(exercise.name)}</span></li>`
}

export const renderPlanExercisePicker = (
  query: string,
  available: ExerciseOption[],
): string => {
  const options =
    available.length === 0
      ? '<p class="start-copy">No Exercises available to add.</p>'
      : available
          .map(
            (exercise) =>
              `<button type="button" class="configurator-load-profile-picker-option" data-ui-action="add-plan-exercise" data-exercise-id="${escapeHtml(exercise.id)}" role="option"><span>${escapeHtml(exercise.name)}</span></button>`,
          )
          .join('')
  return `<div class="secs-picker-layer" role="presentation"><button type="button" class="secs-picker-backdrop" data-ui-action="dismiss-plan-exercise-picker" aria-label="Close Exercise picker"></button><section class="secs-picker-sheet configurator-load-profile-picker" role="dialog" aria-modal="true" aria-labelledby="configurator-plan-exercise-picker-title"><header class="configurator-load-profile-picker-header"><h2 id="configurator-plan-exercise-picker-title" class="secs-picker-title">Add Exercise</h2><input class="configurator-control" type="search" data-field="exercise-search" value="${escapeHtml(query)}" placeholder="Search Exercises" aria-label="Search Exercises" autocomplete="off" /></header><div class="configurator-load-profile-picker-options" role="listbox" aria-label="Available Exercises">${options}</div></section></div>`
}

export const renderPlanVariantPicker = (
  query: string,
  exercise: ExerciseOption,
  choices: ConfiguratorExerciseVariant[],
): string => {
  const options =
    choices.length === 0
      ? '<p class="start-copy">No Variants available to add.</p>'
      : choices
          .map(
            (variant) =>
              `<button type="button" class="configurator-load-profile-picker-option" data-ui-action="add-plan-variant" data-exercise-id="${escapeHtml(exercise.id)}" data-variant-id="${escapeHtml(variant.id)}" role="option"><span>${escapeHtml(variant.name)}</span></button>`,
          )
          .join('')
  return `<div class="secs-picker-layer" role="presentation"><button type="button" class="secs-picker-backdrop" data-ui-action="dismiss-plan-variant-picker" aria-label="Close Variant picker"></button><section class="secs-picker-sheet configurator-load-profile-picker" role="dialog" aria-modal="true" aria-labelledby="configurator-plan-variant-picker-title"><header class="configurator-load-profile-picker-header"><h2 id="configurator-plan-variant-picker-title" class="secs-picker-title">Add Variant</h2><input class="configurator-control" type="search" data-field="variant-picker-search" value="${escapeHtml(query)}" placeholder="Search Variants" aria-label="Search Variants" autocomplete="off" /></header><div class="configurator-load-profile-picker-options" role="listbox" aria-label="Available Variants">${options}</div></section></div>`
}
