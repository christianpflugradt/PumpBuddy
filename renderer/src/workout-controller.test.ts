import {
  createActiveWorkoutApiFixture,
  requireFixtureValue,
} from '../test-support/fixtures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentUtcOffsetMinutes } from './strava-share-controller'
import { createApp } from './workout-controller'
import type { AppState } from './workout-types'
import { registerPbAppRoot } from './pb-app-root'
import {
  createTrainingPlan,
  createExercise,
  createGym,
  createLoadProfile,
  deleteGym,
  deleteLoadProfile,
  loadConfiguratorExerciseVariantCompatibilities,
  reconcileConfiguratorExerciseVariantCompatibilities,
  reconcileConfiguratorStationCompatibilities,
  loadConfiguratorStations,
  loadConfiguratorStationCompatibilities,
  loadConfiguratorExerciseVariants,
  loadExerciseSummaries,
  loadActiveWorkout,
  loadGymDetail,
  loadGymSummaries,
  loadLoadProfileDetail,
  loadLoadProfileSummaries,
  loadStationDetail,
  loadStartScreenData,
  loadTrainingPlanDetail,
  loadTrainingPlanSummaries,
  loadWorkoutDetail,
  loadWorkoutExercisesPerformance,
  loadWorkoutHistory,
  loadWorkoutProgress,
  updateLoadProfile,
  updateConfiguratorExerciseVariant,
  updateConfiguratorStation,
  updateExercise,
  updateGym,
} from './workout-api'
import type {
  ActiveWorkoutResponse,
  GymDetailResponse,
  WorkoutHistorySummary,
  GymStationDetailResponse,
  TrainingPlanDetailResponse,
  TrainingPlanExerciseVariantDetail,
  TrainingPlanExerciseVariantsResponse,
} from './workout-contract'
import type { FetchJson } from './workout-api'
import { RequestError } from './workout-api'

const createOrchestratorSpies = () => ({
  bootstrapStartScreen: vi.fn(async () => {}),
  startWorkout: vi.fn(async () => {}),
  cancelWorkout: vi.fn(async () => {}),
  completeWorkout: vi.fn(async () => {}),
  finishWorkout: vi.fn(async () => {}),
  persistActiveSet: vi.fn(async () => {}),
  persistDeleteLatestSet: vi.fn(async () => {}),
  persistNextExerciseTransition: vi.fn(async () => true),
  persistPreviousExerciseTransition: vi.fn(async () => true),
  persistPostponeExercise: vi.fn(async () => {}),
  persistSkipTransition: vi.fn(async () => false),
  selectFallbackOption: vi.fn(() => {}),
  persistFallbackSelection: vi.fn(async () => {}),
})

let orchestratorSpies = createOrchestratorSpies()

vi.mock('./workflow-orchestrator', async () => {
  const actual = await vi.importActual<
    typeof import('./workflow-orchestrator')
  >('./workflow-orchestrator')
  return {
    createWorkflowOrchestrator: vi.fn((deps) => {
      const actualOrchestrator = actual.createWorkflowOrchestrator(deps)
      orchestratorSpies = {
        ...createOrchestratorSpies(),
        bootstrapStartScreen: vi.fn(actualOrchestrator.bootstrapStartScreen),
        persistPostponeExercise: vi.fn(
          actualOrchestrator.persistPostponeExercise,
        ),
      }
      return orchestratorSpies
    }),
  }
})

vi.mock('./workout-api', async () => {
  const actual =
    await vi.importActual<typeof import('./workout-api')>('./workout-api')
  return {
    ...actual,
    createTrainingPlan: vi.fn(),
    createExercise: vi.fn(),
    createGym: vi.fn(),
    loadActiveWorkout: vi.fn(),
    createLoadProfile: vi.fn(),
    deleteLoadProfile: vi.fn(),
    deleteGym: vi.fn(),
    loadConfiguratorExerciseVariantCompatibilities: vi.fn(),
    reconcileConfiguratorExerciseVariantCompatibilities: vi.fn(),
    reconcileConfiguratorStationCompatibilities: vi.fn(),
    loadGymDetail: vi.fn(),
    loadConfiguratorStations: vi.fn(),
    loadConfiguratorStationCompatibilities: vi.fn(),
    loadConfiguratorExerciseVariants: vi.fn(),
    loadExerciseSummaries: vi.fn(),
    loadGymSummaries: vi.fn(),
    loadLoadProfileDetail: vi.fn(),
    loadLoadProfileSummaries: vi.fn(),
    loadStationDetail: vi.fn(),
    loadStartScreenData: vi.fn(),
    loadTrainingPlanDetail: vi.fn(),
    loadTrainingPlanSummaries: vi.fn(),
    loadWorkoutDetail: vi.fn(),
    loadWorkoutExercisesPerformance: vi.fn(),
    loadWorkoutHistory: vi.fn(),
    loadWorkoutProgress: vi.fn(),
    updateLoadProfile: vi.fn(),
    updateConfiguratorExerciseVariant: vi.fn(),
    updateConfiguratorStation: vi.fn(),
    updateExercise: vi.fn(),
    updateGym: vi.fn(),
  }
})

const createTrainingPlanMock = vi.mocked(createTrainingPlan)
const createExerciseMock = vi.mocked(createExercise)
const createLoadProfileMock = vi.mocked(createLoadProfile)
const createGymMock = vi.mocked(createGym)
const deleteLoadProfileMock = vi.mocked(deleteLoadProfile)
const deleteGymMock = vi.mocked(deleteGym)
const loadConfiguratorExerciseVariantCompatibilitiesMock = vi.mocked(
  loadConfiguratorExerciseVariantCompatibilities,
)
const reconcileConfiguratorExerciseVariantCompatibilitiesMock = vi.mocked(
  reconcileConfiguratorExerciseVariantCompatibilities,
)
const reconcileConfiguratorStationCompatibilitiesMock = vi.mocked(
  reconcileConfiguratorStationCompatibilities,
)
const loadActiveWorkoutMock = vi.mocked(loadActiveWorkout)
const loadGymDetailMock = vi.mocked(loadGymDetail)
const loadConfiguratorStationsMock = vi.mocked(loadConfiguratorStations)
const loadConfiguratorStationCompatibilitiesMock = vi.mocked(
  loadConfiguratorStationCompatibilities,
)
const loadConfiguratorExerciseVariantsMock = vi.mocked(
  loadConfiguratorExerciseVariants,
)
const loadExerciseSummariesMock = vi.mocked(loadExerciseSummaries)
const loadGymSummariesMock = vi.mocked(loadGymSummaries)
const loadLoadProfileDetailMock = vi.mocked(loadLoadProfileDetail)
const loadLoadProfileSummariesMock = vi.mocked(loadLoadProfileSummaries)
const loadStationDetailMock = vi.mocked(loadStationDetail)
const loadStartScreenDataMock = vi.mocked(loadStartScreenData)
const loadTrainingPlanDetailMock = vi.mocked(loadTrainingPlanDetail)
const loadTrainingPlanSummariesMock = vi.mocked(loadTrainingPlanSummaries)
const loadWorkoutDetailMock = vi.mocked(loadWorkoutDetail)
const loadWorkoutExercisesPerformanceMock = vi.mocked(
  loadWorkoutExercisesPerformance,
)
const loadWorkoutHistoryMock = vi.mocked(loadWorkoutHistory)
const loadWorkoutProgressMock = vi.mocked(loadWorkoutProgress)
const updateLoadProfileMock = vi.mocked(updateLoadProfile)
const updateConfiguratorExerciseVariantMock = vi.mocked(
  updateConfiguratorExerciseVariant,
)
const updateConfiguratorStationMock = vi.mocked(updateConfiguratorStation)
const updateExerciseMock = vi.mocked(updateExercise)
const updateGymMock = vi.mocked(updateGym)
let fetchMock: ReturnType<typeof vi.fn>

// Let pending promise chains drain without advancing the fake clock.
const realSetImmediate = globalThis.setImmediate
const flush = (): Promise<void> =>
  new Promise((resolve) => realSetImmediate(resolve))

const dispatchInput = (
  app: HTMLElement,
  action: string,
  value: string,
): void => {
  app.dispatchEvent(
    new CustomEvent('pb-ui-input', { detail: { action, value } }),
  )
}

const dispatchAction = (app: HTMLElement, action: string): void => {
  app.dispatchEvent(new CustomEvent('pb-ui-action', { detail: { action } }))
}

const dispatchActionWithDetail = (
  app: HTMLElement,
  detail: Record<string, unknown>,
): void => {
  app.dispatchEvent(
    new CustomEvent('pb-ui-action', {
      detail,
      cancelable: true,
    }),
  )
}

const dispatchSideMenuAction = (app: HTMLElement, action: string): void => {
  const menu = document.createElement('pb-side-menu')
  app.append(menu)
  menu.dispatchEvent(
    new CustomEvent('pb-ui-action', {
      bubbles: true,
      composed: true,
      detail: { action },
    }),
  )
  menu.remove()
}

const createGymDetail = (): GymDetailResponse => ({
  status: 'active',
  id: 'gym-1',
  name: 'Downtown',
  station_count: 2,
  last_visited_at: null,
  stations: [
    {
      id: 'station-1',
      name: 'Rack',
      load_profile_name: 'Barbell',
      suitable_variant_count: 4,
    },
    {
      id: 'station-2',
      name: 'Platform',
      load_profile_name: 'Olympic',
      suitable_variant_count: 2,
    },
  ],
  exercise_groups: [
    {
      exercise_id: 'exercise-1',
      exercise_name: 'Pushup',
      variants: [
        {
          variant_id: 'variant-stationless',
          variant_name: 'Pushup',
          requires_station: false,
          station_availability: 'STATIONLESS',
          repetition_kind: 'REPS',
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          station_options: [],
        },
      ],
    },
    {
      exercise_id: 'exercise-2',
      exercise_name: 'Squat',
      variants: [
        {
          variant_id: 'variant-one',
          variant_name: 'Box Squat',
          requires_station: true,
          station_availability: 'SINGLE_STATION',
          repetition_kind: 'REPS',
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          station_options: [{ station_id: 'station-1', station_name: 'Rack' }],
        },
        {
          variant_id: 'variant-multi',
          variant_name: 'Back Squat',
          requires_station: true,
          station_availability: 'MULTI_STATION',
          repetition_kind: 'REPS',
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          station_options: [
            { station_id: 'station-1', station_name: 'Rack' },
            { station_id: 'station-2', station_name: 'Platform' },
          ],
        },
      ],
    },
  ],
})

const createStationDetail = (
  stationId = 'station-1',
): GymStationDetailResponse => ({
  gym_id: 'gym-1',
  gym_name: 'Downtown',
  station_id: stationId,
  station_name: stationId === 'station-2' ? 'Platform' : 'Rack',
  load_profile: {
    id: 'profile-1',
    name: stationId === 'station-2' ? 'Olympic' : 'Barbell',
    weight_unit: 'KG',
    definition_kind: 'fixed_list',
    possible_loads_kg: [20, 22.5, 25],
  },
  suitable_variant_groups: [
    {
      exercise_id: 'exercise-2',
      exercise_name: 'Squat',
      variants: [
        {
          variant_id: 'variant-one',
          variant_name: 'Box Squat',
          repetition_kind: 'REPS',
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
        },
        {
          variant_id: 'variant-multi',
          variant_name: 'Back Squat',
          repetition_kind: 'REPS',
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
        },
      ],
    },
  ],
})

const createTrainingPlanDetail = (
  overrides: Partial<TrainingPlanDetailResponse> = {},
): TrainingPlanDetailResponse => ({
  id: 'plan-1',
  name: 'Leg Day',
  selected_version_number: 1,
  versions: [{ version_number: 1, is_current: true }],
  selected_gym_id: null,
  is_executable: null,
  execution_status: null,
  execution_summary: null,
  exercises: [
    {
      default_guidance: { rep_min: null, rep_max: null, target_sets: null },
      training_plan_exercise_id: 'exercise-1',
      exercise_name: 'Squat',
      exercise_position: 1,
      configured_variant_count: 2,
      executable_variant_count: null,
      execution_status: null,
      variants: [],
    },
  ],
  ...overrides,
})

const createTrainingPlanExerciseVariant = (
  overrides: Partial<TrainingPlanExerciseVariantDetail> = {},
): TrainingPlanExerciseVariantDetail => ({
  id: 'tpv-1',
  training_plan_exercise_id: 'exercise-1',
  variant_id: 'variant-1',
  variant_name: 'Back Squat',
  requires_station: true,
  rep_min: 8,
  rep_max: 12,
  target_sets: 3,
  repetition_kind: 'REPS',
  load_input_mode: 'TOTAL',
  set_tracking_mode: 'BILATERAL',
  availability: null,
  compatible_stations: [],
  guidance_override: null,
  effective_guidance: { rep_min: null, rep_max: null, target_sets: null },
  ...overrides,
})

const getFixtureExercise = (app: { state?: AppState }, index = 0) =>
  requireFixtureValue(
    requireFixtureValue(app.state?.workoutPlan).exercises[index],
  )

const createSecsModeActiveWorkout = (
  currentExercisePosition: number,
): ActiveWorkoutResponse => ({
  workout: {
    id: 'active-1',
    training_plan_id: 'plan-1',
    training_plan_name: 'Leg Day',
    gym_id: 'gym-1',
    gym_name: 'Downtown',
    started_at: '2026-04-03T10:00:00.000Z',
    updated_at: '2026-04-03T10:00:00.000Z',
    current_exercise_position: currentExercisePosition,
    total_exercise_count: 2,
    exercises: [
      {
        training_plan_exercise_id: 'tpe-1',
        position: 1,
        exercise_name: 'Split Squat',
        selected_training_plan_exercise_variant_id: 'opt-secs-unilateral',
        selected_variant_id: 'variant-secs-unilateral',
        selected_variant_name: 'Timed Split Squat',
        load_input_mode: 'PER_SIDE',
        set_tracking_mode: 'UNILATERAL',
        selected_station_id: 'station-1',
        selected_station_name: 'Rack 1',
        skipped_at: null,
        completed_sets: [
          {
            set_index: 1,
            set_side: 'LEFT',
            load_value: 30,
            load_value_per_side: 15,
            repetition_value: 20,
          },
        ],
        suggested_set: {
          set_index: 1,
          set_side: 'RIGHT',
          load_value: 30,
          suggested_load_input_kg: 15,
          suggested_load_total_kg: 30,
          repetition_value: 25,
        },
      },
      {
        training_plan_exercise_id: 'tpe-2',
        position: 2,
        exercise_name: 'Hollow Hold',
        selected_training_plan_exercise_variant_id: 'opt-secs-stationless',
        selected_variant_id: 'variant-secs-stationless',
        selected_variant_name: 'Timed Hold',
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
        selected_station_id: null,
        selected_station_name: null,
        skipped_at: null,
        completed_sets: [],
        suggested_set: {
          set_index: 1,
          set_side: 'BILATERAL',
          load_value: null,
          suggested_load_input_kg: null,
          suggested_load_total_kg: null,
          repetition_value: 45,
        },
      },
    ],
  },
})

