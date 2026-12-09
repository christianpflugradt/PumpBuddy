'use strict'
const { test, expect } = require('@playwright/test')
const fs = require('node:fs/promises')
const path = require('node:path')

const slowMoFromEnv = Number.parseInt(process.env.PW_SLOWMO ?? '', 10)
const isSlowMoRun = Number.isFinite(slowMoFromEnv) && slowMoFromEnv > 0

const uiSmokeCoverageEnabled = process.env.UI_SMOKE_COVERAGE === '1'
const uiSmokeCoverageDir = path.resolve(__dirname, '..', 'coverage', 'ui-smoke')
const UI_INTERACTION_TIMEOUT_MS = 10_000

const sanitizeName = (name) => name.replace(/[^a-z0-9_-]/giu, '-').toLowerCase()

test.afterEach(async ({ page }, testInfo) => {
  if (!uiSmokeCoverageEnabled) {
    return
  }

  const browserCoverage = await page
    .evaluate(() => globalThis.__coverage__ ?? null)
    .catch(() => null)

  if (!browserCoverage || typeof browserCoverage !== 'object') {
    return
  }

  await fs.mkdir(uiSmokeCoverageDir, { recursive: true })
  const fileName = [
    sanitizeName(testInfo.project.name),
    `worker-${testInfo.workerIndex}`,
    `retry-${testInfo.retry}`,
    `${Date.now()}.json`,
  ].join('-')
  await fs.writeFile(
    path.join(uiSmokeCoverageDir, fileName),
    JSON.stringify(browserCoverage),
    'utf8',
  )
})

// Scenario model aligned to renderer/ui-smoke/happy-path-workout.scenario.yaml
const TRAINING_PLANS = [
  { id: 'plan-1', name: 'Leg Day', exercise_count: 3, last_completed_at: null },
  {
    id: 'plan-2',
    name: 'Push Day',
    exercise_count: 2,
    last_completed_at: null,
  },
  {
    id: 'plan-3',
    name: 'Pull Day',
    exercise_count: 2,
    last_completed_at: null,
  },
]

const GYMS = [
  { id: 'gym-1', name: 'Countryside Core Club' },
  { id: 'gym-2', name: 'Downtown Dumbbell Den' },
]

const DEADLIFT_OPTIONS = [
  {
    id: 'opt-deadlift-a',
    training_plan_exercise_id: 'ex-deadlift',
    exercise_name: 'Deadlift',
    exercise_position: 1,
    variant_id: 'variant-deadlift-conventional',
    variant_name: 'Conventional Barbell Deadlift',
    repetition_kind: 'REPS',
    station_id: 'station-rack',
    station_name: 'Barbell Rack',
    station_profile_loads_kg: [20, 40, 60, 80, 100],
    suggested_start_load_kg: 60,
    set_tracking_mode: 'BILATERAL',
    load_input_mode: 'TOTAL',
  },
  {
    id: 'opt-deadlift-b',
    training_plan_exercise_id: 'ex-deadlift',
    exercise_name: 'Deadlift',
    exercise_position: 1,
    variant_id: 'variant-deadlift-paused',
    variant_name: 'Paused Barbell Deadlift',
    repetition_kind: 'REPS',
    station_id: 'station-platform',
    station_name: 'Platform A',
    station_profile_loads_kg: [20, 40, 60, 80, 100],
    suggested_start_load_kg: 60,
    set_tracking_mode: 'BILATERAL',
    load_input_mode: 'TOTAL',
  },
  {
    id: 'opt-deadlift-c',
    training_plan_exercise_id: 'ex-deadlift',
    exercise_name: 'Deadlift',
    exercise_position: 1,
    variant_id: 'variant-deadlift-rdl',
    variant_name: 'Romanian Deadlift',
    repetition_kind: 'REPS',
    station_id: 'station-rig',
    station_name: 'Rig B',
    station_profile_loads_kg: [20, 40, 60, 80, 100],
    suggested_start_load_kg: 60,
    set_tracking_mode: 'BILATERAL',
    load_input_mode: 'TOTAL',
  },
]

const DEADLIFT_MIDDLE_OPTION = DEADLIFT_OPTIONS[1]
const DEADLIFT_MIDDLE_OPTION_KEY = `${DEADLIFT_MIDDLE_OPTION.id}::${DEADLIFT_MIDDLE_OPTION.station_id}`

const PLAN_OPTIONS = {
  training_plan_id: 'plan-1',
  gym_id: 'gym-2',
  exercise_variants: [
    ...DEADLIFT_OPTIONS,
    {
      id: 'opt-split-squat',
      training_plan_exercise_id: 'ex-split-squat',
      exercise_name: 'Bulgarian Split Squat',
      exercise_position: 2,
      variant_id: 'variant-split-squat',
      variant_name: 'Dumbbell Bulgarian Split Squat',
      repetition_kind: 'REPS',
      station_id: 'station-dumbbell',
      station_name: 'Dumbbell Rack',
      station_profile_loads_kg: [10, 12.5, 15, 20, 24, 30],
      suggested_start_load_kg: 20,
      set_tracking_mode: 'UNILATERAL',
      load_input_mode: 'PER_SIDE',
    },
    {
      id: 'opt-plank',
      training_plan_exercise_id: 'ex-plank',
      exercise_name: 'Plank',
      exercise_position: 3,
      variant_id: 'variant-plank',
      variant_name: 'Plank',
      repetition_kind: 'SECS',
      station_id: null,
      station_name: '',
      station_profile_loads_kg: [],
      suggested_start_load_kg: null,
      set_tracking_mode: 'BILATERAL',
      load_input_mode: 'TOTAL',
    },
  ],
}

const OPTION_BY_ID = new Map(
  PLAN_OPTIONS.exercise_variants.map((option) => [option.id, option]),
)

const STARTED_AT = '2026-04-04T10:00:00.000Z'
const COMPLETED_AT = '2026-04-04T10:12:00.000Z'

const normalizeCompletedSets = (payloadExercise) => {
  const completedSets = payloadExercise?.completed_sets ?? []
  return completedSets.map((set) => ({
    set_index: set.set_index,
    set_side: set.set_side,
    load_value: set.load_value ?? null,
    load_value_per_side: set.load_value_per_side ?? null,
    repetition_kind: set.repetition_kind ?? null,
    repetition_value:
      typeof set.repetition_value === 'number'
        ? set.repetition_value
        : typeof set.reps === 'number'
          ? set.reps
          : null,
    reps:
      typeof set.reps === 'number'
        ? set.reps
        : typeof set.repetition_value === 'number'
          ? set.repetition_value
          : null,
  }))
}

const nextSuggestedSet = (payloadExercise, option) => {
  const completedSets = payloadExercise?.completed_sets ?? []
  const trackingMode =
    payloadExercise?.set_tracking_mode ??
    option.set_tracking_mode ??
    'BILATERAL'

  if (trackingMode === 'UNILATERAL') {
    const completedCount = completedSets.length
    const setIndex = Math.floor(completedCount / 2) + 1
    const setSide = completedCount % 2 === 0 ? 'LEFT' : 'RIGHT'
    return {
      set_index: setIndex,
      set_side: setSide,
      suggested_load_input_kg: option.suggested_start_load_kg,
      suggested_load_total_kg: option.suggested_start_load_kg,
      repetition_kind: option.repetition_kind,
      repetition_value: option.repetition_kind === 'SECS' ? 0 : 8,
      reps: option.repetition_kind === 'SECS' ? 0 : 8,
    }
  }

  return {
    set_index: completedSets.length + 1,
    set_side: 'BILATERAL',
    suggested_load_input_kg: option.suggested_start_load_kg,
    suggested_load_total_kg: option.suggested_start_load_kg,
    repetition_kind: option.repetition_kind,
    repetition_value: option.repetition_kind === 'SECS' ? 0 : 8,
    reps: option.repetition_kind === 'SECS' ? 0 : 8,
  }
}

