// API stubs shared by the happy-path smoke test and the fixture preview.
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

const firstNumber = (...values) =>
  values.find((value) => typeof value === 'number') ?? null

const normalizeCompletedSets = (payloadExercise) => {
  const completedSets = payloadExercise?.completed_sets ?? []
  return completedSets.map((set) => ({
    set_index: set.set_index,
    set_side: set.set_side,
    load_value: set.load_value ?? null,
    load_value_per_side: set.load_value_per_side ?? null,
    repetition_kind: set.repetition_kind ?? null,
    repetition_value: firstNumber(set.repetition_value, set.reps),
    reps: firstNumber(set.reps, set.repetition_value),
  }))
}

const nextSuggestedSet = (payloadExercise, option) => {
  const completedSets = payloadExercise?.completed_sets ?? []
  const trackingMode =
    payloadExercise?.set_tracking_mode ??
    option.set_tracking_mode ??
    'BILATERAL'

  if (option.id === DEADLIFT_MIDDLE_OPTION.id && completedSets.length === 0) {
    return {
      set_index: 1,
      set_side: 'BILATERAL',
      suggested_load_input_kg: option.suggested_start_load_kg,
      suggested_load_total_kg: option.suggested_start_load_kg,
      repetition_kind: 'REPS',
      repetition_value: null,
      basis: 'NONE',
      explanation:
        'No history at this station. Start at its configured load of 60 kg.',
      alternative: null,
      other_station_hint: {
        station_name: 'West Training Platform',
        load_input_kg: 80,
        load_total_kg: 80,
        repetition_value: 8,
        completed_at: STARTED_AT,
      },
    }
  }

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

export {
  TRAINING_PLANS as trainingPlans,
  GYMS as gyms,
  PLAN_OPTIONS as planOptions,
  DEADLIFT_MIDDLE_OPTION as deadliftMiddleOption,
  DEADLIFT_MIDDLE_OPTION_KEY as deadliftMiddleOptionKey,
  STARTED_AT as startedAt,
  COMPLETED_AT as completedAt,
  buildStartWorkoutPayload,
  buildWorkoutResponse,
  commandCursorResponse,
  commandOptionResponse,
  commandSetResponse,
}