const secsTrainingPlanOptions: TrainingPlanExerciseVariantsResponse = {
  training_plan_id: 'plan-1',
  gym_id: 'gym-1',
  exercise_variants: [
    {
      id: 'opt-secs-unilateral',
      training_plan_exercise_id: 'tpe-1',
      exercise_name: 'Split Squat',
      exercise_position: 1,
      variant_id: 'variant-secs-unilateral',
      variant_name: 'Timed Split Squat',
      repetition_kind: 'SECS',
      station_id: 'station-1',
      station_name: 'Rack 1',
      station_profile_loads_kg: [10, 15, 20],
      suggested_start_load_kg: 15,
      load_input_mode: 'PER_SIDE',
    },
    {
      id: 'opt-secs-stationless',
      training_plan_exercise_id: 'tpe-2',
      exercise_name: 'Hollow Hold',
      exercise_position: 2,
      variant_id: 'variant-secs-stationless',
      variant_name: 'Timed Hold',
      repetition_kind: 'SECS',
      station_id: null,
      station_name: 'Bodyweight',
      station_profile_loads_kg: [],
      suggested_start_load_kg: null,
      load_input_mode: 'TOTAL',
    },
  ],
}

describe('workout-controller (createApp)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    orchestratorSpies = createOrchestratorSpies()
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        authenticated: true,
        user: {
          id: 'test-user',
          display_name: 'Patched Name',
          max_load_kg: 200,
          favorite_gym_id: 'gym-1',
        },
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    loadActiveWorkoutMock.mockResolvedValue(null)
    loadStartScreenDataMock.mockResolvedValue({
      trainingPlans: [
        { id: 'plan-1', name: 'Leg Day', exercise_count: 3 },
        { id: 'plan-2', name: 'Upper Body', exercise_count: 4 },
      ],
      gyms: [
        { id: 'gym-1', name: 'Downtown' },
        { id: 'gym-2', name: 'North' },
      ],
    })
    loadWorkoutHistoryMock.mockResolvedValue([])
    loadWorkoutProgressMock.mockResolvedValue({ workouts: [] })
    loadWorkoutExercisesPerformanceMock.mockResolvedValue({ groups: [] })
    createLoadProfileMock.mockResolvedValue({
      id: 'created-profile',
      name: 'Created Draft',
      status: 'new',
      definition_kind: 'fixed_list',
      weight_unit: 'KG',
      station_count: 0,
    })
    deleteLoadProfileMock.mockResolvedValue()
    createGymMock.mockResolvedValue({
      id: 'created-gym',
      name: 'Created Gym',
      status: 'new',
    })
    createExerciseMock.mockResolvedValue({
      id: 'created-exercise',
      name: 'Created Exercise',
      status: 'new',
      variant_count: 0,
    })
    deleteGymMock.mockResolvedValue()
    loadGymSummariesMock.mockResolvedValue([])
    loadConfiguratorStationsMock.mockResolvedValue([])
    loadConfiguratorExerciseVariantCompatibilitiesMock.mockResolvedValue({
      exercise_id: 'exercise-1',
      variant_id: 'variant-1',
      enabled_stations: [],
      eligible_stations: [],
    })
    loadConfiguratorExerciseVariantsMock.mockResolvedValue([])
    loadConfiguratorStationCompatibilitiesMock.mockResolvedValue({
      gym_id: 'gym-1',
      station_id: 'station-1',
      enabled_variants: [],
      eligible_variants: [],
    })
    loadExerciseSummariesMock.mockResolvedValue([])
    loadLoadProfileDetailMock.mockResolvedValue({
      id: 'profile-1',
      name: 'Alpha Draft',
      status: 'new',
      weight_unit: 'KG',
      station_count: 0,
      definition: {
        kind: 'fixed_list',
        values: [20, 25],
      },
      possible_loads_kg: [20, 25],
    })
    loadGymDetailMock.mockResolvedValue(createGymDetail())
    loadTrainingPlanSummariesMock.mockResolvedValue([])
    loadTrainingPlanDetailMock.mockResolvedValue(createTrainingPlanDetail())
    createTrainingPlanMock.mockResolvedValue({
      training_plan_id: 'created-plan',
      version_number: 1,
      created_new_version: false,
    })
    loadStationDetailMock.mockImplementation(
      async (_fetchJson, _gymId, stationId) => createStationDetail(stationId),
    )
    updateLoadProfileMock.mockResolvedValue({
      id: 'profile-1',
      name: 'Alpha Draft Updated',
      status: 'new',
      definition_kind: 'formula',
      weight_unit: 'LBS',
      station_count: 0,
    })
    updateExerciseMock.mockResolvedValue({
      id: 'created-exercise',
      name: 'Renamed Exercise',
      status: 'new',
      variant_count: 0,
    })
    updateGymMock.mockResolvedValue({
      id: 'gym-1',
      name: 'Downtown Renamed',
      status: 'active',
    })
    loadWorkoutDetailMock.mockResolvedValue({
      id: 'workout-1',
      hero: {
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        duration_minutes: 45,
        gym_name: 'Downtown',
      },
      completion_stats: {
        exercise_count: 4,
        completed_set_count: 12,
        average_duration_minutes: 44,
        workout_progress: 0.1,
        workout_progress_status: 'AVAILABLE',
      },
      exercises: [],
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('updates start screen selections through input events', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchInput(app, 'select-training-plan', 'plan-2')
    expect(app.state?.startScreen.selectedTrainingPlanId).toBe('plan-2')

    dispatchInput(app, 'select-gym', 'gym-2')
    expect(app.state?.startScreen.selectedGymId).toBe('gym-2')

    dispatchInput(app, 'select-workout-mode', 'free-mode')
    expect(app.state?.startScreen.selectedWorkoutMode).toBe('free-mode')
  })

  // @verifies REQ-1129
  it('opens the settings after the Strava callback redirect', async () => {
    window.history.replaceState(null, '', '/?strava=connected')
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')
    await flush()

    expect(app.state?.viewState.screen).toBe('settings')
    window.history.replaceState(null, '', '/')
  })

  // @verifies REQ-1137
  it('shares a workout on Strava through the share action', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const activeWorkoutApi = createActiveWorkoutApiFixture()
    vi.mocked(activeWorkoutApi.shareWorkoutOnStrava).mockResolvedValueOnce({
      status: 'SHARED',
      strava_activity_id: 1,
    })
    createApp(app, vi.fn(), activeWorkoutApi, () => 'now')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'share-on-strava',
      payload: { workoutId: 'w1' },
    })
    await flush()

    expect(activeWorkoutApi.shareWorkoutOnStrava).toHaveBeenCalledWith('w1', {
      utc_offset_minutes: currentUtcOffsetMinutes(),
    })
  })

  it('preselects favorite gym on start screen when favorite is available', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-1',
      displayName: 'Casey',
      favoriteGymId: 'gym-2',
    })

    await flush()

    expect(app.state?.startScreen.selectedGymId).toBe('gym-2')
  })

  it('falls back to first gym when favorite gym is unavailable', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-1',
      displayName: 'Casey',
      favoriteGymId: 'gym-9',
    })

    await flush()

    expect(app.state?.startScreen.selectedGymId).toBe('gym-1')
  })

  it('dispatches start-workout to orchestrator', async () => {
    const app = document.createElement('pb-app-root')

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchAction(app, 'start-workout')

    expect(orchestratorSpies.startWorkout).toHaveBeenCalledTimes(1)
  })

  it('switches between workout, progress, exercises, training plans, gyms, history, settings, and about views from side-menu navigation actions', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'start' })

    dispatchAction(app, 'navigate-settings')
    expect(app.state?.viewState).toEqual({ screen: 'settings' })

    dispatchAction(app, 'navigate-progress')
    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'progress' })
    expect(loadWorkoutProgressMock).toHaveBeenCalledTimes(1)

    dispatchAction(app, 'navigate-exercises')
    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'exercises' })
    expect(loadWorkoutExercisesPerformanceMock).toHaveBeenCalledTimes(1)

    dispatchAction(app, 'navigate-training-plans')
    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'training-plans' })
    expect(loadTrainingPlanSummariesMock).toHaveBeenCalledTimes(1)

    dispatchAction(app, 'navigate-gyms')
    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'gyms' })
    expect(loadGymSummariesMock).toHaveBeenCalledTimes(1)

    dispatchAction(app, 'navigate-history')
    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'history' })
    expect(loadWorkoutHistoryMock).toHaveBeenCalledTimes(1)

    dispatchAction(app, 'navigate-about')
    expect(app.state?.viewState).toEqual({ screen: 'about' })

    dispatchAction(app, 'navigate-workout')
    expect(app.state?.viewState).toEqual({ screen: 'start' })

    dispatchAction(app, 'navigate-about')
    expect(app.state?.viewState).toEqual({ screen: 'about' })

    dispatchAction(app, 'navigate-settings')
    expect(app.state?.viewState).toEqual({ screen: 'settings' })

    // @verifies REQ-1153
    dispatchAction(app, 'navigate-strava-exercise-mapping')
    expect(app.state?.viewState).toEqual({ screen: 'strava-exercise-mapping' })

    dispatchAction(app, 'navigate-strava-exercise-mapping')
    expect(app.state?.viewState).toEqual({ screen: 'strava-exercise-mapping' })

    dispatchAction(app, 'navigate-settings')
    expect(app.state?.viewState).toEqual({ screen: 'settings' })
  })

  it('switches into configurator mode from navigation and back to workout browsing', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState | null
    }
    document.body.append(app)

    loadLoadProfileSummariesMock.mockResolvedValue([
      {
        id: 'profile-1',
        name: 'Barbell',
        status: 'active',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 2,
      },
    ])
    loadGymSummariesMock.mockResolvedValue([
      { id: 'gym-1', name: 'Downtown', status: 'inactive' },
    ])
    loadConfiguratorStationsMock.mockResolvedValue([
      {
        id: 'station-1',
        gym_id: 'gym-1',
        name: 'Rack',
        status: 'new',
        load_profile: { id: 'profile-1', name: 'Barbell', status: 'active' },
      },
    ])
    loadExerciseSummariesMock.mockResolvedValue([
      { id: 'exercise-1', name: 'Squat', status: 'active', variant_count: 2 },
    ])
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-overview')
    expect(app.state?.viewState).toEqual({ screen: 'configurator-overview' })
    await flush()
    await flush()
    expect(loadLoadProfileSummariesMock).toHaveBeenCalledTimes(1)
    expect(loadGymSummariesMock).toHaveBeenCalledTimes(1)
    expect(loadConfiguratorStationsMock).toHaveBeenCalledWith(
      expect.any(Function),
      'gym-1',
    )
    expect(loadExerciseSummariesMock).toHaveBeenCalledTimes(1)
    expect(loadTrainingPlanSummariesMock).toHaveBeenCalledTimes(1)
    expect(app.state?.configuratorOverviewScreen?.counts).toEqual({
      loadProfiles: 1,
      gyms: 1,
      stations: 1,
      exercises: 1,
      exerciseVariants: 2,
      trainingPlans: 0,
    })

    dispatchSideMenuAction(app, 'navigate-workout')
    expect(app.state?.viewState).toEqual({ screen: 'start' })
  })

  it('navigates from the configurator list into create and existing detail routes without leaving configurator mode', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)

    loadLoadProfileSummariesMock.mockResolvedValue([
      {
        id: 'profile-1',
        name: 'Alpha Draft',
        status: 'new',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 0,
      },
    ])

    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-load-profiles')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profiles',
    })

    dispatchAction(app, 'start-configurator-load-profile-create')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profile-detail',
      loadProfileId: null,
    })

    dispatchAction(app, 'navigate-back-from-configurator-load-profile-detail')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profiles',
    })

    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-load-profile-detail',
      payload: { loadProfileId: 'profile-1' },
    })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profile-detail',
      loadProfileId: 'profile-1',
    })
    expect(loadLoadProfileDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'profile-1',
    )
  })

  it('guards a meaningful Configurator draft until it is discarded', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-load-profiles')
    dispatchAction(app, 'start-configurator-load-profile-create')
    dispatchActionWithDetail(app, {
      action: 'configurator-draft-state-changed',
      payload: {
        source: 'configurator-load-profile-detail',
        isDirty: true,
      },
    })

    dispatchAction(app, 'navigate-back-from-configurator-load-profile-detail')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profile-detail',
      loadProfileId: null,
    })
    expect(app.state?.configuratorExitGuard).toEqual({
      source: 'configurator-load-profile-detail',
    })

    dispatchAction(app, 'continue-configurator-draft-editing')
    expect(app.state?.configuratorExitGuard).toBeNull()
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profile-detail',
      loadProfileId: null,
    })

    dispatchAction(app, 'navigate-back-from-configurator-load-profile-detail')
    dispatchAction(app, 'discard-configurator-draft')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profiles',
    })
  })

  it('allows a clean or reverted Configurator draft to exit immediately', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-load-profiles')
    dispatchAction(app, 'start-configurator-load-profile-create')
    dispatchActionWithDetail(app, {
      action: 'configurator-draft-state-changed',
      payload: {
        source: 'configurator-load-profile-detail',
        isDirty: true,
      },
    })
    dispatchActionWithDetail(app, {
      action: 'configurator-draft-state-changed',
      payload: {
        source: 'configurator-load-profile-detail',
        isDirty: false,
      },
    })

    dispatchAction(app, 'navigate-back-from-configurator-load-profile-detail')
    expect(app.state?.configuratorExitGuard).toBeNull()
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profiles',
    })
  })

  it('guards Exercise, Gym, and Training Plan creation drafts until each is continued or discarded', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    createApp(app)
    await flush()

    for (const flow of [
      {
        navigate: 'navigate-configurator-exercises',
        start: 'start-configurator-exercise-create',
        source: 'configurator-exercise-detail',
        back: 'navigate-back-from-configurator-exercise-detail',
        editor: { screen: 'configurator-exercise-detail', exerciseId: null },
        destination: { screen: 'configurator-exercises' },
      },
      {
        navigate: 'navigate-configurator-gyms',
        start: 'start-configurator-gym-create',
        source: 'configurator-gym-detail',
        back: 'navigate-back-from-configurator-gym-detail',
        editor: { screen: 'configurator-gym-detail', gymId: null },
        destination: { screen: 'configurator-gyms' },
      },
      {
        navigate: 'navigate-configurator-training-plans',
        start: 'start-configurator-training-plan-create',
        source: 'configurator-training-plan-create',
        back: 'navigate-back-from-configurator-training-plan-create',
        editor: { screen: 'configurator-training-plans' },
        destination: { screen: 'configurator-training-plans' },
      },
    ] as const) {
      dispatchSideMenuAction(app, flow.navigate)
      dispatchAction(app, flow.start)
      dispatchActionWithDetail(app, {
        action: 'configurator-draft-state-changed',
        payload: { source: flow.source, isDirty: true },
      })
      dispatchAction(app, flow.back)
      expect(app.state?.viewState).toEqual(flow.editor)
      expect(app.state?.configuratorExitGuard).toEqual({ source: flow.source })

      dispatchAction(app, 'continue-configurator-draft-editing')
      expect(app.state?.viewState).toEqual(flow.editor)
      expect(app.state?.configuratorExitGuard).toBeNull()

      dispatchAction(app, flow.back)
      dispatchAction(app, 'discard-configurator-draft')
      expect(app.state?.viewState).toEqual(flow.destination)
    }
  })

  it('returns from a Variant-compatible Station to that Variant without retaining the origin for later Gym visits', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    loadExerciseSummariesMock.mockResolvedValue([
      { id: 'exercise-1', name: 'Squat', status: 'active', variant_count: 1 },
    ])
    loadConfiguratorExerciseVariantsMock.mockResolvedValue([
      {
        id: 'variant-1',
        exercise_id: 'exercise-1',
        name: 'Back Squat',
        status: 'active',
        requires_station: true,
        load_input_mode: 'TOTAL',
        set_tracking_mode: 'BILATERAL',
        repetition_kind: 'REPS',
      },
    ])
    loadGymSummariesMock.mockResolvedValue([
      { id: 'gym-1', name: 'Downtown', status: 'active' },
    ])
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-exercises')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-exercise-detail',
      payload: { exerciseId: 'exercise-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-exercise-variant-detail',
      payload: { exerciseId: 'exercise-1', variantId: 'variant-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-exercise-variant-compatible-station',
      payload: { gymId: 'gym-1', stationId: 'station-1' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'configurator-station-detail',
      gymId: 'gym-1',
      stationId: 'station-1',
      returnExerciseId: 'exercise-1',
      returnVariantId: 'variant-1',
    })

    dispatchActionWithDetail(app, {
      action: 'configurator-draft-state-changed',
      payload: { source: 'configurator-station-detail', isDirty: true },
    })
    dispatchAction(app, 'navigate-back-from-configurator-station-detail')
    expect(app.state?.configuratorExitGuard).toEqual({
      source: 'configurator-station-detail',
    })

    dispatchAction(app, 'discard-configurator-draft')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-exercise-variant-detail',
      exerciseId: 'exercise-1',
      variantId: 'variant-1',
    })
    expect(
      loadConfiguratorExerciseVariantCompatibilitiesMock,
    ).toHaveBeenLastCalledWith(expect.any(Function), 'exercise-1', 'variant-1')

    dispatchAction(
      app,
      'navigate-back-from-configurator-exercise-variant-detail',
    )
    dispatchSideMenuAction(app, 'navigate-configurator-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    dispatchActionWithDetail(app, {
      action: 'open-configurator-station-detail',
      payload: { stationId: 'station-1' },
    })
    dispatchAction(app, 'navigate-back-from-configurator-station-detail')

    expect(app.state?.viewState).toEqual({
      screen: 'configurator-gym-detail',
      gymId: 'gym-1',
    })
  })

  it('keeps a successfully created training plan in the Configurator detail flow', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)

    createApp(app)
    await flush()
    dispatchSideMenuAction(app, 'navigate-configurator-training-plans')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-training-plans',
    })

    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-training-plan',
      payload: {
        request: {
          name: 'Created Plan',
          exercises: [
            {
              exercise_id: 'exercise-1',
              allowed_variant_ids: ['variant-1'],
            },
          ],
        },
      },
      respond,
    })
    await flush()

    expect(createTrainingPlanMock).toHaveBeenCalledWith({
      name: 'Created Plan',
      exercises: [
        {
          exercise_id: 'exercise-1',
          allowed_variant_ids: ['variant-1'],
        },
      ],
    })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-training-plan-detail',
      trainingPlanId: 'created-plan',
    })
    expect(respond).toHaveBeenCalledWith({ ok: true })
    expect(loadTrainingPlanDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'created-plan',
      null,
      1,
    )

    dispatchAction(app, 'navigate-back-from-configurator-training-plan-detail')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-training-plans',
    })
  })

  it('navigates through the configurator Gym list and only opens visible Gym routes', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    loadGymSummariesMock.mockResolvedValue([
      { id: 'gym-1', name: 'Downtown', status: 'new' },
    ])
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-gyms')
    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'configurator-gyms' })
    expect(loadGymSummariesMock).toHaveBeenCalled()

    dispatchAction(app, 'start-configurator-gym-create')
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-gym-detail',
      gymId: null,
    })
    dispatchAction(app, 'navigate-back-from-configurator-gym-detail')
    dispatchActionWithDetail(app, {
      action: 'open-configurator-gym-detail',
      payload: { gymId: 'unknown' },
    })
    expect(app.state?.viewState).toEqual({ screen: 'configurator-gyms' })
    dispatchActionWithDetail(app, {
      action: 'open-configurator-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-gym-detail',
      gymId: 'gym-1',
    })
  })

  it('saves, refreshes, and deletes Draft Gyms from the configurator', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    loadGymSummariesMock.mockResolvedValue([
      { id: 'gym-1', name: 'Downtown', status: 'new' },
    ])
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-gyms')
    await flush()
    dispatchAction(app, 'start-configurator-gym-create')
    const createRespond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-gym',
      payload: {
        mode: 'create',
        gymId: null,
        request: { name: 'Created Gym' },
      },
      respond: createRespond,
    })
    await flush()

    expect(createGymMock).toHaveBeenCalledWith({ name: 'Created Gym' })
    expect(createRespond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-gym-detail',
      gymId: 'created-gym',
    })
    expect(loadGymDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'created-gym',
    )
    expect(loadConfiguratorStationsMock).toHaveBeenCalledWith(
      expect.any(Function),
      'created-gym',
    )

    dispatchActionWithDetail(app, {
      action: 'open-configurator-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()
    const updateRespond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-gym',
      payload: {
        mode: 'edit',
        gymId: 'gym-1',
        request: { name: 'Downtown Renamed' },
      },
      respond: updateRespond,
    })
    await flush()

    expect(updateGymMock).toHaveBeenCalledWith('gym-1', {
      name: 'Downtown Renamed',
    })
    expect(updateRespond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.viewState).toEqual({ screen: 'configurator-gyms' })

    dispatchActionWithDetail(app, {
      action: 'open-configurator-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()
    const deleteRespond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'delete-configurator-gym',
      payload: { gymId: 'gym-1' },
      respond: deleteRespond,
    })
    await flush()

    expect(deleteGymMock).toHaveBeenCalledWith('gym-1')
    expect(deleteRespond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.viewState).toEqual({ screen: 'configurator-gyms' })
  })

  it('opens a newly created Exercise detail and keeps edits on the list', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-exercises')
    await flush()
    dispatchAction(app, 'start-configurator-exercise-create')
    const createRespond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-exercise',
      payload: {
        mode: 'create',
        exerciseId: null,
        request: { name: 'Created Exercise' },
      },
      respond: createRespond,
    })
    await flush()

    expect(createExerciseMock).toHaveBeenCalledWith({
      name: 'Created Exercise',
    })
    expect(createRespond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-exercise-detail',
      exerciseId: 'created-exercise',
    })
    expect(loadConfiguratorExerciseVariantsMock).toHaveBeenCalledWith(
      expect.any(Function),
      'created-exercise',
    )

    const updateRespond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-exercise',
      payload: {
        mode: 'edit',
        exerciseId: 'created-exercise',
        request: { name: 'Renamed Exercise' },
      },
      respond: updateRespond,
    })
    await flush()

    expect(updateExerciseMock).toHaveBeenCalledWith('created-exercise', {
      name: 'Renamed Exercise',
    })
    expect(updateRespond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.viewState).toEqual({ screen: 'configurator-exercises' })
  })

  it('keeps failed Exercise and Gym creates on their editable forms', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    createGymMock.mockRejectedValueOnce(
      new RequestError(409, { message: 'Name must be unique.' }),
    )
    createExerciseMock.mockRejectedValueOnce(
      new RequestError(409, { message: 'Name must be unique.' }),
    )
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-gyms')
    dispatchAction(app, 'start-configurator-gym-create')
    const gymRespond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-gym',
      payload: {
        mode: 'create',
        gymId: null,
        request: { name: 'Duplicate Gym' },
      },
      respond: gymRespond,
    })
    await flush()
    expect(gymRespond).toHaveBeenCalledWith({
      ok: false,
      errorMessage: 'Name must be unique.',
    })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-gym-detail',
      gymId: null,
    })

    dispatchSideMenuAction(app, 'navigate-configurator-exercises')
    dispatchAction(app, 'start-configurator-exercise-create')
    const exerciseRespond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-exercise',
      payload: {
        mode: 'create',
        exerciseId: null,
        request: { name: 'Duplicate Exercise' },
      },
      respond: exerciseRespond,
    })
    await flush()
    expect(exerciseRespond).toHaveBeenCalledWith({
      ok: false,
      errorMessage: 'Name must be unique.',
    })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-exercise-detail',
      exerciseId: null,
    })
  })

  it('saves a draft load profile and returns to the configurator list', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)

    loadLoadProfileSummariesMock.mockResolvedValue([])
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-load-profiles')
    dispatchAction(app, 'start-configurator-load-profile-create')

    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-load-profile',
      payload: {
        mode: 'create',
        loadProfileId: null,
        request: {
          name: 'Created Draft',
          weight_unit: 'KG',
          definition: {
            kind: 'fixed_list',
            values: [20, 25],
          },
        },
      },
      respond,
    })

    await flush()

    expect(createLoadProfileMock).toHaveBeenCalledWith({
      name: 'Created Draft',
      weight_unit: 'KG',
      definition: {
        kind: 'fixed_list',
        values: [20, 25],
      },
    })
    expect(respond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profiles',
    })
  })

  it('keeps editor state in place when draft save fails', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)

    updateLoadProfileMock.mockRejectedValueOnce(
      new RequestError(409, { message: 'Name must be unique.' }),
    )
    loadLoadProfileSummariesMock.mockResolvedValue([
      {
        id: 'profile-1',
        name: 'Alpha Draft',
        status: 'new',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 0,
      },
    ])
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-load-profiles')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-load-profile-detail',
      payload: { loadProfileId: 'profile-1' },
    })
    await flush()

    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-configurator-load-profile',
      payload: {
        mode: 'edit',
        loadProfileId: 'profile-1',
        request: {
          name: 'Alpha Draft',
          weight_unit: 'KG',
          definition: {
            kind: 'fixed_list',
            values: [20, 25],
          },
        },
      },
      respond,
    })

    await flush()

    expect(respond).toHaveBeenCalledWith({
      ok: false,
      errorMessage: 'Name must be unique.',
    })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profile-detail',
      loadProfileId: 'profile-1',
    })
  })

  it('deletes a draft load profile and returns to the configurator list', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)

    loadLoadProfileSummariesMock.mockResolvedValue([
      {
        id: 'profile-1',
        name: 'Alpha Draft',
        status: 'new',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 0,
      },
    ])
    createApp(app)
    await flush()

    dispatchSideMenuAction(app, 'navigate-configurator-load-profiles')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-load-profile-detail',
      payload: { loadProfileId: 'profile-1' },
    })
    await flush()

    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'delete-configurator-load-profile',
      payload: { loadProfileId: 'profile-1' },
      respond,
    })

    await flush()

    expect(deleteLoadProfileMock).toHaveBeenCalledWith('profile-1')
    expect(respond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profiles',
    })
  })

  it('persists successful side-menu middle navigation counts through authenticated session preferences', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        authenticated: true,
        user: {
          id: 'user-a',
          display_name: 'Casey',
          side_menu_middle_click_counts: {
            progress: 0,
            history: 1,
            exercises: 0,
            training_plans: 0,
            gyms: 0,
          },
        },
      }),
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-a',
      displayName: 'Casey',
      sideMenuMiddleClickCounts: {
        progress: 0,
        history: 0,
        exercises: 0,
        'training-plans': 0,
        gyms: 0,
      },
    })

    await flush()

    dispatchSideMenuAction(app, 'navigate-history')
    await flush()

    expect(fetchMock).toHaveBeenCalledWith(
      '/auth/session/side-menu-middle-clicks',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ screen: 'history' }),
      },
    )
    expect(app.state?.sessionUser?.sideMenuMiddleClickCounts).toEqual({
      progress: 0,
      history: 1,
      exercises: 0,
      'training-plans': 0,
      gyms: 0,
    })
  })

  it('does not count non-menu, current-screen, or cross-user middle navigation', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        authenticated: true,
        user: {
          id: 'user-a',
          display_name: 'Casey',
          side_menu_middle_click_counts: {
            progress: 0,
            history: 0,
            exercises: 0,
            training_plans: 0,
            gyms: 1,
          },
        },
      }),
    })
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        authenticated: true,
        user: {
          id: 'user-b',
          display_name: 'Morgan',
          side_menu_middle_click_counts: {
            progress: 0,
            history: 0,
            exercises: 0,
            training_plans: 0,
            gyms: 1,
          },
        },
      }),
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-a',
      displayName: 'Casey',
      sideMenuMiddleClickCounts: {
        progress: 0,
        history: 0,
        exercises: 0,
        'training-plans': 0,
        gyms: 0,
      },
    })

    await flush()

    dispatchAction(app, 'navigate-history')
    await flush()
    expect(fetchMock).not.toHaveBeenCalled()

    dispatchSideMenuAction(app, 'navigate-gyms')
    dispatchSideMenuAction(app, 'navigate-gyms')
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(app.state?.sessionUser?.sideMenuMiddleClickCounts?.history).toBe(0)
    expect(app.state?.sessionUser?.sideMenuMiddleClickCounts?.gyms).toBe(1)

    const secondApp = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    createApp(
      secondApp,
      vi.fn(),
      createActiveWorkoutApiFixture(),
      () => 'now',
      {
        id: 'user-b',
        displayName: 'Morgan',
        sideMenuMiddleClickCounts: {
          progress: 0,
          history: 0,
          exercises: 0,
          'training-plans': 0,
          gyms: 0,
        },
      },
    )

    await flush()
    dispatchSideMenuAction(secondApp, 'navigate-gyms')
    await flush()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(app.state?.sessionUser?.sideMenuMiddleClickCounts?.gyms).toBe(1)
    expect(secondApp.state?.sessionUser?.sideMenuMiddleClickCounts?.gyms).toBe(
      1,
    )
  })

  it('loads exercises performance data when entering exercises screen and stores results', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutExercisesPerformanceMock.mockResolvedValueOnce({
      groups: [
        {
          tone: 'GREEN',
          rows: [
            {
              exercise_name: 'Squat',
              variant_id: 'variant-1',
              variant_name: 'Barbell Squat',
              last_performed_at: '2026-04-18T10:45:00.000Z',
              last_performed_days_ago: 3,
              last_performed_first_set_display: '100 kg x 5 reps',
              selected_station_average_score_30d: 1.06,
              variant_session_count_30d: 5,
              performance_status: 'AVAILABLE',
              performance_tone: 'GREEN',
            },
          ],
        },
      ],
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-exercises')
    await flush()

    expect(app.state?.exercisesScreen.isLoading).toBe(false)
    expect(app.state?.exercisesScreen.errorMessage).toBeNull()
    expect(app.state?.exercisesScreen.hasLoaded).toBe(true)
    expect(app.state?.exercisesScreen.groups).toHaveLength(1)
    expect(app.state?.exercisesScreen.groups[0]?.rows[0]?.variant_id).toBe(
      'variant-1',
    )
  })

  it('loads gyms data when entering gyms screen and stores results', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadGymSummariesMock.mockResolvedValueOnce([
      {
        id: 'gym-1',
        name: 'Downtown',
        station_count: 8,
        last_visited_at: '2026-04-17T10:45:00.000Z',
      },
    ])

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()

    expect(app.state?.gymsScreen.isLoading).toBe(false)
    expect(app.state?.gymsScreen.errorMessage).toBeNull()
    expect(app.state?.gymsScreen.hasLoaded).toBe(true)
    expect(app.state?.gymsScreen.gyms).toHaveLength(1)
    expect(app.state?.gymsScreen.gyms[0]?.id).toBe('gym-1')
  })

  it('opens training plan detail browsing without changing workout start selections', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadTrainingPlanSummariesMock.mockResolvedValueOnce([
      {
        id: 'plan-2',
        name: 'Upper Body',
        exercise_count: 4,
        last_completed_at: null,
      },
    ])
    loadTrainingPlanDetailMock.mockResolvedValueOnce(
      createTrainingPlanDetail({
        id: 'plan-2',
        name: 'Upper Body',
        exercises: [
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-1',
            exercise_name: 'Bench Press',
            exercise_position: 1,
            configured_variant_count: 1,
            executable_variant_count: null,
            execution_status: null,
            variants: [],
          },
        ],
      }),
    )
    loadTrainingPlanDetailMock.mockResolvedValueOnce(
      createTrainingPlanDetail({
        id: 'plan-2',
        name: 'Upper Body',
        selected_gym_id: 'gym-1',
        is_executable: true,
        execution_status: 'GREEN',
        execution_summary: 'Ready at Downtown.',
      }),
    )

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    const startTrainingPlanId = app.state?.startScreen.selectedTrainingPlanId
    const startGymId = app.state?.startScreen.selectedGymId

    dispatchAction(app, 'navigate-training-plans')
    await flush()
    expect(app.state?.viewState).toEqual({ screen: 'training-plans' })
    expect(app.state?.trainingPlansScreen.trainingPlans[0]?.id).toBe('plan-2')

    dispatchActionWithDetail(app, {
      action: 'open-training-plan-detail',
      payload: { trainingPlanId: 'plan-2' },
    })
    await flush()

    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-detail',
      trainingPlanId: 'plan-2',
      selectedGymId: null,
      selectedVersionNumber: null,
    })
    expect(loadTrainingPlanDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'plan-2',
      null,
      null,
    )
    expect(app.state?.trainingPlanDetailScreen.detail?.id).toBe('plan-2')
    expect(app.state?.startScreen.selectedTrainingPlanId).toBe(
      startTrainingPlanId,
    )
    expect(app.state?.startScreen.selectedGymId).toBe(startGymId)
    expect(orchestratorSpies.startWorkout).not.toHaveBeenCalled()

    dispatchActionWithDetail(app, {
      action: 'select-training-plan-detail-gym',
      payload: { selectedGymId: 'gym-1' },
    })
    await flush()

    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-detail',
      trainingPlanId: 'plan-2',
      selectedGymId: 'gym-1',
      selectedVersionNumber: null,
    })
    expect(loadTrainingPlanDetailMock).toHaveBeenLastCalledWith(
      expect.any(Function),
      'plan-2',
      'gym-1',
      null,
    )
    expect(app.state?.trainingPlanDetailScreen.detail?.selected_gym_id).toBe(
      'gym-1',
    )
    expect(app.state?.startScreen.selectedTrainingPlanId).toBe(
      startTrainingPlanId,
    )
    expect(app.state?.startScreen.selectedGymId).toBe(startGymId)
    expect(orchestratorSpies.startWorkout).not.toHaveBeenCalled()
  })

  it('browses training plan exercise details without a gym and guards station navigation', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadTrainingPlanDetailMock.mockResolvedValueOnce(
      createTrainingPlanDetail({
        selected_gym_id: null,
        exercises: [
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-1',
            exercise_name: 'Squat',
            exercise_position: 1,
            configured_variant_count: 2,
            executable_variant_count: null,
            execution_status: null,
            variants: [
              createTrainingPlanExerciseVariant({
                availability: 'NOT_AVAILABLE',
                compatible_stations: [
                  { station_id: 'station-1', station_name: 'Rack' },
                ],
              }),
              createTrainingPlanExerciseVariant({
                id: 'tpv-2',
                variant_id: 'variant-2',
                variant_name: 'Goblet Squat',
                requires_station: false,
                availability: 'AVAILABLE',
              }),
            ],
          },
        ],
      }),
    )

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-training-plans')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-training-plan-detail',
      payload: { trainingPlanId: 'plan-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-training-plan-exercise-detail',
      payload: { trainingPlanExerciseId: 'exercise-1' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-exercise-detail',
      trainingPlanId: 'plan-1',
      trainingPlanExerciseId: 'exercise-1',
      selectedGymId: null,
      selectedVersionNumber: null,
    })
    expect(
      app.state?.trainingPlanDetailScreen.detail?.exercises[0]?.variants.map(
        (variant: TrainingPlanExerciseVariantDetail) => variant.variant_name,
      ),
    ).toEqual(['Back Squat', 'Goblet Squat'])

    dispatchActionWithDetail(app, {
      action: 'open-training-plan-exercise-station-detail',
      payload: { stationId: 'station-1' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-exercise-detail',
      trainingPlanId: 'plan-1',
      trainingPlanExerciseId: 'exercise-1',
      selectedGymId: null,
      selectedVersionNumber: null,
    })
    expect(loadStationDetailMock).not.toHaveBeenCalled()

    dispatchActionWithDetail(app, {
      action: 'open-training-plan-exercise-variant-detail',
      payload: { variantId: 'variant-1' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'exercise-variant-detail',
      variantId: 'variant-1',
      returnScreen: 'training-plan-exercise-detail',
      returnTrainingPlanId: 'plan-1',
      returnTrainingPlanExerciseId: 'exercise-1',
      returnSelectedGymId: null,
      returnSelectedVersionNumber: null,
      fallbackExerciseName: 'Squat',
      fallbackVariantName: 'Back Squat',
    })

    dispatchAction(app, 'navigate-back-from-variant-detail')

    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-exercise-detail',
      trainingPlanId: 'plan-1',
      trainingPlanExerciseId: 'exercise-1',
      selectedGymId: null,
      selectedVersionNumber: null,
    })
  })

  it('opens training plan exercise child detail routes with return context', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadTrainingPlanDetailMock.mockResolvedValueOnce(
      createTrainingPlanDetail({
        selected_gym_id: 'gym-1',
        is_executable: true,
        execution_status: 'GREEN',
        execution_summary: null,
        exercises: [
          {
            default_guidance: {
              rep_min: null,
              rep_max: null,
              target_sets: null,
            },
            training_plan_exercise_id: 'exercise-1',
            exercise_name: 'Squat',
            exercise_position: 1,
            configured_variant_count: 1,
            executable_variant_count: 1,
            execution_status: 'GREEN',
            variants: [
              createTrainingPlanExerciseVariant({
                availability: 'AVAILABLE',
                compatible_stations: [
                  { station_id: 'station-1', station_name: 'Rack' },
                ],
              }),
              createTrainingPlanExerciseVariant({
                id: 'tpv-2',
                variant_id: 'variant-2',
                variant_name: 'Machine Squat',
                availability: 'NOT_AVAILABLE',
                compatible_stations: [],
              }),
            ],
          },
        ],
      }),
    )

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-training-plans')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-training-plan-detail',
      payload: { trainingPlanId: 'plan-1', selectedGymId: 'gym-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-training-plan-exercise-detail',
      payload: { trainingPlanExerciseId: 'exercise-1' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-exercise-detail',
      trainingPlanId: 'plan-1',
      trainingPlanExerciseId: 'exercise-1',
      selectedGymId: 'gym-1',
      selectedVersionNumber: null,
    })
    expect(
      app.state?.trainingPlanDetailScreen.detail?.exercises[0]?.variants.find(
        (variant: TrainingPlanExerciseVariantDetail) =>
          variant.variant_id === 'variant-2',
      ),
    ).toMatchObject({
      variant_name: 'Machine Squat',
      availability: 'NOT_AVAILABLE',
      compatible_stations: [],
    })

    dispatchActionWithDetail(app, {
      action: 'open-training-plan-exercise-variant-detail',
      payload: { variantId: 'variant-1' },
    })
    expect(app.state?.viewState).toEqual({
      screen: 'exercise-variant-detail',
      variantId: 'variant-1',
      returnScreen: 'training-plan-exercise-detail',
      returnTrainingPlanId: 'plan-1',
      returnTrainingPlanExerciseId: 'exercise-1',
      returnSelectedGymId: 'gym-1',
      returnSelectedVersionNumber: null,
      fallbackExerciseName: 'Squat',
      fallbackVariantName: 'Back Squat',
    })

    dispatchAction(app, 'navigate-back-from-variant-detail')
    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-exercise-detail',
      trainingPlanId: 'plan-1',
      trainingPlanExerciseId: 'exercise-1',
      selectedGymId: 'gym-1',
      selectedVersionNumber: null,
    })

    dispatchActionWithDetail(app, {
      action: 'open-training-plan-exercise-station-detail',
      payload: { stationId: 'station-2' },
    })
    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-exercise-detail',
      trainingPlanId: 'plan-1',
      trainingPlanExerciseId: 'exercise-1',
      selectedGymId: 'gym-1',
      selectedVersionNumber: null,
    })
    expect(loadStationDetailMock).not.toHaveBeenCalled()

    dispatchActionWithDetail(app, {
      action: 'open-training-plan-exercise-station-detail',
      payload: { stationId: 'station-1' },
    })
    await flush()
    expect(app.state?.viewState).toEqual({
      screen: 'station-detail',
      gymId: 'gym-1',
      stationId: 'station-1',
      returnScreen: 'training-plan-exercise-detail',
      returnTrainingPlanId: 'plan-1',
      returnTrainingPlanExerciseId: 'exercise-1',
      returnSelectedGymId: 'gym-1',
      returnSelectedVersionNumber: null,
    })
    expect(loadStationDetailMock).toHaveBeenLastCalledWith(
      expect.any(Function),
      'gym-1',
      'station-1',
    )

    dispatchAction(app, 'navigate-back-from-station-detail')
    expect(app.state?.viewState).toEqual({
      screen: 'training-plan-exercise-detail',
      trainingPlanId: 'plan-1',
      trainingPlanExerciseId: 'exercise-1',
      selectedGymId: 'gym-1',
      selectedVersionNumber: null,
    })
  })

  it('opens gym detail from gyms screen while preserving selected gym id', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadGymSummariesMock.mockResolvedValueOnce([
      {
        id: 'gym-1',
        name: 'Downtown',
        station_count: 8,
        last_visited_at: null,
      },
      { id: 'gym-2', name: 'North', station_count: 4, last_visited_at: null },
    ])
    loadGymDetailMock.mockResolvedValueOnce({
      ...createGymDetail(),
      id: 'gym-2',
      name: 'North',
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-2' },
    })
    await flush()

    expect(app.state?.viewState).toEqual({
      screen: 'gym-detail',
      gymId: 'gym-2',
    })
    expect(app.state?.gymsScreen.gyms[1]?.id).toBe('gym-2')
    expect(loadGymDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'gym-2',
    )
    expect(app.state?.gymDetailScreen).toMatchObject({
      gymId: 'gym-2',
      activeSheet: 'stations',
      isLoading: false,
      errorMessage: null,
      detail: expect.objectContaining({ id: 'gym-2', name: 'North' }),
      stationChooser: null,
    })
  })

  it('switches gym detail sheets without losing gym context', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()

    dispatchActionWithDetail(app, {
      action: 'switch-gym-detail-sheet',
      payload: { sheet: 'exercises' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'gym-detail',
      gymId: 'gym-1',
    })
    expect(app.state?.gymDetailScreen.activeSheet).toBe('exercises')
  })

  it('opens station detail from gym detail station rows and returns to the gym', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-station-detail',
      payload: { stationId: 'station-1' },
    })
    await flush()

    expect(app.state?.viewState).toEqual({
      screen: 'station-detail',
      gymId: 'gym-1',
      stationId: 'station-1',
    })
    expect(loadStationDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'gym-1',
      'station-1',
    )
    expect(app.state?.stationDetailScreen).toMatchObject({
      gymId: 'gym-1',
      stationId: 'station-1',
      isLoading: false,
      errorMessage: null,
      detail: expect.objectContaining({
        station_id: 'station-1',
        station_name: 'Rack',
      }),
      loadProfilePopupOpen: false,
    })

    dispatchAction(app, 'navigate-back-from-station-detail')

    expect(app.state?.viewState).toEqual({
      screen: 'gym-detail',
      gymId: 'gym-1',
    })
  })

  it('opens variant detail from station detail and returns to the same station', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-station-detail',
      payload: { stationId: 'station-1' },
    })
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-station-variant-detail',
      payload: { variantId: 'variant-multi' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'exercise-variant-detail',
      variantId: 'variant-multi',
      returnScreen: 'station-detail',
      returnGymId: 'gym-1',
      returnStationId: 'station-1',
      fallbackExerciseName: 'Squat',
      fallbackVariantName: 'Back Squat',
    })

    dispatchAction(app, 'navigate-back-from-variant-detail')

    expect(app.state?.viewState).toEqual({
      screen: 'station-detail',
      gymId: 'gym-1',
      stationId: 'station-1',
    })
  })

  it('toggles the station load profile popup only from station detail actions', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()

    dispatchAction(app, 'open-station-load-profile')
    expect(app.state?.stationDetailScreen.loadProfilePopupOpen).toBe(false)

    dispatchActionWithDetail(app, {
      action: 'open-station-detail',
      payload: { stationId: 'station-1' },
    })
    await flush()

    dispatchAction(app, 'open-station-load-profile')
    expect(app.state?.stationDetailScreen.loadProfilePopupOpen).toBe(true)

    dispatchAction(app, 'dismiss-station-load-profile')
    expect(app.state?.stationDetailScreen.loadProfilePopupOpen).toBe(false)
  })

  it('routes stationless gym variants to variant detail with gym fallback context', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-gym-variant',
      payload: { variantId: 'variant-stationless' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'exercise-variant-detail',
      variantId: 'variant-stationless',
      returnScreen: 'gym-detail',
      returnGymId: 'gym-1',
      fallbackExerciseName: 'Pushup',
      fallbackVariantName: 'Pushup',
    })

    dispatchAction(app, 'navigate-back-from-variant-detail')

    expect(app.state?.viewState).toEqual({
      screen: 'gym-detail',
      gymId: 'gym-1',
    })
  })

  it('routes one-station gym variants directly to station detail', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-gym-variant',
      payload: { variantId: 'variant-one' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'station-detail',
      gymId: 'gym-1',
      stationId: 'station-1',
    })
  })

  it('routes multi-station gym variants through a compact station chooser', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-gym-variant',
      payload: { variantId: 'variant-multi' },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'gym-detail',
      gymId: 'gym-1',
    })
    expect(app.state?.gymDetailScreen.stationChooser).toMatchObject({
      variantId: 'variant-multi',
      exerciseName: 'Squat',
      variantName: 'Back Squat',
      stationOptions: [
        { station_id: 'station-2', station_name: 'Platform' },
        { station_id: 'station-1', station_name: 'Rack' },
      ],
    })

    dispatchActionWithDetail(app, {
      action: 'choose-gym-variant-station',
      payload: { stationId: 'station-2' },
    })

    expect(app.state?.gymDetailScreen.stationChooser).toBeNull()
    expect(app.state?.viewState).toEqual({
      screen: 'station-detail',
      gymId: 'gym-1',
      stationId: 'station-2',
    })
  })

  it('dismisses the gym variant station chooser without leaving gym detail', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-gym-variant',
      payload: { variantId: 'variant-multi' },
    })

    dispatchAction(app, 'dismiss-gym-station-chooser')

    expect(app.state?.viewState).toEqual({
      screen: 'gym-detail',
      gymId: 'gym-1',
    })
    expect(app.state?.gymDetailScreen.stationChooser).toBeNull()
  })

  it('opens exercise variant detail from exercises and restores saved scroll on back', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutExercisesPerformanceMock.mockResolvedValueOnce({
      groups: [
        {
          tone: 'GREEN',
          rows: [
            {
              exercise_name: 'Squat',
              variant_id: 'variant-1',
              variant_name: 'Barbell Squat',
              last_performed_at: '2026-04-18T10:45:00.000Z',
              last_performed_days_ago: 3,
              last_performed_first_set_display: '100 kg x 5 reps',
              selected_station_average_score_30d: 1.06,
              variant_session_count_30d: 5,
              performance_status: 'AVAILABLE',
              performance_tone: 'GREEN',
            },
          ],
        },
      ],
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-exercises')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-exercise-variant-detail',
      payload: { variantId: 'variant-1', scrollY: 420 },
    })

    expect(app.state?.viewState).toEqual({
      screen: 'exercise-variant-detail',
      variantId: 'variant-1',
      returnScreen: 'exercises',
    })
    expect(app.state?.exercisesScreen.restoreScrollY).toBe(420)

    dispatchAction(app, 'navigate-exercises')
    expect(app.state?.viewState).toEqual({ screen: 'exercises' })
    expect(loadWorkoutExercisesPerformanceMock).toHaveBeenCalledTimes(1)
    expect(app.state?.exercisesScreen.restoreScrollY).toBe(420)

    dispatchActionWithDetail(app, {
      action: 'exercises-restore-complete',
      payload: { scrollY: 420 },
    })

    expect(app.state?.exercisesScreen.restoreScrollY).toBeNull()
  })

  it('opens exercise variant detail from workout detail and keeps non-exercises guard behavior', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock.mockResolvedValueOnce([
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
    ])
    loadWorkoutDetailMock.mockResolvedValueOnce({
      id: 'workout-1',
      hero: {
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        duration_minutes: 45,
        gym_name: 'Downtown',
      },
      completion_stats: {
        exercise_count: 1,
        completed_set_count: 2,
        average_duration_minutes: 44,
        workout_progress: 0.1,
        workout_progress_status: 'AVAILABLE',
      },
      exercises: [
        {
          training_plan_exercise_id: 'tpe-1',
          variant_id: 'variant-1',
          exercise_position: 1,
          exercise_name: 'Barbell Squat',
          variant_name: 'Barbell',
          station_name: 'Rack',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
          sets: [],
        },
      ],
    })
    loadWorkoutExercisesPerformanceMock.mockResolvedValueOnce({
      groups: [
        {
          tone: 'GREEN',
          rows: [
            {
              exercise_name: 'Squat',
              variant_id: 'variant-1',
              variant_name: 'Barbell',
              last_performed_at: '2026-04-18T10:45:00.000Z',
              last_performed_days_ago: 3,
              last_performed_first_set_display: '100 kg x 5 reps',
              selected_station_average_score_30d: 1.06,
              variant_session_count_30d: 5,
              performance_status: 'AVAILABLE',
              performance_tone: 'GREEN',
            },
          ],
        },
      ],
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-1' },
    })
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-exercise-variant-detail',
      payload: { variantId: 'variant-1' },
    })
    expect(app.state?.viewState).toEqual({
      screen: 'exercise-variant-detail',
      variantId: 'variant-1',
      returnScreen: 'workout-detail',
      returnWorkoutId: 'workout-1',
    })
    expect(app.state?.exercisesScreen.restoreScrollY).toBeNull()
    expect(loadWorkoutExercisesPerformanceMock).toHaveBeenCalledTimes(1)

    dispatchAction(app, 'navigate-back-from-variant-detail')
    expect(app.state?.viewState).toEqual({
      screen: 'workout-detail',
      workoutId: 'workout-1',
    })

    dispatchAction(app, 'navigate-history')
    dispatchActionWithDetail(app, {
      action: 'open-exercise-variant-detail',
      payload: { variantId: 'variant-1' },
    })
    expect(app.state?.viewState).toEqual({ screen: 'history' })
  })

  it('loads history data when entering history screen and stores results', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock.mockResolvedValueOnce([
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
    ])

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()

    expect(app.state?.historyScreen.isLoading).toBe(false)
    expect(app.state?.historyScreen.errorMessage).toBeNull()
    expect(app.state?.historyScreen.hasLoaded).toBe(true)
    expect(app.state?.historyScreen.workouts).toHaveLength(1)
    expect(app.state?.historyScreen.workouts[0]?.id).toBe('workout-1')
  })

  it('refreshes history data on every sidebar re-entry and shows latest results', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock
      .mockResolvedValueOnce([
        {
          id: 'workout-1',
          training_plan_name: 'Leg Day',
          started_at: '2026-04-17T10:00:00.000Z',
          completed_at: '2026-04-17T10:45:00.000Z',
          gym_name: 'Downtown',
          duration_minutes: 45,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'workout-2',
          training_plan_name: 'Upper Body',
          started_at: '2026-04-18T11:00:00.000Z',
          completed_at: '2026-04-18T11:50:00.000Z',
          gym_name: 'North',
          duration_minutes: 50,
        },
      ])

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()

    expect(loadWorkoutHistoryMock).toHaveBeenCalledTimes(1)
    expect(app.state?.historyScreen.workouts[0]?.id).toBe('workout-1')

    dispatchAction(app, 'navigate-workout')
    dispatchAction(app, 'navigate-history')
    await flush()

    expect(loadWorkoutHistoryMock).toHaveBeenCalledTimes(2)
    expect(app.state?.historyScreen.workouts[0]?.id).toBe('workout-2')
  })

  it('avoids duplicate concurrent history fetches during rapid route switching', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    let resolveHistoryFetch: (value: WorkoutHistorySummary[]) => void = () => {
      throw new Error('Expected history fixture to be pending')
    }
    const inFlightHistoryFetch = new Promise<WorkoutHistorySummary[]>(
      (resolve) => {
        resolveHistoryFetch = resolve
      },
    )
    loadWorkoutHistoryMock.mockReturnValueOnce(inFlightHistoryFetch)

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    dispatchAction(app, 'navigate-workout')
    dispatchAction(app, 'navigate-history')
    await flush()

    expect(loadWorkoutHistoryMock).toHaveBeenCalledTimes(1)

    resolveHistoryFetch([
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
    ])
    await flush()

    expect(app.state?.historyScreen.isLoading).toBe(false)
  })

  it('captures history load errors and keeps state retriable', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock.mockRejectedValueOnce(new Error('network'))

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()

    expect(app.state?.historyScreen.isLoading).toBe(false)
    expect(app.state?.historyScreen.hasLoaded).toBe(false)
    expect(app.state?.historyScreen.errorMessage).toBe(
      'Unable to load workout history right now.',
    )
  })

  it('opens workout detail from history row action and stores restore anchor', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock.mockResolvedValueOnce([
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
    ])

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-1' },
    })
    await flush()

    expect(app.state?.viewState).toEqual({
      screen: 'workout-detail',
      workoutId: 'workout-1',
    })
    expect(app.state?.historyScreen.restoreWorkoutId).toBe('workout-1')
    expect(loadWorkoutDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'workout-1',
    )
    expect(app.state?.workoutDetailScreen?.detail?.id).toBe('workout-1')
  })

  it('opens workout detail from progress day action without changing history restore anchor', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutProgressMock.mockResolvedValueOnce({
      workouts: [
        {
          id: 'workout-9',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-19T10:45:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-progress')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-9' },
    })
    await flush()

    expect(app.state?.viewState).toEqual({
      screen: 'workout-detail',
      workoutId: 'workout-9',
      returnScreen: 'progress',
    })
    expect(app.state?.historyScreen.restoreWorkoutId).toBeNull()
    expect(app.state?.progressScreen.selectedWorkoutId).toBe('workout-9')
    expect(loadWorkoutDetailMock).toHaveBeenCalledWith(
      expect.any(Function),
      'workout-9',
    )
    expect(app.state?.workoutDetailScreen?.workoutId).toBe('workout-9')
  })

  it('returns from progress-origin workout detail to progress', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutProgressMock.mockResolvedValueOnce({
      workouts: [
        {
          id: 'workout-9',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-19T10:45:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-progress')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-9' },
    })
    expect(app.state?.viewState).toEqual({
      screen: 'workout-detail',
      workoutId: 'workout-9',
      returnScreen: 'progress',
    })

    dispatchAction(app, 'navigate-history')

    expect(app.state?.viewState).toEqual({ screen: 'progress' })
    expect(app.state?.historyScreen.restoreWorkoutId).toBeNull()
    expect(app.state?.progressScreen.selectedWorkoutId).toBe('workout-9')
    expect(loadWorkoutHistoryMock).not.toHaveBeenCalled()
  })

  it('clears the progress heatmap selection after leaving progress', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutProgressMock.mockResolvedValueOnce({
      workouts: [
        {
          id: 'workout-9',
          training_plan_name: 'Push Day',
          completed_at: '2026-04-19T10:45:00.000Z',
          workout_progress: 1.02,
          workout_progress_status: 'AVAILABLE',
          progress_tone: 'YELLOW',
        },
      ],
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-progress')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-9' },
    })
    expect(app.state?.progressScreen.selectedWorkoutId).toBe('workout-9')

    dispatchAction(app, 'navigate-history')
    expect(app.state?.viewState).toEqual({ screen: 'progress' })
    expect(app.state?.progressScreen.selectedWorkoutId).toBe('workout-9')

    dispatchAction(app, 'navigate-settings')

    expect(app.state?.viewState).toEqual({ screen: 'settings' })
    expect(app.state?.progressScreen.selectedWorkoutId).toBeNull()
  })

  it('keeps mixed detail payload and restore anchor stable across detail back-navigation', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock.mockResolvedValueOnce([
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
    ])
    loadWorkoutDetailMock.mockResolvedValueOnce({
      id: 'workout-1',
      hero: {
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        duration_minutes: 45,
        gym_name: 'Downtown',
      },
      completion_stats: {
        exercise_count: 2,
        completed_set_count: 3,
        average_duration_minutes: 44,
        workout_progress: 0.1,
        workout_progress_status: 'AVAILABLE',
      },
      exercises: [
        {
          training_plan_exercise_id: 'tpe-unilateral',
          exercise_position: 2,
          exercise_name: 'Split Squat',
          variant_name: 'Dumbbell',
          station_name: 'Rack 2',
          set_tracking_mode: 'UNILATERAL',
          repetition_kind: 'REPS',
          sets: [
            {
              set_index: 1,
              set_side: 'LEFT',
              load_value: 18,
              repetition_kind: 'REPS',
              repetition_value: 10,
            },
            {
              set_index: 1,
              set_side: 'RIGHT',
              load_value: 18,
              repetition_kind: 'REPS',
              repetition_value: 9,
            },
          ],
        },
        {
          training_plan_exercise_id: 'tpe-timed',
          exercise_position: 1,
          exercise_name: 'Plank',
          variant_name: null,
          station_name: null,
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'SECS',
          sets: [
            {
              set_index: 1,
              set_side: 'BILATERAL',
              load_value: null,
              repetition_kind: 'SECS',
              repetition_value: 45,
            },
          ],
        },
      ],
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-1' },
    })
    await flush()

    expect(app.state?.viewState).toEqual({
      screen: 'workout-detail',
      workoutId: 'workout-1',
    })
    expect(app.state?.workoutDetailScreen?.detail?.exercises[0]?.sets).toEqual([
      {
        set_index: 1,
        set_side: 'LEFT',
        load_value: 18,
        repetition_kind: 'REPS',
        repetition_value: 10,
      },
      {
        set_index: 1,
        set_side: 'RIGHT',
        load_value: 18,
        repetition_kind: 'REPS',
        repetition_value: 9,
      },
    ])
    expect(
      app.state?.workoutDetailScreen?.detail?.exercises[1]?.sets[0],
    ).toEqual({
      set_index: 1,
      set_side: 'BILATERAL',
      load_value: null,
      repetition_kind: 'SECS',
      repetition_value: 45,
    })

    dispatchAction(app, 'navigate-history')
    expect(app.state?.viewState).toEqual({ screen: 'history' })
    expect(app.state?.historyScreen.restoreWorkoutId).toBe('workout-1')
    expect(loadWorkoutHistoryMock).toHaveBeenCalledTimes(1)

    dispatchActionWithDetail(app, {
      action: 'history-restore-complete',
      payload: { workoutId: 'workout-1', restored: true },
    })
    expect(app.state?.historyScreen.restoreWorkoutId).toBeNull()
  })

  it('returns from workout detail to history without forcing a history reload', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock.mockResolvedValueOnce([
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
    ])

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-1' },
    })
    expect(app.state?.viewState).toEqual({
      screen: 'workout-detail',
      workoutId: 'workout-1',
    })

    dispatchAction(app, 'navigate-history')

    expect(app.state?.viewState).toEqual({ screen: 'history' })
    expect(app.state?.historyScreen.restoreWorkoutId).toBe('workout-1')
    expect(loadWorkoutHistoryMock).toHaveBeenCalledTimes(1)
  })

  it('clears history restore anchor after restoration completion signal', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    loadWorkoutHistoryMock.mockResolvedValueOnce([
      {
        id: 'workout-1',
        training_plan_name: 'Leg Day',
        started_at: '2026-04-17T10:00:00.000Z',
        completed_at: '2026-04-17T10:45:00.000Z',
        gym_name: 'Downtown',
        duration_minutes: 45,
      },
    ])

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()
    dispatchAction(app, 'navigate-history')
    await flush()

    dispatchActionWithDetail(app, {
      action: 'open-workout-detail',
      payload: { workoutId: 'workout-1' },
    })
    dispatchAction(app, 'navigate-history')
    expect(app.state?.historyScreen.restoreWorkoutId).toBe('workout-1')

    dispatchActionWithDetail(app, {
      action: 'history-restore-complete',
      payload: { workoutId: 'workout-1', restored: true },
    })

    expect(app.state?.historyScreen.restoreWorkoutId).toBeNull()
  })

  it('persists display-name save in app state across settings navigation', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-1',
      displayName: 'Casey',
      maxLoadKg: 200,
      favoriteGymId: 'gym-1',
    })

    await flush()
    expect(app.state?.sessionUser?.displayName).toBe('Casey')

    dispatchAction(app, 'navigate-settings')
    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-display-name',
      payload: { displayName: 'Casey Updated' },
      respond,
    })
    await flush()

    expect(respond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.sessionUser?.displayName).toBe('Patched Name')
    expect(app.state?.sessionUser?.favoriteGymId).toBe('gym-1')
    expect(fetchMock).toHaveBeenCalledWith('/auth/session', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ display_name: 'Casey Updated' }),
    })

    dispatchAction(app, 'navigate-workout')
    dispatchAction(app, 'navigate-settings')
    expect(app.state?.sessionUser?.displayName).toBe('Patched Name')
  })

  it('persists favorite-gym save in app state across settings navigation', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        authenticated: true,
        user: {
          id: 'user-1',
          display_name: 'Casey',
          favorite_gym_id: 'gym-2',
        },
      }),
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-1',
      displayName: 'Casey',
      maxLoadKg: 200,
      favoriteGymId: 'gym-1',
    })

    await flush()
    expect(app.state?.sessionUser?.favoriteGymId).toBe('gym-1')

    dispatchAction(app, 'navigate-settings')
    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-favorite-gym',
      payload: { favoriteGymId: 'gym-2' },
      respond,
    })
    await flush()

    expect(respond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.sessionUser?.favoriteGymId).toBe('gym-2')
    expect(app.state?.startScreen.selectedGymId).toBe('gym-2')
    expect(fetchMock).toHaveBeenCalledWith('/auth/session', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        display_name: 'Casey',
        favorite_gym_id: 'gym-2',
      }),
    })

    dispatchAction(app, 'navigate-workout')
    dispatchAction(app, 'navigate-settings')
    expect(app.state?.sessionUser?.favoriteGymId).toBe('gym-2')
  })

  it('persists max-load save in app state across settings navigation', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        authenticated: true,
        user: {
          id: 'user-1',
          display_name: 'Casey',
          max_load_kg: 260,
          favorite_gym_id: 'gym-1',
        },
      }),
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-1',
      displayName: 'Casey',
      maxLoadKg: 200,
      favoriteGymId: 'gym-1',
    })

    await flush()
    expect(app.state?.sessionUser?.maxLoadKg).toBe(200)

    dispatchAction(app, 'navigate-settings')
    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-max-load',
      payload: { maxLoadKg: 260 },
      respond,
    })
    await flush()

    expect(respond).toHaveBeenCalledWith({ ok: true })
    expect(app.state?.sessionUser?.maxLoadKg).toBe(260)
    expect(fetchMock).toHaveBeenCalledWith('/auth/session', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        display_name: 'Casey',
        max_load_kg: 260,
      }),
    })

    dispatchAction(app, 'navigate-workout')
    dispatchAction(app, 'navigate-settings')
    expect(app.state?.sessionUser?.maxLoadKg).toBe(260)
  })

  it('rejects out-of-bounds max-load saves without calling auth session patch', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-1',
      displayName: 'Casey',
      maxLoadKg: 200,
      favoriteGymId: 'gym-1',
    })

    await flush()
    dispatchAction(app, 'navigate-settings')

    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-max-load',
      payload: { maxLoadKg: 99 },
      respond,
    })

    expect(respond).toHaveBeenCalledWith({
      ok: false,
      errorMessage: 'Max load must be between 100 and 999 kg.',
    })
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/auth/session',
      expect.objectContaining({
        method: 'PATCH',
      }),
    )
  })

  // @verifies REQ-1197, REQ-1198
  it.each([
    ['set-drop-percent', 'setDropPercent', 'set_drop_percent', 0],
    ['progression-gap-days', 'progressionGapDays', 'progression_gap_days', 365],
  ] as const)(
    'saves %s through the session preference update',
    async (field, key, requestKey, value) => {
      const app = document.createElement('pb-app-root') as HTMLElement & {
        state?: AppState
      }
      createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
        id: 'user-1',
        displayName: 'Casey',
        setDropPercent: 12,
        progressionGapDays: 42,
      })
      await flush()
      dispatchAction(app, 'navigate-settings')
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          authenticated: true,
          user: { id: 'user-1', display_name: 'Casey', [requestKey]: value },
        }),
      })

      const respond = vi.fn()
      dispatchActionWithDetail(app, {
        action: `save-${field}`,
        payload: { [key]: value },
        respond,
      })
      await flush()

      expect(respond).toHaveBeenCalledWith({ ok: true })
      expect(fetchMock).toHaveBeenCalledWith('/auth/session', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ display_name: 'Casey', [requestKey]: value }),
      })

      dispatchAction(app, 'navigate-workout')
      dispatchAction(app, 'navigate-settings')
      expect(app.state?.sessionUser).toMatchObject({
        setDropPercent: 12,
        progressionGapDays: 42,
        [key]: value,
      })
    },
  )

  it.each([
    [
      'set-drop-percent',
      { setDropPercent: 30.5 },
      'Set drop must be a whole number between 0 and 30.',
    ],
    [
      'progression-gap-days',
      { progressionGapDays: 0 },
      'Progression gap must be a whole number between 1 and 365.',
    ],
  ] as const)(
    'rejects invalid %s save events before the session update',
    async (field, payload, errorMessage) => {
      const app = document.createElement('pb-app-root')
      createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
        id: 'user-1',
        displayName: 'Casey',
      })
      await flush()
      dispatchAction(app, 'navigate-settings')
      const respond = vi.fn()
      dispatchActionWithDetail(app, {
        action: `save-${field}`,
        payload,
        respond,
      })

      expect(respond).toHaveBeenCalledWith({ ok: false, errorMessage })
      expect(fetchMock).not.toHaveBeenCalledWith(
        '/auth/session',
        expect.objectContaining({ method: 'PATCH' }),
      )
    },
  )

  it('submits password changes through the auth password endpoint', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const unauthorizedListener = vi.fn()
    window.addEventListener(
      'pb-unauthorized',
      unauthorizedListener as EventListener,
    )

    try {
      createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
        id: 'user-1',
        displayName: 'Casey',
        maxLoadKg: 200,
        favoriteGymId: 'gym-1',
      })

      await flush()
      dispatchAction(app, 'navigate-settings')

      const respond = vi.fn()
      dispatchActionWithDetail(app, {
        action: 'save-password',
        payload: {
          currentPassword: 'old-secret',
          newPassword: 'new-secret',
          confirmNewPassword: 'new-secret',
        },
        respond,
      })
      await flush()

      expect(respond).toHaveBeenCalledWith({ ok: true })
      expect(app.state?.sessionUser).toBeNull()
      expect(unauthorizedListener).toHaveBeenCalledTimes(1)
      expect(fetchMock).toHaveBeenCalledWith('/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          current_password: 'old-secret',
          new_password: 'new-secret',
          confirm_new_password: 'new-secret',
        }),
      })
    } finally {
      window.removeEventListener(
        'pb-unauthorized',
        unauthorizedListener as EventListener,
      )
    }
  })

  it('returns password endpoint errors to the settings save responder', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        message: 'Current password is incorrect.',
      }),
    })

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now', {
      id: 'user-1',
      displayName: 'Casey',
      maxLoadKg: 200,
      favoriteGymId: 'gym-1',
    })

    await flush()
    dispatchAction(app, 'navigate-settings')

    const respond = vi.fn()
    dispatchActionWithDetail(app, {
      action: 'save-password',
      payload: {
        currentPassword: 'wrong-secret',
        newPassword: 'new-secret',
        confirmNewPassword: 'new-secret',
      },
      respond,
    })
    await flush()

    expect(respond).toHaveBeenCalledWith({
      ok: false,
      errorMessage: 'Current password is incorrect.',
    })
  })

  it('dispatches global logout event from side-menu logout action', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const logoutListener = vi.fn()
    window.addEventListener('pb-logout', logoutListener as EventListener)

    try {
      createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

      await flush()

      dispatchAction(app, 'logout')
      expect(logoutListener).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('pb-logout', logoutListener as EventListener)
    }
  })

  // @verifies REQ-0758
  it('opens and confirms cancel-workout dialog', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }

    createApp(app, vi.fn(), createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchAction(app, 'cancel-workout')
    expect(app.state?.confirmDialog.message).toContain('Cancel this workout')

    dispatchAction(app, 'confirm-dialog-confirm')
    await flush()

    expect(orchestratorSpies.cancelWorkout).toHaveBeenCalledTimes(1)
    expect(app.state?.confirmDialog.message).toBe(null)
  })

  // @verifies REQ-0726
  it('opens and confirms delete-latest-set dialog', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchAction(app, 'delete-latest-set')
    expect(app.state?.confirmDialog.message).toBe(
      'Delete the latest completed set?',
    )
    expect(app.state?.confirmDialog.confirmActionLabel).toBe('Delete Set')

    dispatchAction(app, 'confirm-dialog-confirm')
    await flush()

    expect(orchestratorSpies.persistDeleteLatestSet).toHaveBeenCalledTimes(1)
    expect(app.state?.confirmDialog.message).toBe(null)
  })

  // @verifies REQ-0746
  it('returns a confirmed multi-option exercise to selection without persisting immediately', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(async () => ({
      ...secsTrainingPlanOptions,
      exercise_variants: [
        requireFixtureValue(secsTrainingPlanOptions.exercise_variants)[0],
        {
          ...requireFixtureValue(secsTrainingPlanOptions.exercise_variants)[0],
          id: 'opt-secs-unilateral-alt',
          variant_id: 'variant-secs-unilateral-alt',
          variant_name: 'Timed Split Squat Alt',
          station_id: 'station-2',
          station_name: 'Rack 2',
        },
        requireFixtureValue(secsTrainingPlanOptions.exercise_variants)[1],
      ],
    })) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    getFixtureExercise(app).fallbackOptions = [
      {
        id: 'opt-secs-unilateral',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Split Squat',
        exercise_position: 1,
        variant_id: 'variant-secs-unilateral',
        variant_name: 'Timed Split Squat',
        repetition_kind: 'SECS',
        station_id: 'station-1',
        station_name: 'Rack 1',
        station_profile_loads_kg: [10, 15, 20],
        suggested_start_load_kg: 15,
        load_input_mode: 'PER_SIDE',
      },
      {
        id: 'opt-secs-unilateral-alt',
        training_plan_exercise_id: 'tpe-1',
        exercise_name: 'Split Squat',
        exercise_position: 1,
        variant_id: 'variant-secs-unilateral-alt',
        variant_name: 'Timed Split Squat Alt',
        repetition_kind: 'SECS',
        station_id: 'station-2',
        station_name: 'Rack 2',
        station_profile_loads_kg: [10, 15, 20],
        suggested_start_load_kg: 15,
        load_input_mode: 'PER_SIDE',
      },
    ]
    getFixtureExercise(app).completedSets = []
    getFixtureExercise(app).isFallbackOptionConfirmed = true
    getFixtureExercise(app).isSecsTimerRunning = true

    dispatchAction(app, 'return-to-fallback-selection')

    expect(
      app.state?.workoutPlan?.exercises[0]?.isFallbackOptionConfirmed,
    ).toBe(false)
    expect(app.state?.workoutPlan?.exercises[0]?.isSecsTimerRunning).toBe(false)
    expect(orchestratorSpies.persistFallbackSelection).not.toHaveBeenCalled()
  })

  // @verifies REQ-1192
  it('starts REPS with the suggested repetition value with basis NONE', async () => {
    registerPbAppRoot()
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    const response = createSecsModeActiveWorkout(1)
    const exercise = requireFixtureValue(response.workout.exercises[0])
    exercise.completed_sets = []
    exercise.suggested_set = {
      ...exercise.suggested_set,
      set_side: 'LEFT',
      basis: 'NONE',
      repetition_kind: 'REPS',
      repetition_value: 12,
    }
    loadActiveWorkoutMock.mockResolvedValue(response)
    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')
    await flush()

    expect(getFixtureExercise(app).activeSetInput).toEqual({
      loadValue: '15',
      reps: '12',
    })
    expect(
      app
        .querySelector('[data-ui-action="next-set"]')
        ?.hasAttribute('disabled'),
    ).toBe(false)
  })

  // @verifies REQ-1206
  it.each([
    [90, 'try >=1:30'],
    [null, 'SECS'],
  ] as const)(
    'starts the timer at 0:00 with suggested %s seconds and labels it %s',
    async (repetitionValue, label) => {
      registerPbAppRoot()
      const app = document.createElement('pb-app-root') as HTMLElement & {
        state?: AppState
      }
      document.body.append(app)
      const fetchJson = vi.fn(
        async () => secsTrainingPlanOptions,
      ) as unknown as FetchJson
      const response = createSecsModeActiveWorkout(1)
      const exercise = requireFixtureValue(response.workout.exercises[0])
      exercise.completed_sets = []
      exercise.suggested_set = {
        ...exercise.suggested_set,
        set_side: 'LEFT',
        basis: repetitionValue === null ? 'NONE' : 'PROGRESSION',
        repetition_kind: 'SECS',
        repetition_value: repetitionValue,
      }
      loadActiveWorkoutMock.mockResolvedValue(response)
      createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')
      await flush()

      expect(getFixtureExercise(app).activeSetInput).toEqual({
        loadValue: '15',
        reps: '0',
      })
      expect(app.querySelector('#exercise-secs')?.textContent?.trim()).toBe(
        '0:00',
      )
      expect(
        app
          .querySelector('.set-row-field-secs .set-row-field-label')
          ?.textContent?.trim(),
      ).toBe(label)
    },
  )

  // @verifies REQ-0717
  it('enforces reps spinner bounds between 1 and 99', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(async () => ({
      ...secsTrainingPlanOptions,
      exercise_variants: requireFixtureValue(
        secsTrainingPlanOptions.exercise_variants,
      ).map((variant) => ({
        ...variant,
        repetition_kind: 'REPS',
      })),
    })) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    getFixtureExercise(app).activeSet.reps = 99
    getFixtureExercise(app).activeSetInput.reps = '99'
    dispatchAction(app, 'increment-reps')
    expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(99)
    expect(app.state?.workoutPlan?.exercises[0]?.activeSetInput.reps).toBe('99')

    getFixtureExercise(app).activeSet.reps = 1
    getFixtureExercise(app).activeSetInput.reps = '1'
    dispatchAction(app, 'decrement-reps')
    expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(1)
    expect(app.state?.workoutPlan?.exercises[0]?.activeSetInput.reps).toBe('1')

    dispatchInput(app, 'reps-input', '145')
    expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(99)
    expect(app.state?.workoutPlan?.exercises[0]?.activeSetInput.reps).toBe('99')

    dispatchInput(app, 'reps-input', '0')
    expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(1)
    expect(app.state?.workoutPlan?.exercises[0]?.activeSetInput.reps).toBe('1')
  })

  it('applies load picker input to active set state for stable reopen selection', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(async () => ({
      ...secsTrainingPlanOptions,
      exercise_variants: requireFixtureValue(
        secsTrainingPlanOptions.exercise_variants,
      ).map((variant) => ({
        ...variant,
        repetition_kind: 'REPS',
      })),
    })) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    getFixtureExercise(app).activeSet.loadValue = 50
    getFixtureExercise(app).activeSetInput.loadValue = '50'
    dispatchInput(app, 'load-input', '55')
    expect(app.state?.workoutPlan?.exercises[0]?.activeSet.loadValue).toBe(55)
    expect(app.state?.workoutPlan?.exercises[0]?.activeSetInput.loadValue).toBe(
      '55',
    )
  })

  // @verifies REQ-1164
  // @verifies REQ-0742
  // @verifies REQ-1162
  it('confirms postponing, shows save errors, and restores the persisted order on resume', async () => {
    registerPbAppRoot()
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    const initial = createSecsModeActiveWorkout(1)
    const first = requireFixtureValue(initial.workout.exercises[0])
    const second = requireFixtureValue(initial.workout.exercises[1])
    first.completed_sets = []
    const postponed: ActiveWorkoutResponse = {
      workout: {
        ...initial.workout,
        exercises: [
          { ...second, position: 1 },
          { ...first, position: 2 },
        ],
      },
    }
    const postpone = vi
      .fn()
      .mockRejectedValueOnce(new RequestError(409, null))
      .mockImplementationOnce(() => {
        loadActiveWorkoutMock.mockResolvedValue(postponed)
        return Promise.resolve(postponed)
      })
    const api = createActiveWorkoutApiFixture({
      postponeActiveWorkoutExercise: postpone,
    })
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(initial)
    createApp(app, fetchJson, api, () => 'now')
    await flush()

    const button = (action: string) =>
      requireFixtureValue(
        app.querySelector<HTMLButtonElement>(`[data-ui-action="${action}"]`),
      )
    const dialogMessage = () =>
      app.querySelector('pb-confirm-dialog .confirm-dialog-message')

    getFixtureExercise(app).isSecsTimerRunning = true
    dispatchAction(app, 'postpone-exercise')
    expect(dialogMessage()).toBeNull()
    expect(postpone).not.toHaveBeenCalled()
    getFixtureExercise(app).isSecsTimerRunning = false

    button('postpone-exercise').focus()
    button('postpone-exercise').click()
    expect(dialogMessage()?.textContent).toBe(
      'Move this exercise after the next one?',
    )
    expect(button('confirm-dialog-confirm').textContent?.trim()).toBe('Move')
    expect(button('confirm-dialog-dismiss').textContent?.trim()).toBe('Cancel')
    button('confirm-dialog-dismiss').click()
    expect(document.activeElement).toBe(button('postpone-exercise'))
    button('postpone-exercise').click()
    button('confirm-dialog-dismiss').dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
      }),
    )
    expect(dialogMessage()).toBeNull()
    expect(getFixtureExercise(app).name).toBe('Split Squat')
    expect(postpone).not.toHaveBeenCalled()

    button('postpone-exercise').click()
    button('confirm-dialog-confirm').click()
    expect(button('postpone-exercise').disabled).toBe(true)
    await flush()
    expect(app.querySelector('.save-error')?.textContent).toContain(
      'Connection issue',
    )
    expect(getFixtureExercise(app).name).toBe('Split Squat')

    button('postpone-exercise').click()
    button('confirm-dialog-confirm').click()
    await flush()
    expect(postpone).toHaveBeenLastCalledWith('active-1', {
      current_exercise_position: 1,
    })

    const expectPostponedOrder = () => {
      expect(app.querySelector('.exercise-name')?.textContent).toBe(
        'Hollow Hold',
      )
      expect(app.querySelector('.plan-label')?.textContent).toContain('1/2')
      expect(
        getFixtureExercise(app).fallbackOptions.map(({ id }) => id),
      ).toEqual(['opt-secs-stationless'])
      expect(getFixtureExercise(app, 1).name).toBe('Split Squat')
      expect(
        getFixtureExercise(app, 1).fallbackOptions.map(({ id }) => id),
      ).toEqual(['opt-secs-unilateral'])
    }
    expectPostponedOrder()
    await orchestratorSpies.bootstrapStartScreen()
    expectPostponedOrder()
    app.remove()
  })

  // @verifies REQ-0742
  it('blocks next-set and next navigation while SECS timer runs, then allows actions after pause', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    getFixtureExercise(app).completedSets.push({
      setIndex: 1,
      setSide: 'RIGHT',
      loadValue: 30,
      reps: 20,
    })
    getFixtureExercise(app).currentSetIndex = 2
    getFixtureExercise(app).currentSetSide = 'LEFT'

    dispatchAction(app, 'increment-reps')
    expect(app.state?.workoutPlan?.exercises[0]?.isSecsTimerRunning).toBe(true)

    dispatchAction(app, 'next-set')
    dispatchAction(app, 'next-exercise')

    expect(orchestratorSpies.persistActiveSet).not.toHaveBeenCalled()
    expect(
      orchestratorSpies.persistNextExerciseTransition,
    ).not.toHaveBeenCalled()
    expect(app.state?.viewState).toEqual({
      screen: 'exercise',
      exerciseIndex: 0,
    })

    dispatchAction(app, 'increment-reps')
    expect(app.state?.workoutPlan?.exercises[0]?.isSecsTimerRunning).toBe(false)
    getFixtureExercise(app).activeSet.reps = 20

    dispatchAction(app, 'next-set')
    dispatchAction(app, 'next-exercise')

    expect(orchestratorSpies.persistActiveSet).toHaveBeenCalledTimes(1)
    expect(
      orchestratorSpies.persistNextExerciseTransition,
    ).toHaveBeenCalledTimes(1)
    expect(app.state?.viewState).toEqual({
      screen: 'exercise',
      exerciseIndex: 0,
    })
  })

  // @verifies REQ-1211
  it.each([
    {
      action: 'next-exercise',
      exerciseCount: 2,
      message: 'Move to the next exercise anyway?',
      confirmLabel: 'Next Exercise',
      transition: 'persistNextExerciseTransition',
    },
    {
      action: 'finish-workout',
      exerciseCount: 1,
      message: 'Finish the workout anyway?',
      confirmLabel: 'Finish Workout',
      transition: 'finishWorkout',
    },
  ] as const)(
    'asks before $action below the target sets',
    async ({ action, exerciseCount, message, confirmLabel, transition }) => {
      const app = document.createElement('pb-app-root') as HTMLElement & {
        state?: AppState
      }
      document.body.append(app)
      const fetchJson = vi.fn(
        async () => secsTrainingPlanOptions,
      ) as unknown as FetchJson
      loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

      createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

      await flush()

      const exercise = getFixtureExercise(app)
      exercise.completedSets.push({
        setIndex: 1,
        setSide: 'RIGHT',
        loadValue: 30,
        reps: 20,
      })
      exercise.currentSetIndex = 2
      exercise.currentSetSide = 'LEFT'
      exercise.effectiveGuidance = {
        rep_min: null,
        rep_max: null,
        target_sets: 3,
      }
      requireFixtureValue(app.state?.workoutPlan).exercises.splice(
        exerciseCount,
      )
      const button = (name: string) =>
        requireFixtureValue(
          app.querySelector<HTMLButtonElement>(`[data-ui-action="${name}"]`),
        )

      dispatchAction(app, action)

      expect(app.state?.confirmDialog.message).toBe(
        `You've completed 1 of 3 target sets. ${message}`,
      )
      expect(button('confirm-dialog-confirm').textContent?.trim()).toBe(
        confirmLabel,
      )
      expect(button('confirm-dialog-dismiss').textContent?.trim()).toBe(
        'Continue Exercise',
      )

      button('confirm-dialog-dismiss').click()
      expect(app.state?.confirmDialog.message).toBe(null)
      expect(orchestratorSpies[transition]).not.toHaveBeenCalled()

      dispatchAction(app, action)
      button('confirm-dialog-confirm').click()
      expect(orchestratorSpies[transition]).toHaveBeenCalledTimes(1)
      app.remove()
    },
  )

  it('blocks generic next and finish actions while unilateral right side is pending', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchAction(app, 'next-exercise')
    expect(
      orchestratorSpies.persistNextExerciseTransition,
    ).not.toHaveBeenCalled()

    const state = requireFixtureValue(app.state)
    app.state = {
      ...state,
      workoutPlan: {
        ...requireFixtureValue(state.workoutPlan),
        exercises: [getFixtureExercise(app)],
      },
    }

    dispatchAction(app, 'finish-workout')
    expect(orchestratorSpies.finishWorkout).not.toHaveBeenCalled()
  })

  // @verifies REQ-0742
  it('blocks previous navigation while SECS timer runs and resumes safely after pause', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(2))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchAction(app, 'increment-reps')
    expect(app.state?.workoutPlan?.exercises[1]?.isSecsTimerRunning).toBe(true)

    dispatchAction(app, 'previous-exercise')
    expect(app.state?.viewState).toEqual({
      screen: 'exercise',
      exerciseIndex: 1,
    })

    dispatchAction(app, 'increment-reps')
    expect(app.state?.workoutPlan?.exercises[1]?.isSecsTimerRunning).toBe(false)

    dispatchAction(app, 'previous-exercise')
    expect(
      orchestratorSpies.persistPreviousExerciseTransition,
    ).toHaveBeenCalledTimes(1)
  })

  // @verifies REQ-0750
  it('uses persisted reopen transition when moving back from an untouched exercise', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(2))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchAction(app, 'previous-exercise')

    expect(
      orchestratorSpies.persistPreviousExerciseTransition,
    ).toHaveBeenCalledTimes(1)
  })

  // @verifies REQ-0750
  it('uses persisted reopen transition when the current untouched exercise has skippedAt omitted', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(2))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    Reflect.deleteProperty(getFixtureExercise(app, 1), 'skippedAt')

    dispatchAction(app, 'previous-exercise')

    expect(
      orchestratorSpies.persistPreviousExerciseTransition,
    ).toHaveBeenCalledTimes(1)
  })

  // @verifies REQ-0750
  it('uses persisted reopen transition when the previous untouched exercise was skipped', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(2))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    getFixtureExercise(app).completedSets = []
    getFixtureExercise(app).skippedAt = '2026-02-01T09:10:00Z'

    dispatchAction(app, 'previous-exercise')

    expect(
      orchestratorSpies.persistPreviousExerciseTransition,
    ).toHaveBeenCalledTimes(1)
  })

  // @verifies REQ-0744
  it('parses m:ss input from single SECS field', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchInput(app, 'secs-input', '0:01')
    expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(1)

    dispatchInput(app, 'secs-input', '2:05')
    expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(125)
  })

  // @verifies REQ-0740, REQ-0741
  it('increments SECS value from 0:00 to 0:01 after one second while running', async () => {
    vi.useFakeTimers()
    try {
      const app = document.createElement('pb-app-root') as HTMLElement & {
        state?: AppState
      }
      const fetchJson = vi.fn(
        async () => secsTrainingPlanOptions,
      ) as unknown as FetchJson
      loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

      registerPbAppRoot()
      document.body.append(app)

      createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

      await flush()

      dispatchInput(app, 'secs-input', '0:00')
      expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(0)

      dispatchAction(app, 'increment-reps')
      expect(app.state?.workoutPlan?.exercises[0]?.isSecsTimerRunning).toBe(
        true,
      )

      const screenBeforeTick = app.querySelector('pb-exercise-screen')
      const pauseButtonBeforeTick = app.querySelector(
        '[data-ui-action="increment-reps"]',
      )

      vi.advanceTimersByTime(1000)

      expect(app.state?.workoutPlan?.exercises[0]?.activeSet.reps).toBe(1)
      expect(app.state?.workoutPlan?.exercises[0]?.activeSetInput.reps).toBe(
        '1',
      )
      expect(app.querySelector('#exercise-secs')?.textContent?.trim()).toBe(
        '0:01',
      )
      expect(app.querySelector('pb-exercise-screen')).toBe(screenBeforeTick)
      expect(app.querySelector('[data-ui-action="increment-reps"]')).toBe(
        pauseButtonBeforeTick,
      )
    } finally {
      vi.useRealTimers()
    }
  })

  // @verifies REQ-0743
  it('blocks next-set when SECS value is zero and allows once above zero', async () => {
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    const fetchJson = vi.fn(
      async () => secsTrainingPlanOptions,
    ) as unknown as FetchJson
    loadActiveWorkoutMock.mockResolvedValue(createSecsModeActiveWorkout(1))

    createApp(app, fetchJson, createActiveWorkoutApiFixture(), () => 'now')

    await flush()

    dispatchInput(app, 'secs-input', '0:00')
    dispatchAction(app, 'next-set')
    expect(orchestratorSpies.persistActiveSet).not.toHaveBeenCalled()

    dispatchInput(app, 'secs-input', '0:01')
    dispatchAction(app, 'next-set')
    expect(orchestratorSpies.persistActiveSet).toHaveBeenCalledTimes(1)
  })
  it.each(['Cancel', 'Escape'] as const)(
    'exits a Variant after %s discards staged compatibility unless a field remains dirty',
    async (dismiss) => {
      registerPbAppRoot()
      const app = document.createElement('pb-app-root') as HTMLElement & {
        state?: AppState
      }
      document.body.append(app)
      loadExerciseSummariesMock.mockResolvedValue([
        {
          id: 'exercise-1',
          name: 'Cable Row',
          status: 'active',
          variant_count: 1,
        },
      ])
      loadConfiguratorExerciseVariantsMock.mockResolvedValue([
        {
          id: 'variant-1',
          exercise_id: 'exercise-1',
          name: 'Pronated',
          status: 'new',
          requires_station: true,
          load_input_mode: 'TOTAL',
          set_tracking_mode: 'BILATERAL',
          repetition_kind: 'REPS',
        },
      ])
      loadConfiguratorExerciseVariantCompatibilitiesMock.mockResolvedValue({
        exercise_id: 'exercise-1',
        variant_id: 'variant-1',
        enabled_stations: [],
        eligible_stations: [
          {
            gym_id: 'gym-1',
            gym_name: 'North Gym',
            station_id: 'station-1',
            station_name: 'Cable Tower',
          },
        ],
      })
      reconcileConfiguratorExerciseVariantCompatibilitiesMock.mockResolvedValue(
        {
          exercise_id: 'exercise-1',
          variant_id: 'variant-1',
          enabled_stations: [
            {
              gym_id: 'gym-1',
              gym_name: 'North Gym',
              station_id: 'station-1',
              station_name: 'Cable Tower',
            },
          ],
          eligible_stations: [
            {
              gym_id: 'gym-1',
              gym_name: 'North Gym',
              station_id: 'station-1',
              station_name: 'Cable Tower',
            },
          ],
        },
      )
      createApp(app)
      await flush()
      dispatchSideMenuAction(app, 'navigate-configurator-exercises')
      await flush()
      dispatchActionWithDetail(app, {
        action: 'open-configurator-exercise-detail',
        payload: { exerciseId: 'exercise-1' },
      })
      await flush()
      dispatchActionWithDetail(app, {
        action: 'open-configurator-exercise-variant-detail',
        payload: { exerciseId: 'exercise-1', variantId: 'variant-1' },
      })
      await flush()

      expect(app.state?.viewState).toEqual({
        screen: 'configurator-exercise-variant-detail',
        exerciseId: 'exercise-1',
        variantId: 'variant-1',
      })

      const editor = () =>
        app.querySelector('pb-configurator-exercise-variant-editor-screen')!
      const stageAndDismiss = () => {
        ;(
          editor().querySelector(
            '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
          ) as HTMLButtonElement
        ).click()
        ;(
          editor().querySelector(
            '[data-station-id="station-1"]',
          ) as HTMLButtonElement
        ).click()
        if (dismiss === 'Cancel') {
          ;(
            editor().querySelector(
              '[data-ui-action="dismiss-configurator-exercise-variant-compatibility-picker"]',
            ) as HTMLButtonElement
          ).click()
        } else {
          editor().dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
          )
        }
      }
      stageAndDismiss()
      ;(
        editor().querySelector('[aria-label="Back"]') as HTMLButtonElement
      ).click()
      expect(app.state?.configuratorExitGuard).toBeNull()
      expect(app.state?.viewState).toEqual({
        screen: 'configurator-exercise-detail',
        exerciseId: 'exercise-1',
      })
      dispatchActionWithDetail(app, {
        action: 'open-configurator-exercise-variant-detail',
        payload: { exerciseId: 'exercise-1', variantId: 'variant-1' },
      })
      await flush()
      const name = editor().querySelector<HTMLInputElement>(
        '[data-field="name"]',
      )!
      name.value = 'Neutral'
      name.dispatchEvent(new Event('input', { bubbles: true }))
      stageAndDismiss()
      ;(
        editor().querySelector('[aria-label="Back"]') as HTMLButtonElement
      ).click()
      expect(app.state?.configuratorExitGuard).toEqual({
        source: 'configurator-exercise-variant-detail',
      })
      dispatchAction(app, 'continue-configurator-draft-editing')
      const reverted = editor().querySelector<HTMLInputElement>(
        '[data-field="name"]',
      )!
      reverted.value = 'Pronated'
      reverted.dispatchEvent(new Event('input', { bubbles: true }))
      ;(
        editor().querySelector('[aria-label="Back"]') as HTMLButtonElement
      ).click()
      expect(app.state?.configuratorExitGuard).toBeNull()
      expect(app.state?.viewState).toEqual({
        screen: 'configurator-exercise-detail',
        exerciseId: 'exercise-1',
      })
      dispatchActionWithDetail(app, {
        action: 'open-configurator-exercise-variant-detail',
        payload: { exerciseId: 'exercise-1', variantId: 'variant-1' },
      })
      await flush()
      ;(
        editor().querySelector(
          '[data-ui-action="open-configurator-exercise-variant-compatibility-picker"]',
        ) as HTMLButtonElement
      ).click()
      ;(
        editor().querySelector(
          '[data-station-id="station-1"]',
        ) as HTMLButtonElement
      ).click()
      ;(
        editor().querySelector(
          '[data-ui-action="save-configurator-exercise-variant-compatibilities"]',
        ) as HTMLButtonElement
      ).click()
      await flush()
      expect(
        reconcileConfiguratorExerciseVariantCompatibilitiesMock,
      ).toHaveBeenCalled()
      dispatchAction(
        app,
        'navigate-back-from-configurator-exercise-variant-detail',
      )
      expect(app.state?.configuratorExitGuard).toBeNull()
      expect(app.state?.viewState).toEqual({
        screen: 'configurator-exercise-detail',
        exerciseId: 'exercise-1',
      })
    },
  )

  it.each(['Cancel', 'Escape'] as const)(
    'exits a Station after %s discards staged compatibility unless a field remains dirty',
    async (dismiss) => {
      registerPbAppRoot()
      const app = document.createElement('pb-app-root') as HTMLElement & {
        state?: AppState
      }
      document.body.append(app)
      loadGymSummariesMock.mockResolvedValue([
        { id: 'gym-1', name: 'Downtown', status: 'active' },
      ])
      loadConfiguratorStationsMock.mockResolvedValue([
        {
          id: 'station-1',
          gym_id: 'gym-1',
          name: 'Rack',
          status: 'new',
          load_profile: { id: 'profile-1', name: 'Barbell', status: 'active' },
        },
      ])
      loadLoadProfileSummariesMock.mockResolvedValue([
        {
          id: 'profile-1',
          name: 'Barbell',
          status: 'active',
          definition_kind: 'fixed_list',
          weight_unit: 'KG',
          station_count: 1,
        },
      ])
      loadConfiguratorStationCompatibilitiesMock.mockResolvedValue({
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [],
        eligible_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Squat',
            variant_id: 'variant-1',
            variant_name: 'Back Squat',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      })
      reconcileConfiguratorStationCompatibilitiesMock.mockResolvedValue({
        gym_id: 'gym-1',
        station_id: 'station-1',
        enabled_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Squat',
            variant_id: 'variant-1',
            variant_name: 'Back Squat',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
        eligible_variants: [
          {
            exercise_id: 'exercise-1',
            exercise_name: 'Squat',
            variant_id: 'variant-1',
            variant_name: 'Back Squat',
            repetition_kind: 'REPS',
            load_input_mode: 'TOTAL',
            set_tracking_mode: 'BILATERAL',
          },
        ],
      })
      createApp(app)
      await flush()
      dispatchSideMenuAction(app, 'navigate-configurator-gyms')
      await flush()
      dispatchActionWithDetail(app, {
        action: 'open-configurator-gym-detail',
        payload: { gymId: 'gym-1' },
      })
      await flush()
      dispatchActionWithDetail(app, {
        action: 'open-configurator-station-detail',
        payload: { stationId: 'station-1' },
      })
      await flush()

      expect(app.state?.viewState).toEqual({
        screen: 'configurator-station-detail',
        gymId: 'gym-1',
        stationId: 'station-1',
      })

      const editor = () =>
        app.querySelector('pb-configurator-station-editor-screen')!
      const stageAndDismiss = () => {
        ;(
          editor().querySelector(
            '[data-ui-action="open-configurator-station-compatibility-picker"]',
          ) as HTMLButtonElement
        ).click()
        ;(
          editor().querySelector(
            '[data-variant-id="variant-1"]',
          ) as HTMLButtonElement
        ).click()
        if (dismiss === 'Cancel') {
          ;(
            editor().querySelector(
              '[data-ui-action="dismiss-configurator-station-compatibility-picker"]',
            ) as HTMLButtonElement
          ).click()
        } else {
          editor().dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
          )
        }
      }
      stageAndDismiss()
      ;(
        editor().querySelector('[aria-label="Back"]') as HTMLButtonElement
      ).click()
      expect(app.state?.configuratorExitGuard).toBeNull()
      expect(app.state?.viewState).toEqual({
        screen: 'configurator-gym-detail',
        gymId: 'gym-1',
      })
      dispatchActionWithDetail(app, {
        action: 'open-configurator-station-detail',
        payload: { stationId: 'station-1' },
      })
      await flush()
      const name = editor().querySelector<HTMLInputElement>(
        '[data-field="name"]',
      )!
      name.value = 'New Rack'
      name.dispatchEvent(new Event('input', { bubbles: true }))
      stageAndDismiss()
      ;(
        editor().querySelector('[aria-label="Back"]') as HTMLButtonElement
      ).click()
      expect(app.state?.configuratorExitGuard).toEqual({
        source: 'configurator-station-detail',
      })
      dispatchAction(app, 'continue-configurator-draft-editing')
      const reverted = editor().querySelector<HTMLInputElement>(
        '[data-field="name"]',
      )!
      reverted.value = 'Rack'
      reverted.dispatchEvent(new Event('input', { bubbles: true }))
      ;(
        editor().querySelector('[aria-label="Back"]') as HTMLButtonElement
      ).click()
      expect(app.state?.configuratorExitGuard).toBeNull()
      expect(app.state?.viewState).toEqual({
        screen: 'configurator-gym-detail',
        gymId: 'gym-1',
      })
      dispatchActionWithDetail(app, {
        action: 'open-configurator-station-detail',
        payload: { stationId: 'station-1' },
      })
      await flush()
      ;(
        editor().querySelector(
          '[data-ui-action="open-configurator-station-compatibility-picker"]',
        ) as HTMLButtonElement
      ).click()
      ;(
        editor().querySelector(
          '[data-variant-id="variant-1"]',
        ) as HTMLButtonElement
      ).click()
      ;(
        editor().querySelector(
          '[data-ui-action="save-configurator-station-compatibilities"]',
        ) as HTMLButtonElement
      ).click()
      await flush()
      expect(reconcileConfiguratorStationCompatibilitiesMock).toHaveBeenCalled()
      dispatchAction(app, 'navigate-back-from-configurator-station-detail')
      expect(app.state?.configuratorExitGuard).toBeNull()
      expect(app.state?.viewState).toEqual({
        screen: 'configurator-gym-detail',
        gymId: 'gym-1',
      })
    },
  )

  it('clears a saved Variant draft when another Variant editor mounts', async () => {
    registerPbAppRoot()
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    const variant = {
      id: 'variant-1',
      exercise_id: 'exercise-1',
      name: 'Pronated',
      status: 'new' as const,
      requires_station: true,
      load_input_mode: 'TOTAL' as const,
      set_tracking_mode: 'BILATERAL' as const,
      repetition_kind: 'REPS' as const,
    }
    loadExerciseSummariesMock.mockResolvedValue([
      {
        id: 'exercise-1',
        name: 'Cable Row',
        status: 'active',
        variant_count: 1,
      },
    ])
    loadConfiguratorExerciseVariantsMock.mockResolvedValue([variant])
    updateConfiguratorExerciseVariantMock.mockResolvedValue({
      ...variant,
      name: 'Neutral',
    })
    createApp(app)
    await flush()
    dispatchSideMenuAction(app, 'navigate-configurator-exercises')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-exercise-detail',
      payload: { exerciseId: 'exercise-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-exercise-variant-detail',
      payload: { exerciseId: 'exercise-1', variantId: 'variant-1' },
    })
    await flush()
    const name = app.querySelector<HTMLInputElement>(
      'pb-configurator-exercise-variant-editor-screen [data-field="name"]',
    )!
    name.value = 'Neutral'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      app.querySelector(
        'pb-configurator-exercise-variant-editor-screen [data-ui-action="save-configurator-exercise-variant"]',
      ) as HTMLButtonElement
    ).click()
    await flush()
    expect(updateConfiguratorExerciseVariantMock).toHaveBeenCalled()
    dispatchActionWithDetail(app, {
      action: 'start-configurator-exercise-variant-create',
      payload: { exerciseId: 'exercise-1' },
    })
    dispatchAction(
      app,
      'navigate-back-from-configurator-exercise-variant-detail',
    )
    expect(app.state?.configuratorExitGuard).toBeNull()
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-exercise-detail',
      exerciseId: 'exercise-1',
    })
  })

  it('clears a saved Station draft when another Station editor mounts', async () => {
    registerPbAppRoot()
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    const station = {
      id: 'station-1',
      gym_id: 'gym-1',
      name: 'Rack',
      status: 'new' as const,
      load_profile: {
        id: 'profile-1',
        name: 'Barbell',
        status: 'active' as const,
      },
    }
    loadGymSummariesMock.mockResolvedValue([
      { id: 'gym-1', name: 'Downtown', status: 'active' },
    ])
    loadConfiguratorStationsMock.mockResolvedValue([station])
    loadLoadProfileSummariesMock.mockResolvedValue([
      {
        id: 'profile-1',
        name: 'Barbell',
        status: 'active',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 1,
      },
    ])
    updateConfiguratorStationMock.mockResolvedValue({
      ...station,
      name: 'New Rack',
    })
    createApp(app)
    await flush()
    dispatchSideMenuAction(app, 'navigate-configurator-gyms')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-gym-detail',
      payload: { gymId: 'gym-1' },
    })
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-station-detail',
      payload: { stationId: 'station-1' },
    })
    await flush()
    const name = app.querySelector<HTMLInputElement>(
      'pb-configurator-station-editor-screen [data-field="name"]',
    )!
    name.value = 'New Rack'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      app.querySelector(
        'pb-configurator-station-editor-screen [data-ui-action="save-configurator-station"]',
      ) as HTMLButtonElement
    ).click()
    await flush()
    expect(updateConfiguratorStationMock).toHaveBeenCalled()
    dispatchAction(app, 'start-configurator-station-create')
    dispatchAction(app, 'navigate-back-from-configurator-station-detail')
    expect(app.state?.configuratorExitGuard).toBeNull()
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-gym-detail',
      gymId: 'gym-1',
    })
  })

  it('clears a saved Load Profile draft when another Load Profile editor mounts', async () => {
    registerPbAppRoot()
    const app = document.createElement('pb-app-root') as HTMLElement & {
      state?: AppState
    }
    document.body.append(app)
    loadLoadProfileSummariesMock.mockResolvedValue([
      {
        id: 'profile-1',
        name: 'Alpha Draft',
        status: 'new',
        definition_kind: 'fixed_list',
        weight_unit: 'KG',
        station_count: 0,
      },
    ])
    createApp(app)
    await flush()
    dispatchSideMenuAction(app, 'navigate-configurator-load-profiles')
    await flush()
    dispatchActionWithDetail(app, {
      action: 'open-configurator-load-profile-detail',
      payload: { loadProfileId: 'profile-1' },
    })
    await flush()
    const name = app.querySelector<HTMLInputElement>(
      'pb-configurator-load-profile-editor-screen [data-field="name"]',
    )!
    name.value = 'Alpha Updated'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    ;(
      app.querySelector(
        'pb-configurator-load-profile-editor-screen [data-ui-action="save-load-profile"]',
      ) as HTMLButtonElement
    ).click()
    await flush()
    expect(updateLoadProfileMock).toHaveBeenCalled()
    dispatchAction(app, 'start-configurator-load-profile-create')
    dispatchAction(app, 'navigate-back-from-configurator-load-profile-detail')
    expect(app.state?.configuratorExitGuard).toBeNull()
    expect(app.state?.viewState).toEqual({
      screen: 'configurator-load-profiles',
    })
  })
})