const nextSetFromSuggestedSet = (suggestedSet) => ({
  set_index: suggestedSet.set_index,
  set_side: suggestedSet.set_side,
})

const buildStartWorkoutPayload = (payload) => {
  const optionByPosition = new Map()
  for (const option of PLAN_OPTIONS.exercise_variants) {
    if (!optionByPosition.has(option.exercise_position)) {
      optionByPosition.set(option.exercise_position, option)
    }
  }

  const exercises = [...optionByPosition.values()]
    .sort((left, right) => left.exercise_position - right.exercise_position)
    .map((option) => ({
      training_plan_exercise_id: option.training_plan_exercise_id,
      position: option.exercise_position,
      selected_training_plan_exercise_variant_id: option.id,
      selected_variant_id: option.variant_id,
      selected_station_id: option.station_id,
      load_input_mode: option.load_input_mode,
      set_tracking_mode: option.set_tracking_mode,
      skipped_at: null,
      completed_at: null,
      completed_sets: [],
    }))

  return {
    training_plan_id: payload.training_plan_id,
    gym_id: payload.gym_id ?? null,
    started_at: payload.started_at ?? STARTED_AT,
    total_exercise_count: exercises.length,
    exercises,
  }
}

const buildWorkoutResponse = ({
  payload,
  workoutId = 'active-1',
  currentExercisePosition = 1,
}) => {
  const exercises = (payload.exercises ?? []).map((exercisePayload) => {
    const option =
      OPTION_BY_ID.get(
        exercisePayload.selected_training_plan_exercise_variant_id,
      ) ??
      PLAN_OPTIONS.exercise_variants.find(
        (candidate) =>
          candidate.training_plan_exercise_id ===
          exercisePayload.training_plan_exercise_id,
      )
    const completedSets = normalizeCompletedSets(exercisePayload)

    const responseExercise = {
      training_plan_exercise_id: exercisePayload.training_plan_exercise_id,
      position: exercisePayload.position,
      exercise_name: option?.exercise_name ?? 'Exercise',
      selected_training_plan_exercise_variant_id:
        exercisePayload.selected_training_plan_exercise_variant_id ?? null,
      selected_variant_id:
        exercisePayload.selected_variant_id ?? option?.variant_id ?? null,
      selected_variant_name: option?.variant_name ?? null,
      load_input_mode:
        exercisePayload.load_input_mode ?? option?.load_input_mode ?? 'TOTAL',
      set_tracking_mode:
        option?.set_tracking_mode ??
        exercisePayload.set_tracking_mode ??
        'BILATERAL',
      selected_station_id: exercisePayload.selected_station_id ?? null,
      selected_station_name: option?.station_name ?? null,
      skipped_at: exercisePayload.skipped_at ?? null,
      completed_at: exercisePayload.completed_at ?? null,
      completed_sets: completedSets,
      suggested_set: nextSuggestedSet(exercisePayload, option),
    }

    return {
      ...responseExercise,
      next_set: nextSetFromSuggestedSet(responseExercise.suggested_set),
    }
  })

  return {
    workout: {
      id: workoutId,
      training_plan_id: payload.training_plan_id,
      training_plan_name:
        TRAINING_PLANS.find((plan) => plan.id === payload.training_plan_id)
          ?.name ?? 'Leg Day',
      gym_id: payload.gym_id,
      gym_name: GYMS.find((gym) => gym.id === payload.gym_id)?.name ?? null,
      started_at: payload.started_at ?? STARTED_AT,
      updated_at: COMPLETED_AT,
      current_exercise_position: currentExercisePosition,
      total_exercise_count: payload.total_exercise_count ?? exercises.length,
      exercises,
    },
  }
}

const commandCursorResponse = ({
  activeWorkoutResponse,
  currentExercisePosition,
}) => {
  const workout = activeWorkoutResponse?.workout
  if (!workout) {
    return null
  }

  return {
    workout: {
      ...workout,
      updated_at: COMPLETED_AT,
      current_exercise_position: currentExercisePosition,
    },
  }
}

const commandOptionResponse = ({
  activeWorkoutResponse,
  exercisePosition,
  trainingPlanExerciseVariantId,
  selectedStationId,
}) => {
  const workout = activeWorkoutResponse?.workout
  if (!workout) {
    return null
  }

  const selectedOption =
    PLAN_OPTIONS.exercise_variants.find(
      (option) =>
        option.id === trainingPlanExerciseVariantId &&
        (selectedStationId === null || option.station_id === selectedStationId),
    ) ?? OPTION_BY_ID.get(trainingPlanExerciseVariantId)

  if (!selectedOption) {
    return activeWorkoutResponse
  }

  const exercises = workout.exercises.map((exercise) => {
    if (exercise.position !== exercisePosition) {
      return exercise
    }

    const updatedExercise = {
      ...exercise,
      training_plan_exercise_id: selectedOption.training_plan_exercise_id,
      exercise_name: selectedOption.exercise_name,
      selected_training_plan_exercise_variant_id: selectedOption.id,
      selected_variant_id: selectedOption.variant_id,
      selected_variant_name: selectedOption.variant_name,
      load_input_mode: selectedOption.load_input_mode,
      set_tracking_mode: selectedOption.set_tracking_mode,
      selected_station_id: selectedOption.station_id,
      selected_station_name: selectedOption.station_name,
      skipped_at: null,
      completed_at: null,
      completed_sets: [],
    }
    const suggestedSet = nextSuggestedSet(updatedExercise, selectedOption)

    return {
      ...updatedExercise,
      suggested_set: suggestedSet,
      next_set: nextSetFromSuggestedSet(suggestedSet),
    }
  })

  return {
    workout: {
      ...workout,
      updated_at: COMPLETED_AT,
      exercises,
    },
  }
}

const commandSetResponse = ({
  activeWorkoutResponse,
  exercisePosition,
  draftSet,
  deleteLatest = false,
}) => {
  const workout = activeWorkoutResponse?.workout
  if (!workout) {
    return null
  }

  const exercises = workout.exercises.map((exercise) => {
    if (exercise.position !== exercisePosition) {
      return exercise
    }

    const option =
      OPTION_BY_ID.get(exercise.selected_training_plan_exercise_variant_id) ??
      PLAN_OPTIONS.exercise_variants.find(
        (candidate) =>
          candidate.training_plan_exercise_id ===
          exercise.training_plan_exercise_id,
      )
    let completedSets = [...(exercise.completed_sets ?? [])]

    if (deleteLatest) {
      if (exercise.set_tracking_mode === 'UNILATERAL') {
        const latestIndex = completedSets.reduce(
          (latest, set) => Math.max(latest, set.set_index),
          0,
        )
        completedSets = completedSets.filter(
          (set) => set.set_index !== latestIndex,
        )
      } else {
        completedSets = completedSets.slice(0, -1)
      }
    } else {
      const nextSet =
        exercise.next_set ?? nextSetFromSuggestedSet(exercise.suggested_set)
      const inputLoad = draftSet?.load_value ?? null
      const canonicalLoad =
        typeof inputLoad === 'number' && exercise.load_input_mode === 'PER_SIDE'
          ? inputLoad * 2
          : inputLoad
      completedSets.push({
        set_index: nextSet.set_index,
        set_side: nextSet.set_side,
        load_value: canonicalLoad,
        load_value_per_side: typeof inputLoad === 'number' ? inputLoad : null,
        repetition_kind:
          option?.repetition_kind ??
          exercise.suggested_set?.repetition_kind ??
          'REPS',
        repetition_value: draftSet?.repetition_value ?? null,
      })
    }

    const suggestedSet = nextSuggestedSet(
      {
        ...exercise,
        completed_sets: completedSets,
        set_tracking_mode: exercise.set_tracking_mode,
      },
      option,
    )

    return {
      ...exercise,
      completed_sets: completedSets,
      suggested_set: suggestedSet,
      next_set: nextSetFromSuggestedSet(suggestedSet),
    }
  })

  return {
    workout: {
      ...workout,
      updated_at: COMPLETED_AT,
      current_exercise_position: exercisePosition,
      exercises,
    },
  }
}

const setNumericInputViaButtons = async ({
  page,
  inputSelector,
  incrementAction,
  decrementAction,
  target,
  maxSteps = 30,
}) => {
  const input = page.locator(inputSelector)

  for (let step = 0; step < maxSteps; step += 1) {
    const rawValue = await input.evaluate((element) => {
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
      ) {
        return element.value
      }
      return (element.textContent ?? '').trim()
    })
    const current = Number.parseFloat(rawValue)
    if (Number.isFinite(current) && Math.abs(current - target) < 0.0001) {
      return
    }

    if (!Number.isFinite(current) || current < target) {
      await clickWithMouse(
        page,
        page.locator(`[data-ui-action="${incrementAction}"]`),
      )
    } else {
      await clickWithMouse(
        page,
        page.locator(`[data-ui-action="${decrementAction}"]`),
      )
    }
  }

  throw new Error(`Could not reach target value ${target} for ${inputSelector}`)
}

const clickWithMouse = async (page, locator) => {
  const target = locator.first()
  await expect(target).toBeVisible({ timeout: UI_INTERACTION_TIMEOUT_MS })
  await expect(target).toBeEnabled({ timeout: UI_INTERACTION_TIMEOUT_MS })

  let lastError = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await target.scrollIntoViewIfNeeded().catch(() => {})
      await target.click({ timeout: UI_INTERACTION_TIMEOUT_MS })
      return
    } catch (error) {
      lastError = error
      await page.waitForTimeout(150 * (attempt + 1))
    }
  }

  throw lastError ?? new Error('Failed to click locator after retries.')
}

const completeUnilateralSet = async (page) => {
  const completeLeftSideButton = page.getByRole('button', {
    name: 'Complete Left Side',
  })
  const completeSetButton = page.getByRole('button', { name: 'Complete Set' })

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const completeSetVisible = await completeSetButton
      .isVisible()
      .catch(() => false)
    if (completeSetVisible) {
      await clickWithMouse(page, completeSetButton)
      return
    }

    await clickWithMouse(page, completeLeftSideButton)
    const switched = await completeSetButton
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false)
    if (switched) {
      await clickWithMouse(page, completeSetButton)
      return
    }
  }

  await expect(completeSetButton).toBeVisible()
  await clickWithMouse(page, completeSetButton)
}

const maybeEnableVisualClickFeedback = async (page) => {
  if (process.env.PW_CLICK_FEEDBACK !== '1') {
    return
  }

  const installFeedback = () => {
    if (window.__pwClickFeedbackInstalled) {
      return
    }
    window.__pwClickFeedbackInstalled = true

    const style = document.createElement('style')
    style.textContent = `
      html, body {
        cursor: none !important;
      }
      .pw-click-feedback-cursor {
        position: fixed;
        width: 14px;
        height: 14px;
        border-radius: 9999px;
        background: rgba(255, 60, 60, 0.95);
        border: 1px solid #fff;
        box-shadow: 0 0 0 2px rgba(255, 60, 60, 0.35);
        pointer-events: none;
        transform: translate(-50%, -50%);
        z-index: 2147483647;
      }
      .pw-click-feedback-ring {
        position: fixed;
        width: 20px;
        height: 20px;
        border-radius: 9999px;
        border: 2px solid rgba(255, 60, 60, 0.9);
        pointer-events: none;
        transform: translate(-50%, -50%) scale(0.6);
        opacity: 1;
        z-index: 2147483647;
        animation: pw-click-ring 360ms ease-out forwards;
      }
      .pw-click-feedback-target {
        outline: 3px solid rgba(255, 60, 60, 0.9) !important;
        outline-offset: 2px !important;
        transition: outline-color 120ms ease-out;
      }
      @keyframes pw-click-ring {
        from { transform: translate(-50%, -50%) scale(0.6); opacity: 1; }
        to { transform: translate(-50%, -50%) scale(2.1); opacity: 0; }
      }
    `
    document.documentElement.appendChild(style)

    const cursor = document.createElement('div')
    cursor.className = 'pw-click-feedback-cursor'
    document.documentElement.appendChild(cursor)

    const moveCursor = (x, y) => {
      cursor.style.left = `${x}px`
      cursor.style.top = `${y}px`
    }

    window.addEventListener(
      'mousemove',
      (event) => {
        moveCursor(event.clientX, event.clientY)
      },
      { passive: true },
    )

    const pulseAt = (x, y) => {
      moveCursor(x, y)
      const ring = document.createElement('div')
      ring.className = 'pw-click-feedback-ring'
      ring.style.left = `${x}px`
      ring.style.top = `${y}px`
      document.documentElement.appendChild(ring)
      window.setTimeout(() => ring.remove(), 450)
    }

    window.addEventListener(
      'mousedown',
      (event) => {
        moveCursor(event.clientX, event.clientY)
        pulseAt(event.clientX, event.clientY)
      },
      { passive: true },
    )

    window.addEventListener(
      'click',
      (event) => {
        const target = event.target
        if (target instanceof HTMLElement) {
          target.classList.add('pw-click-feedback-target')
          window.setTimeout(
            () => target.classList.remove('pw-click-feedback-target'),
            260,
          )
        }
        pulseAt(event.clientX, event.clientY)
      },
      true,
    )
  }

  await page.addInitScript(installFeedback)
  await page.evaluate(installFeedback).catch(() => {})
}

const setSecsViaPicker = async ({ page, minutes, seconds }) => {
  const expected = `${minutes}:${String(seconds).padStart(2, '0')}`
  const trigger = page.getByRole('button', { name: 'Set timer value' })
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await clickWithMouse(page, trigger)
    const dialog = page.getByRole('dialog', { name: 'Set time' })
    const visible = await dialog
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false)
    if (!visible) {
      continue
    }

    const secondRow = dialog
      .locator(
        `[data-ui-action="secs-picker-second-row"][data-secs-value="${seconds}"]`,
      )
      .first()
    const secondRowVisible = await secondRow
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false)
    if (!secondRowVisible) {
      await page.keyboard.press('Escape').catch(() => {})
      continue
    }

    await secondRow.scrollIntoViewIfNeeded().catch(() => {})
    const selected = await secondRow
      .click({ timeout: UI_INTERACTION_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)
    if (!selected) {
      await page.keyboard.press('Escape').catch(() => {})
      continue
    }

    const previewValue = await page
      .locator('.secs-picker-preview-value')
      .last()
      .textContent()
      .catch(() => null)
    if (!(previewValue ?? '').includes(expected)) {
      await page.keyboard.press('Escape').catch(() => {})
      continue
    }

    const applyPressed = await page
      .locator('[data-ui-action="secs-picker-apply"]')
      .last()
      .click({ timeout: UI_INTERACTION_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)
    if (!applyPressed) {
      await page.keyboard.press('Escape').catch(() => {})
      continue
    }

    const ok = await trigger.textContent().catch(() => '')
    if ((ok ?? '').includes(expected)) {
      return
    }
  }

  throw new Error(`Unable to set SECS picker value to ${expected}.`)
}

// @verifies REQ-0613, REQ-0622, REQ-0703, REQ-0707, REQ-0720, REQ-0723, REQ-0728, REQ-0729, REQ-0730, REQ-0753, REQ-0757, REQ-0769, REQ-0770, REQ-0775, REQ-0776, REQ-1136, REQ-1137
test('UI smoke happy path > sign in, select plan/gym, complete workout and view summary', async ({
  page,
}) => {
  test.setTimeout(
    uiSmokeCoverageEnabled || process.env.CI
      ? 120_000
      : isSlowMoRun
        ? 180_000
        : 60_000,
  )
  const testLogin = 'main'
  let persistedWorkoutResponse = null
  let isLoggedIn = false
  let completionBody = null
  let shareBody = null
  await maybeEnableVisualClickFeedback(page)

  await page.route('**/auth/session', async (route) => {
    if (!isLoggedIn) {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: '{}',
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: { name: 'Dev User' } }),
    })
  })

  await page.route('**/auth/login', async (route, request) => {
    const payload = request.postDataJSON?.() ?? {}
    if (payload?.login !== testLogin || payload?.password !== 'test-api-key') {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: '{}',
      })
      return
    }
    isLoggedIn = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    })
  })

  await page.route('**/api/training-plans', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(TRAINING_PLANS),
    })
  })

  await page.route('**/api/gyms', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(GYMS),
    })
  })

  await page.route(
    '**/api/training-plans/plan-1/options?gymId=gym-2',
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(PLAN_OPTIONS),
      })
    },
  )

  await page.route('**/api/active-workout', async (route) => {
    const request = route.request()

    if (request.method() === 'GET') {
      if (!persistedWorkoutResponse) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'No active workout' }),
        })
        return
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(persistedWorkoutResponse),
      })
      return
    }

    if (request.method() === 'POST') {
      const payload = request.postDataJSON()
      persistedWorkoutResponse = buildWorkoutResponse({
        payload: buildStartWorkoutPayload(payload),
        currentExercisePosition: 1,
      })

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(persistedWorkoutResponse),
      })
      return
    }

    await route.fulfill({
      status: 405,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Method not allowed' }),
    })
  })

  await page.route('**/api/workouts/*/strava-share', async (route) => {
    shareBody = route.request().postDataJSON()
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'SHARED', strava_activity_id: 4242 }),
    })
  })

  await page.route('**/api/active-workout/**', async (route) => {
    const request = route.request()
    const url = request.url()
    const pathname = new URL(url).pathname
    const setCommandMatch = pathname.match(
      /\/api\/active-workout\/[^/]+\/exercises\/(\d+)\/sets(?:\/latest)?$/u,
    )
    const optionCommandMatch = pathname.match(
      /\/api\/active-workout\/[^/]+\/exercises\/(\d+)\/option$/u,
    )

    if (request.method() === 'PUT') {
      const payload = request.postDataJSON()
      persistedWorkoutResponse = commandCursorResponse({
        activeWorkoutResponse: persistedWorkoutResponse,
        currentExercisePosition: payload.current_exercise_position,
      })

      if (!persistedWorkoutResponse) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'No active workout' }),
        })
        return
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(persistedWorkoutResponse),
      })
      return
    }

    if (request.method() === 'POST' && optionCommandMatch) {
      const payload = request.postDataJSON()
      persistedWorkoutResponse = commandOptionResponse({
        activeWorkoutResponse: persistedWorkoutResponse,
        exercisePosition: Number.parseInt(optionCommandMatch[1], 10),
        trainingPlanExerciseVariantId:
          payload.training_plan_exercise_variant_id,
        selectedStationId: payload.selected_station_id ?? null,
      })

      if (!persistedWorkoutResponse) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'No active workout' }),
        })
        return
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(persistedWorkoutResponse),
      })
      return
    }

    if (
      request.method() === 'POST' &&
      setCommandMatch &&
      pathname.endsWith('/sets')
    ) {
      const payload = request.postDataJSON()
      persistedWorkoutResponse = commandSetResponse({
        activeWorkoutResponse: persistedWorkoutResponse,
        exercisePosition: Number.parseInt(setCommandMatch[1], 10),
        draftSet: payload.set,
      })

      if (!persistedWorkoutResponse) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'No active workout' }),
        })
        return
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(persistedWorkoutResponse),
      })
      return
    }

    if (request.method() === 'POST' && url.endsWith('/complete')) {
      completionBody = request.postDataJSON()
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'workout-1',
          training_plan_id: 'plan-1',
          training_plan_name: 'Leg Day',
          gym_id: 'gym-2',
          gym_name: 'Downtown Dumbbell Den',
          started_at: STARTED_AT,
          completed_at: COMPLETED_AT,
          exercise_count: 3,
          completed_set_count: 4,
          strava_share: { status: 'NOT_SHARED' },
        }),
      })
      return
    }

    if (
      request.method() === 'DELETE' &&
      setCommandMatch &&
      pathname.endsWith('/sets/latest')
    ) {
      persistedWorkoutResponse = commandSetResponse({
        activeWorkoutResponse: persistedWorkoutResponse,
        exercisePosition: Number.parseInt(setCommandMatch[1], 10),
        deleteLatest: true,
      })

      if (!persistedWorkoutResponse) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'No active workout' }),
        })
        return
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(persistedWorkoutResponse),
      })
      return
    }

    if (request.method() === 'DELETE') {
      persistedWorkoutResponse = null
      await route.fulfill({ status: 204, body: '' })
      return
    }

    await route.fulfill({
      status: 405,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Method not allowed' }),
    })
  })

  await page.goto('/')

  await expect(page.getByRole('region', { name: 'Sign in' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Login' }).fill(testLogin)
  await page.getByLabel('Password', { exact: true }).fill('test-api-key')
  await clickWithMouse(page, page.getByRole('button', { name: 'Sign in' }))

  const startScreen = page.getByRole('region', { name: 'Workout start screen' })
  await expect(startScreen).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await clickWithMouse(page, page.getByLabel('Training Plan', { exact: true }))
  await page.getByLabel('Training Plan', { exact: true }).selectOption('plan-1')
  await clickWithMouse(page, page.getByLabel('Gym', { exact: true }))
  await page.getByLabel('Gym', { exact: true }).selectOption('gym-2')
  await expect(
    page.getByRole('button', { name: 'Start Workout' }),
  ).toBeEnabled()
  await clickWithMouse(
    page,
    page.getByRole('button', { name: 'Start Workout' }),
  )

  await expect(page.getByRole('heading', { name: 'Deadlift' })).toBeVisible()
  const fallbackPanel = page.getByRole('region', {
    name: 'Fallback exercise option',
  })
  const completedSetHistory = page.getByLabel('Completed set history')
  await expect(fallbackPanel).toBeVisible()
  await expect(completedSetHistory).toHaveCount(0)
  await expect(page.locator('#exercise-load')).toHaveCount(0)
  await expect(page.locator('#exercise-reps')).toHaveCount(0)
  await clickWithMouse(page, page.locator('#fallback-option-select'))
  await page
    .locator('#fallback-option-select')
    .selectOption(DEADLIFT_MIDDLE_OPTION_KEY)
  await clickWithMouse(page, page.getByRole('button', { name: 'Select' }))
  await expect(fallbackPanel).toHaveCount(0)
  await expect(completedSetHistory).toHaveAttribute(
    'data-history-state',
    'empty',
  )
  await expect(page.locator('#exercise-load')).toBeVisible()
  await expect(page.locator('#exercise-reps')).toBeVisible()
  await expect(page.locator('.exercise-variant-label')).toContainText(
    DEADLIFT_MIDDLE_OPTION.variant_name,
  )
  await setNumericInputViaButtons({
    page,
    inputSelector: '#exercise-load',
    incrementAction: 'increment-load',
    decrementAction: 'decrement-load',
    target: 100,
  })
  await setNumericInputViaButtons({
    page,
    inputSelector: '#exercise-reps',
    incrementAction: 'increment-reps',
    decrementAction: 'decrement-reps',
    target: 5,
  })
  await clickWithMouse(page, page.getByRole('button', { name: 'Complete Set' }))
  await expect(completedSetHistory).toHaveAttribute(
    'data-history-state',
    'populated',
  )
  await expect(completedSetHistory.locator('.completed-set-row')).toHaveCount(1)
  await expect(
    completedSetHistory.locator('.completed-set-row').first(),
  ).toContainText('100 kg')
  await expect(
    completedSetHistory.locator('.completed-set-row').first(),
  ).toContainText('5')
  await clickWithMouse(page, page.getByRole('button', { name: 'Next' }))

  await expect(
    page.getByRole('heading', { name: 'Bulgarian Split Squat' }),
  ).toBeVisible()
  await expect(
    page.locator('.set-row-field-label', { hasText: 'Load per Side' }),
  ).toBeVisible()
  await setNumericInputViaButtons({
    page,
    inputSelector: '#exercise-load',
    incrementAction: 'increment-load',
    decrementAction: 'decrement-load',
    target: 24,
  })
  await setNumericInputViaButtons({
    page,
    inputSelector: '#exercise-reps',
    incrementAction: 'increment-reps',
    decrementAction: 'decrement-reps',
    target: 8,
  })
  await completeUnilateralSet(page)
  const unilateralHistoryRow = completedSetHistory
    .locator('.completed-set-row')
    .first()
  await expect(completedSetHistory).toHaveAttribute(
    'data-history-state',
    'populated',
  )
  await expect(completedSetHistory.locator('.completed-set-row')).toHaveCount(1)
  await expect(unilateralHistoryRow).toHaveAttribute(
    'aria-label',
    /left .* kg for 8 reps/u,
  )
  await expect(unilateralHistoryRow).toHaveAttribute(
    'aria-label',
    /right .* kg for 8 reps/u,
  )
  await clickWithMouse(page, page.getByRole('button', { name: 'Next' }))

  await expect(page.getByRole('heading', { name: 'Plank' })).toBeVisible()
  await expect(completedSetHistory).toHaveAttribute(
    'data-history-state',
    'empty',
  )
  await clickWithMouse(page, page.getByRole('button', { name: 'Start timer' }))
  await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible()
  await clickWithMouse(page, page.getByRole('button', { name: 'Reset timer' }))
  await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible()
  await expect(page.locator('#exercise-secs')).toHaveText('0:00')
  await setSecsViaPicker({ page, minutes: 0, seconds: 45 })
  await clickWithMouse(page, page.getByRole('button', { name: 'Complete Set' }))
  const secsHistoryRow = completedSetHistory
    .locator('.completed-set-row')
    .first()
  await expect(completedSetHistory).toHaveAttribute(
    'data-history-state',
    'populated',
  )
  await expect(completedSetHistory.locator('.completed-set-row')).toHaveCount(1)
  await expect(secsHistoryRow).toHaveAttribute('aria-label', /0:45/u)
  await expect(secsHistoryRow).not.toHaveAttribute('aria-label', /reps/u)
  await expect(secsHistoryRow).toContainText('0:45')

  await clickWithMouse(
    page,
    page.getByRole('button', { name: 'Finish Workout' }),
  )

  await expect(
    page.getByRole('region', { name: 'Workout completion screen' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Completed' })).toBeVisible()
  await expect(page.getByLabel('Workout completion metrics')).toHaveCount(0)

  expect(completionBody.utc_offset_minutes).toEqual(expect.any(Number))
  const stravaShare = page.getByLabel('Strava share')
  await expect(stravaShare).toContainText('Not shared on Strava.')
  await clickWithMouse(
    page,
    stravaShare.getByRole('button', { name: 'Share on Strava' }),
  )
  await expect(stravaShare).toContainText('Shared on Strava.')
  await expect(
    stravaShare.getByRole('link', { name: 'View on Strava' }),
  ).toHaveAttribute('href', 'https://www.strava.com/activities/4242')
  expect(shareBody.utc_offset_minutes).toBe(completionBody.utc_offset_minutes)

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'canShare', {
      value: undefined,
      configurable: true,
    })
  })
  const [shareDownload] = await Promise.all([
    page.waitForEvent('download'),
    clickWithMouse(page, page.getByRole('button', { name: 'Share image' })),
  ])
  expect(shareDownload.suggestedFilename()).toBe('pumpbuddy-workout.png')
  const shareImage = await fs.readFile(await shareDownload.path())
  expect(
    shareImage
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  ).toBe(true)
  expect(shareImage.readUInt32BE(16)).toBe(1080)
  expect(shareImage.readUInt32BE(20)).toBe(1920)
  await expect(page.locator('.completion-share-status')).toHaveText('')
})

// @verifies REQ-0736, REQ-0983
test('UI smoke guidance edits stay local until save and appear as advisory workout guidance', async ({
  page,
}) => {
  let isLoggedIn = false
  let saveCount = 0
  const plan = {
    id: 'guided-plan',
    name: 'Guided Squat',
    exercise_count: 1,
    last_completed_at: null,
  }
  const detail = {
    id: plan.id,
    name: plan.name,
    selected_version_number: 1,
    versions: [{ version_number: 1, is_current: true }],
    selected_gym_id: null,
    is_executable: true,
    execution_status: 'READY',
    execution_summary: null,
    exercises: [
      {
        training_plan_exercise_id: 'guided-exercise',
        exercise_name: 'Squat',
        exercise_position: 1,
        configured_variant_count: 2,
        executable_variant_count: 2,
        execution_status: 'READY',
        default_guidance: { target_sets: 3, rep_min: 8, rep_max: 10 },
        variants: [
          {
            id: 'guided-option-1',
            training_plan_exercise_id: 'guided-exercise',
            variant_id: 'guided-variant-1',
            variant_name: 'Back Squat',
            requires_station: false,
            target_sets: 3,
            rep_min: 8,
            rep_max: 10,
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
            availability: null,
            compatible_stations: [],
            guidance_override: null,
            effective_guidance: { target_sets: 3, rep_min: 8, rep_max: 10 },
          },
          {
            id: 'guided-option-2',
            training_plan_exercise_id: 'guided-exercise',
            variant_id: 'guided-variant-2',
            variant_name: 'Front Squat',
            requires_station: false,
            target_sets: 3,
            rep_min: 8,
            rep_max: 10,
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
            availability: null,
            compatible_stations: [],
            guidance_override: null,
            effective_guidance: { target_sets: 3, rep_min: 8, rep_max: 10 },
          },
        ],
      },
    ],
  }
  const exercise = {
    id: 'guided-exercise',
    name: 'Squat',
    status: 'active',
    variant_count: 2,
  }
  const variants = [
    {
      id: 'guided-variant-1',
      exercise_id: 'guided-exercise',
      name: 'Back Squat',
      status: 'active',
      requires_station: false,
      load_input_mode: 'TOTAL',
      set_tracking_mode: 'BILATERAL',
      repetition_kind: 'REPS',
    },
    {
      id: 'guided-variant-2',
      exercise_id: 'guided-exercise',
      name: 'Front Squat',
      status: 'active',
      requires_station: false,
      load_input_mode: 'TOTAL',
      set_tracking_mode: 'BILATERAL',
      repetition_kind: 'REPS',
    },
  ]
  await page.route('**/auth/session', async (route) =>
    route.fulfill({
      status: isLoggedIn ? 200 : 401,
      contentType: 'application/json',
      body: isLoggedIn ? JSON.stringify({ user: { name: 'Dev User' } }) : '{}',
    }),
  )
  await page.route('**/auth/login', async (route) => {
    isLoggedIn = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    })
  })
  await page.route('**/api/training-plans', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([plan]),
    }),
  )
  await page.route('**/api/gyms', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'guided-gym', name: 'Guidance Gym' }]),
    }),
  )
  await page.route('**/api/exercises/guided-exercise/variants', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(variants),
    }),
  )
  await page.route('**/api/exercises', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([exercise]),
    }),
  )
  await page.route('**/api/training-plans/guided-plan**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname.endsWith('/save-impact')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ creates_new_version: false }),
      })
      return
    }
    if (pathname.endsWith('/options')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          training_plan_id: plan.id,
          gym_id: 'guided-gym',
          exercise_variants: [
            {
              id: 'guided-option-1',
              training_plan_exercise_id: 'guided-exercise',
              exercise_name: 'Squat',
              exercise_position: 1,
              variant_id: 'guided-variant-1',
              variant_name: 'Back Squat',
              repetition_kind: 'REPS',
              load_input_mode: 'TOTAL',
              set_tracking_mode: 'BILATERAL',
              station_id: null,
              station_name: null,
              station_profile_loads_kg: [],
              suggested_start_load_kg: 20,
              rep_min: 6,
              rep_max: 10,
              target_sets: 4,
              last_completed_at: null,
              fallback_selection_rank: 1,
            },
          ],
        }),
      })
      return
    }
    if (route.request().method() === 'PUT') {
      saveCount += 1
      const request = route.request().postDataJSON()
      expect(request.guidance.exercises[0]).toMatchObject({
        exercise_id: 'guided-exercise',
        defaults: { target_sets: 4, rep_min: 6, rep_max: 10 },
        variant_overrides: [
          {
            variant_id: 'guided-variant-2',
            guidance: { target_sets: 2, rep_min: 5, rep_max: 6 },
          },
        ],
      })
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        route.request().method() === 'PUT'
          ? {
              training_plan_id: plan.id,
              version_number: 1,
              created_new_version: false,
            }
          : detail,
      ),
    })
  })
  await page.route('**/api/active-workout', async (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'No active workout' }),
      })
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        workout: {
          id: 'guided-workout',
          training_plan_id: plan.id,
          training_plan_name: plan.name,
          gym_id: 'guided-gym',
          gym_name: 'Guidance Gym',
          started_at: '2026-01-01T09:00:00Z',
          updated_at: '2026-01-01T09:00:00Z',
          current_exercise_position: 1,
          total_exercise_count: 1,
          exercises: [
            {
              training_plan_exercise_id: 'guided-exercise',
              position: 1,
              exercise_name: 'Squat',
              selected_training_plan_exercise_variant_id: 'guided-option-1',
              selected_variant_id: 'guided-variant-1',
              selected_variant_name: 'Back Squat',
              load_input_mode: 'TOTAL',
              set_tracking_mode: 'BILATERAL',
              selected_station_id: null,
              selected_station_name: null,
              skipped_at: null,
              completed_at: null,
              completed_sets: [],
              effective_guidance: { target_sets: 4, rep_min: 6, rep_max: 10 },
              suggested_set: {
                set_index: 1,
                set_side: 'BILATERAL',
                repetition_kind: 'REPS',
                repetition_value: 8,
                reps: 8,
                suggested_load_input_kg: 20,
                suggested_load_total_kg: 20,
              },
            },
          ],
        },
      }),
    })
  })

  await page.goto('/')
  await page.getByLabel('Login').fill('main')
  await page.getByLabel('Password', { exact: true }).fill('test-api-key')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('button', { name: 'Configurator' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page
    .locator('pb-side-menu[mode="configurator"]')
    .getByRole('button', { name: 'Training Plans' })
    .click()
  await page
    .getByRole('button', { name: 'Open Guided Squat training plan' })
    .click()
  await page
    .getByRole('button', { name: 'Edit guidance for Squat', exact: true })
    .click()
  await page.locator('[data-field="guidance-targetSets"]').fill('4')
  await expect(page.locator('[data-field="guidance-targetSets"]')).toHaveValue(
    '4',
  )
  await page.locator('[data-field="guidance-repMin"]').fill('6')
  await expect(page.locator('[data-field="guidance-repMin"]')).toHaveValue('6')
  await page.getByRole('button', { name: 'Save guidance' }).click()
  expect(saveCount).toBe(0)
  await page
    .getByRole('button', { name: 'Edit guidance for Front Squat', exact: true })
    .click()
  await page.locator('[data-field="guidance-targetSets"]').fill('2')
  await expect(page.locator('[data-field="guidance-targetSets"]')).toHaveValue(
    '2',
  )
  await page.locator('[data-field="guidance-repMin"]').fill('5')
  await expect(page.locator('[data-field="guidance-repMin"]')).toHaveValue('5')
  await page.locator('[data-field="guidance-repMax"]').fill('6')
  await expect(page.locator('[data-field="guidance-repMax"]')).toHaveValue('6')
  await page.getByRole('button', { name: 'Save guidance' }).click()
  expect(saveCount).toBe(0)
  await page.getByRole('button', { name: 'Save Training Plan' }).click()
  await expect.poll(() => saveCount).toBe(1)
  await page.getByRole('button', { name: 'Back to Training Plans' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page
    .locator('pb-side-menu[mode="configurator"]')
    .getByRole('button', { name: 'Back to Workout' })
    .click()
  await page.getByLabel('Training Plan', { exact: true }).selectOption(plan.id)
  await page.getByLabel('Gym', { exact: true }).selectOption('guided-gym')
  await page.getByRole('button', { name: 'Start Workout' }).click()
  await expect(page.locator('.set-row-field-guidance')).toHaveText('try 6-10')
})

// @verifies REQ-0906, REQ-0911
test('UI smoke configurator exercises > navigation, search, lifecycle, loading, and error states', async ({
  page,
}) => {
  let isLoggedIn = false
  let holdNextExerciseResponse = false
  let failNextExerciseResponse = false
  let releaseSecondExerciseRequest
  await page.route('**/auth/session', async (route) => {
    await route.fulfill({
      status: isLoggedIn ? 200 : 401,
      contentType: 'application/json',
      body: isLoggedIn ? JSON.stringify({ user: { name: 'Dev User' } }) : '{}',
    })
  })
  await page.route('**/auth/login', async (route) => {
    isLoggedIn = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    })
  })
  await page.route('**/api/training-plans', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    })
  })
  await page.route('**/api/gyms', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    })
  })
  await page.route('**/api/load-profiles', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    })
  })
  await page.route('**/api/exercises', async (route) => {
    if (holdNextExerciseResponse) {
      holdNextExerciseResponse = false
      await new Promise((resolve) => {
        releaseSecondExerciseRequest = resolve
      })
    }
    if (failNextExerciseResponse) {
      failNextExerciseResponse = false
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Unavailable' }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'exercise-active',
          name: 'Barbell Squat',
          status: 'active',
          variant_count: 2,
        },
        {
          id: 'exercise-inactive',
          name: 'Retired Curl',
          status: 'inactive',
          variant_count: 1,
        },
      ]),
    })
  })

  const signInAndOpenExercises = async () => {
    await page.goto('/')
    await page.getByLabel('Login').fill('main')
    await page.getByLabel('Password', { exact: true }).fill('test-api-key')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Open navigation menu' }).click()
    await page.getByRole('button', { name: 'Configurator' }).click()
    await page.getByRole('button', { name: 'Open navigation menu' }).click()
    await page
      .locator('pb-side-menu[mode="configurator"]')
      .getByRole('button', { name: 'Exercises' })
      .click()
  }

  await signInAndOpenExercises()
  const screen = page.getByRole('region', {
    name: 'Configurator exercises screen',
  })
  await expect(screen).toBeVisible()
  await expect(screen).toContainText('Barbell Squat')
  await expect(screen).toContainText('Active')
  await expect(
    screen.locator('.configurator-entity-row--inactive'),
  ).toContainText('Retired Curl')
  await expect(page.getByRole('button', { name: 'Variants' })).toHaveCount(0)
  await screen
    .getByRole('searchbox', { name: 'Search exercises' })
    .fill('retired')
  await expect(screen).toContainText('Retired Curl')
  await expect(screen).not.toContainText('Barbell Squat')

  holdNextExerciseResponse = true
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('button', { name: 'Load Profiles' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page
    .locator('pb-side-menu[mode="configurator"]')
    .getByRole('button', { name: 'Exercises' })
    .click()
  await expect(screen).toContainText('Loading exercises...')
  releaseSecondExerciseRequest()
  await expect(screen).toContainText('Barbell Squat')

  failNextExerciseResponse = true
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('button', { name: 'Load Profiles' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page
    .locator('pb-side-menu[mode="configurator"]')
    .getByRole('button', { name: 'Exercises' })
    .click()
  await expect(screen).toContainText('Unable to load exercises right now.')
})

// @verifies REQ-0906, REQ-0911
test('UI smoke configurator exercises > create, rename, and delete a draft lifecycle', async ({
  page,
}) => {
  let isLoggedIn = false
  let exercises = [
    {
      id: 'exercise-active',
      name: 'Barbell Squat',
      status: 'active',
      variant_count: 2,
    },
  ]
  const json = (route, status, body) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route('**/auth/session', async (route) =>
    json(
      route,
      isLoggedIn ? 200 : 401,
      isLoggedIn ? { user: { name: 'Dev User' } } : {},
    ),
  )
  await page.route('**/auth/login', async (route) => {
    isLoggedIn = true
    await json(route, 200, {})
  })
  await page.route('**/api/training-plans', (route) => json(route, 200, []))
  await page.route('**/api/gyms', (route) => json(route, 200, []))
  await page.route('**/api/load-profiles', (route) => json(route, 200, []))
  await page.route('**/api/exercises/*/variants', (route) =>
    json(route, 200, []),
  )
  await page.route('**/api/exercises/*', async (route) => {
    const id = route.request().url().split('/').pop()
    if (route.request().method() === 'DELETE') {
      exercises = exercises.filter((exercise) => exercise.id !== id)
      await route.fulfill({ status: 204 })
      return
    }
    const { name } = JSON.parse(route.request().postData() ?? '{}')
    exercises = exercises.map((exercise) =>
      exercise.id === id ? { ...exercise, name } : exercise,
    )
    await json(
      route,
      200,
      exercises.find((exercise) => exercise.id === id),
    )
  })
  await page.route('**/api/exercises', async (route) => {
    if (route.request().method() === 'POST') {
      const { name } = JSON.parse(route.request().postData() ?? '{}')
      const created = {
        id: 'exercise-draft',
        name,
        status: 'new',
        variant_count: 0,
      }
      exercises = [...exercises, created]
      await json(route, 201, created)
      return
    }
    await json(route, 200, exercises)
  })

  await page.goto('/')
  await page.getByLabel('Login').fill('main')
  await page.getByLabel('Password', { exact: true }).fill('test-api-key')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('button', { name: 'Configurator' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page
    .locator('pb-side-menu[mode="configurator"]')
    .getByRole('button', { name: 'Exercises' })
    .click()

  const list = page.getByRole('region', {
    name: 'Configurator exercises screen',
  })
  await page.getByRole('button', { name: 'New Exercise' }).click()
  const editor = page.getByRole('region', { name: 'Exercise editor' })
  await editor.getByLabel('Name').fill('Overhead Press')
  await editor.getByRole('button', { name: 'Create Exercise' }).click()
  await expect(editor).toContainText('0 variants')
  await expect(editor).toContainText('No Variants yet.')

  await editor.getByRole('button', { name: 'Delete Draft' }).click()
  await expect(list).not.toContainText('Overhead Press')
  await expect(list).toContainText('Barbell Squat')

  await page
    .getByRole('button', { name: 'Open Barbell Squat exercise' })
    .click()
  await expect(editor).toContainText('2 variants')
  await expect(editor).toContainText('No Variants yet.')
  const renameWarning = page.getByRole('alertdialog', {
    name: 'Historical rename warning',
  })
  await expect(async () => {
    await editor.getByLabel('Name').fill('Back Squat')
    await editor
      .getByRole('button', { name: 'Save Name' })
      .click({ timeout: 500 })
    await expect(renameWarning).toBeVisible({ timeout: 500 })
  }).toPass()
  await renameWarning.getByRole('button', { name: 'Save Name' }).click()
  await expect(list).toContainText('Back Squat')
  await expect(list).not.toContainText('Barbell Squat')
})

// @verifies REQ-0949, REQ-0950, REQ-0958
test('UI smoke configurator Variant compatibility opens its Station and saves staged selections', async ({
  page,
}) => {
  let isLoggedIn = false
  let enabledVariantIds = ['variant-press']
  const stationCompatibility = () => ({
    gym_id: 'gym-1',
    station_id: 'station-1',
    enabled_variants: [
      {
        exercise_id: 'exercise-1',
        exercise_name: 'Chest Press',
        variant_id: 'variant-press',
        variant_name: 'Machine Press',
        repetition_kind: 'REPS',
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
      },
      {
        exercise_id: 'exercise-2',
        exercise_name: 'Cable Fly',
        variant_id: 'variant-cable',
        variant_name: 'Cable Press',
        repetition_kind: 'REPS',
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
      },
    ].filter((variant) => enabledVariantIds.includes(variant.variant_id)),
    eligible_variants: [
      {
        exercise_id: 'exercise-1',
        exercise_name: 'Chest Press',
        variant_id: 'variant-press',
        variant_name: 'Machine Press',
        repetition_kind: 'REPS',
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
      },
      {
        exercise_id: 'exercise-2',
        exercise_name: 'Cable Fly',
        variant_id: 'variant-cable',
        variant_name: 'Cable Press',
        repetition_kind: 'REPS',
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
      },
    ],
  })

  await page.route('**/auth/session', async (route) =>
    route.fulfill({
      status: isLoggedIn ? 200 : 401,
      contentType: 'application/json',
      body: isLoggedIn ? JSON.stringify({ user: { name: 'Dev User' } }) : '{}',
    }),
  )
  await page.route('**/auth/login', async (route) => {
    isLoggedIn = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    })
  })
  await page.route('**/api/training-plans', async (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/api/gyms', async (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/api/load-profiles', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'profile-1',
          name: 'Selector Stack',
          status: 'active',
          definition_kind: 'fixed_list',
          weight_unit: 'KG',
          station_count: 1,
        },
      ]),
    }),
  )
  await page.route(
    '**/api/exercises/exercise-1/variants/variant-press/compatibilities',
    async (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          exercise_id: 'exercise-1',
          variant_id: 'variant-press',
          enabled_stations: [
            {
              gym_id: 'gym-1',
              gym_name: 'North Gym',
              station_id: 'station-1',
              station_name: 'Chest Press Rack',
            },
          ],
          eligible_stations: [
            {
              gym_id: 'gym-1',
              gym_name: 'North Gym',
              station_id: 'station-1',
              station_name: 'Chest Press Rack',
            },
          ],
        }),
      }),
  )
  await page.route(
    '**/api/gyms/gym-1/configurator-stations/station-1/compatibilities',
    async (route) => {
      if (route.request().method() === 'PUT') {
        enabledVariantIds = JSON.parse(
          route.request().postData() ?? '{}',
        ).exercise_variant_ids
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(stationCompatibility()),
      })
    },
  )
  await page.route('**/api/gyms/gym-1/configurator-stations', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'station-1',
          gym_id: 'gym-1',
          name: 'Chest Press Rack',
          load_profile: {
            id: 'profile-1',
            name: 'Selector Stack',
            status: 'active',
          },
          status: 'active',
        },
      ]),
    }),
  )
  await page.route('**/api/gyms/gym-1', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'gym-1',
        name: 'North Gym',
        status: 'active',
        station_count: 1,
        last_visited_at: null,
        stations: [],
        exercise_groups: [],
      }),
    }),
  )
  await page.route('**/api/exercises/exercise-1/variants', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'variant-press',
          exercise_id: 'exercise-1',
          name: 'Machine Press',
          status: 'active',
          requires_station: true,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
        {
          id: 'variant-stationless',
          exercise_id: 'exercise-1',
          name: 'Floor Press',
          status: 'active',
          requires_station: false,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ]),
    }),
  )
  await page.route('**/api/exercises', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'exercise-1',
          name: 'Chest Press',
          status: 'active',
          variant_count: 2,
        },
      ]),
    }),
  )

  await page.goto('/')
  await page.getByLabel('Login').fill('main')
  await page.getByLabel('Password', { exact: true }).fill('test-api-key')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('button', { name: 'Configurator' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page
    .locator('pb-side-menu[mode="configurator"]')
    .getByRole('button', { name: 'Exercises' })
    .click()
  await page.getByRole('button', { name: 'Chest Press' }).click()
  await page.getByRole('button', { name: 'Machine Press' }).click()

  const variantScreen = page.getByRole('region', { name: 'Variant editor' })
  await expect(variantScreen).toContainText('Compatible Stations')
  await expect(variantScreen).toContainText('Chest Press Rack')
  await expect(variantScreen).not.toContainText('Floor Press')
  await variantScreen.locator('[data-station-id="station-1"]').click()

  const stationScreen = page.getByRole('region', { name: 'Station editor' })
  await expect(stationScreen).toContainText('Machine Press')
  await stationScreen.getByRole('button', { name: 'Edit' }).click()
  const picker = page.getByRole('dialog', {
    name: 'Compatible Exercise Variants',
  })
  await picker
    .getByRole('searchbox', { name: 'Search Exercise Variants' })
    .fill('cable')
  await expect(picker).toContainText('Cable Press')
  await expect(picker).not.toContainText('Machine Press')
  await picker
    .getByRole('checkbox', { name: /Cable Fly.*Cable Press/u })
    .click()
  await picker.getByRole('button', { name: 'Cancel' }).click()

  await stationScreen.getByRole('button', { name: 'Edit' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Compatible Exercise Variants' }),
  ).toContainText('1 selected')
  const savedPicker = page.getByRole('dialog', {
    name: 'Compatible Exercise Variants',
  })
  await savedPicker
    .getByRole('checkbox', { name: /Cable Fly.*Cable Press/u })
    .click()
  await savedPicker.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(stationScreen).toContainText('2 enabled')
  await expect(stationScreen).toContainText('Cable Press')
})

// @verifies REQ-0949, REQ-0950, REQ-0958
test('UI smoke configurator Variant compatibility selects and removes multiple Stations', async ({
  page,
}) => {
  let isLoggedIn = false
  let enabledStationIds = ['station-1']
  const stations = [
    {
      gym_id: 'gym-1',
      gym_name: 'North Gym',
      station_id: 'station-1',
      station_name: 'Chest Press Rack',
    },
    {
      gym_id: 'gym-1',
      gym_name: 'North Gym',
      station_id: 'station-2',
      station_name: 'Selector Press',
    },
  ]
  const json = (route, body) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route('**/auth/session', async (route) =>
    route.fulfill({
      status: isLoggedIn ? 200 : 401,
      contentType: 'application/json',
      body: isLoggedIn ? JSON.stringify({ user: { name: 'Dev User' } }) : '{}',
    }),
  )
  await page.route('**/auth/login', async (route) => {
    isLoggedIn = true
    await json(route, {})
  })
  await page.route('**/api/training-plans', (route) => json(route, []))
  await page.route('**/api/gyms', (route) => json(route, []))
  await page.route('**/api/load-profiles', (route) => json(route, []))
  await page.route(
    '**/api/exercises/exercise-1/variants/variant-press/compatibilities',
    async (route) => {
      if (route.request().method() === 'PUT') {
        enabledStationIds = JSON.parse(
          route.request().postData() ?? '{}',
        ).station_ids
      }
      await json(route, {
        exercise_id: 'exercise-1',
        variant_id: 'variant-press',
        enabled_stations: stations.filter((station) =>
          enabledStationIds.includes(station.station_id),
        ),
        eligible_stations: stations,
      })
    },
  )
  await page.route('**/api/exercises/exercise-1/variants', (route) =>
    json(route, [
      {
        id: 'variant-press',
        exercise_id: 'exercise-1',
        name: 'Machine Press',
        status: 'active',
        requires_station: true,
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
        repetition_kind: 'REPS',
      },
    ]),
  )
  await page.route('**/api/exercises', (route) =>
    json(route, [
      {
        id: 'exercise-1',
        name: 'Chest Press',
        status: 'active',
        variant_count: 1,
      },
    ]),
  )

  await page.goto('/')
  await page.getByLabel('Login').fill('main')
  await page.getByLabel('Password', { exact: true }).fill('test-api-key')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('button', { name: 'Configurator' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page
    .locator('pb-side-menu[mode="configurator"]')
    .getByRole('button', { name: 'Exercises' })
    .click()
  await page.getByRole('button', { name: 'Chest Press' }).click()
  await page.getByRole('button', { name: 'Machine Press' }).click()

  const variantScreen = page.getByRole('region', { name: 'Variant editor' })
  await expect(variantScreen).toContainText('1 enabled')
  await variantScreen.getByRole('button', { name: 'Edit' }).click()
  const picker = page.getByRole('dialog', { name: 'Compatible Stations' })
  await picker.getByRole('checkbox', { name: /Selector Press/u }).click()
  await expect(picker).toContainText('2 selected')
  await picker.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(variantScreen).toContainText('2 enabled')
  await expect(variantScreen).toContainText('Chest Press Rack')
  await expect(variantScreen).toContainText('Selector Press')

  await variantScreen.getByRole('button', { name: 'Edit' }).click()
  await picker.getByRole('checkbox', { name: /Chest Press Rack/u }).click()
  await expect(picker).toContainText('1 selected')
  await picker.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(variantScreen).toContainText('1 enabled')
  await expect(variantScreen).not.toContainText('Chest Press Rack')
  await expect(variantScreen).toContainText('Selector Press')
})
