import {
  type ExerciseVariantDetailScreenState,
  pbExerciseVariantDetailScreenTag,
} from './pb-exercise-variant-detail-screen'
import {
  type ExercisesScreenState,
  pbExercisesScreenTag,
} from './pb-exercises-screen'
import {
  type GymDetailScreenState,
  pbGymDetailScreenTag,
} from './pb-gym-detail-screen'
import { type GymsScreenState, pbGymsScreenTag } from './pb-gyms-screen'
import {
  type HistoryScreenState,
  pbHistoryScreenTag,
} from './pb-history-screen'
import {
  type ProgressScreenState,
  pbProgressScreenTag,
} from './pb-progress-screen'
import {
  pbStationDetailScreenTag,
  type StationDetailScreenState,
} from './pb-station-detail-screen'
import {
  pbTrainingPlanDetailScreenTag,
  type TrainingPlanDetailScreenState,
} from './pb-training-plan-detail-screen'
import {
  pbTrainingPlanExerciseDetailScreenTag,
  type TrainingPlanExerciseDetailScreenState,
} from './pb-training-plan-exercise-detail-screen'
import {
  pbTrainingPlansScreenTag,
  type TrainingPlansScreenState,
} from './pb-training-plans-screen'
import {
  pbWorkoutDetailScreenTag,
  type WorkoutDetailScreenState,
} from './pb-workout-detail-screen'
import {
  createScreenElement,
  type ScreenFactories,
} from './pb-app-root-screen-factory'
import type { AppState, ViewState } from './workout-types'

type LibraryScreenKind =
  | 'history'
  | 'progress'
  | 'exercises'
  | 'gyms'
  | 'training-plans'
  | 'training-plan-detail'
  | 'training-plan-exercise-detail'
  | 'gym-detail'
  | 'station-detail'
  | 'exercise-variant-detail'
  | 'workout-detail'

type VariantNames = {
  exerciseName: string
  variantName: string
  variantId: string
}

type VariantDetailView = Extract<
  ViewState,
  { screen: 'exercise-variant-detail' }
>

const trainingPlanDetailState = (
  state: AppState,
  view: {
    trainingPlanId: string
    selectedGymId: string | null
    selectedVersionNumber: number | null
  },
): AppState['trainingPlanDetailScreen'] | null =>
  state.trainingPlanDetailScreen.trainingPlanId === view.trainingPlanId &&
  state.trainingPlanDetailScreen.selectedGymId === view.selectedGymId &&
  state.trainingPlanDetailScreen.selectedVersionNumber ===
    view.selectedVersionNumber
    ? state.trainingPlanDetailScreen
    : null

const gymVariantNames = (state: AppState): VariantNames[] =>
  state.gymDetailScreen.detail?.exercise_groups.flatMap((group) =>
    group.variants.map((variant) => ({
      exerciseName: group.exercise_name,
      variantName: variant.variant_name,
      variantId: variant.variant_id,
    })),
  ) ?? []

const stationVariantNames = (state: AppState): VariantNames[] =>
  state.stationDetailScreen.detail?.suitable_variant_groups.flatMap((group) =>
    group.variants.map((variant) => ({
      exerciseName: group.exercise_name,
      variantName: variant.variant_name,
      variantId: variant.variant_id,
    })),
  ) ?? []

const trainingPlanVariantNames = (state: AppState): VariantNames[] =>
  state.trainingPlanDetailScreen.detail?.exercises.flatMap((exercise) =>
    exercise.variants.map((variant) => ({
      exerciseName: exercise.exercise_name,
      variantName: variant.variant_name,
      variantId: variant.variant_id,
    })),
  ) ?? []

const variantNamesByReturnScreen: Partial<
  Record<
    NonNullable<VariantDetailView['returnScreen']>,
    (state: AppState) => VariantNames[]
  >
> = {
  'gym-detail': gymVariantNames,
  'station-detail': stationVariantNames,
  'training-plan-exercise-detail': trainingPlanVariantNames,
}

const returnScreenVariantNames = (
  state: AppState,
  view: VariantDetailView,
): VariantNames | null => {
  const variantNames = view.returnScreen
    ? variantNamesByReturnScreen[view.returnScreen]
    : undefined
  return (
    variantNames?.(state).find(
      (variant) => variant.variantId === view.variantId,
    ) ?? null
  )
}

const gymDetailState = (
  state: AppState,
  gymId: string,
): GymDetailScreenState => {
  const detailState =
    state.gymDetailScreen.gymId === gymId ? state.gymDetailScreen : null
  return {
    gymId,
    detail: detailState ? detailState.detail : null,
    activeSheet: state.gymDetailScreen.activeSheet,
    isLoading: detailState ? detailState.isLoading : false,
    errorMessage: detailState ? detailState.errorMessage : null,
    stationChooser: detailState ? detailState.stationChooser : null,
  }
}

export const libraryScreenFactories: ScreenFactories<LibraryScreenKind> = {
  history: (state) =>
    createScreenElement<HistoryScreenState>(pbHistoryScreenTag, {
      workouts: state.historyScreen.workouts,
      isLoading: state.historyScreen.isLoading,
      errorMessage: state.historyScreen.errorMessage,
      restoreWorkoutId: state.historyScreen.restoreWorkoutId,
    }),

  progress: (state) =>
    createScreenElement<ProgressScreenState>(pbProgressScreenTag, {
      workouts: state.progressScreen.workouts,
      isLoading: state.progressScreen.isLoading,
      errorMessage: state.progressScreen.errorMessage,
      selectedWorkoutId: state.progressScreen.selectedWorkoutId ?? null,
    }),

  exercises: (state) =>
    createScreenElement<ExercisesScreenState>(pbExercisesScreenTag, {
      groups: state.exercisesScreen.groups,
      isLoading: state.exercisesScreen.isLoading,
      errorMessage: state.exercisesScreen.errorMessage,
      restoreScrollY: state.exercisesScreen.restoreScrollY,
    }),

  gyms: (state) =>
    createScreenElement<GymsScreenState>(pbGymsScreenTag, {
      gyms: state.gymsScreen.gyms,
      isLoading: state.gymsScreen.isLoading,
      errorMessage: state.gymsScreen.errorMessage,
    }),

  'training-plans': (state) =>
    createScreenElement<TrainingPlansScreenState>(pbTrainingPlansScreenTag, {
      trainingPlans: state.trainingPlansScreen.trainingPlans,
      isLoading: state.trainingPlansScreen.isLoading,
      errorMessage: state.trainingPlansScreen.errorMessage,
    }),

  'training-plan-detail': (state, view) => {
    const detailState = trainingPlanDetailState(state, view)
    return createScreenElement<TrainingPlanDetailScreenState>(
      pbTrainingPlanDetailScreenTag,
      {
        trainingPlanId: view.trainingPlanId,
        selectedGymId: view.selectedGymId,
        selectedVersionNumber: view.selectedVersionNumber,
        detail: detailState?.detail ?? null,
        gyms: state.startScreen.gyms,
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
      },
    )
  },

  'training-plan-exercise-detail': (state, view) => {
    const { trainingPlanId, trainingPlanExerciseId, selectedGymId } = view
    const detailState = trainingPlanDetailState(state, view)
    const detail = detailState?.detail ?? null
    const selectedGym =
      selectedGymId === null
        ? null
        : (state.startScreen.gyms.find((gym) => gym.id === selectedGymId) ??
          null)
    return createScreenElement<TrainingPlanExerciseDetailScreenState>(
      pbTrainingPlanExerciseDetailScreenTag,
      {
        trainingPlanId,
        trainingPlanExerciseId,
        selectedGymId,
        selectedGymName: selectedGym?.name ?? null,
        planName: detail?.name ?? null,
        exercise:
          detail?.exercises.find(
            (exercise) =>
              exercise.training_plan_exercise_id === trainingPlanExerciseId,
          ) ?? null,
        totalExercises: detail?.exercises.length ?? 0,
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
      },
    )
  },

  'gym-detail': (state, { gymId }) =>
    createScreenElement<GymDetailScreenState>(
      pbGymDetailScreenTag,
      gymDetailState(state, gymId),
    ),

  'station-detail': (state, view) => {
    const { gymId, stationId } = view
    const stationDetailState =
      state.stationDetailScreen.gymId === gymId &&
      state.stationDetailScreen.stationId === stationId
        ? state.stationDetailScreen
        : null
    const selectedStation =
      state.gymDetailScreen.detail?.stations.find(
        (station) => station.id === stationId,
      ) ?? null
    return createScreenElement<StationDetailScreenState>(
      pbStationDetailScreenTag,
      {
        gymId,
        stationId,
        stationName:
          stationDetailState?.detail?.station_name ??
          selectedStation?.name ??
          null,
        detail: stationDetailState?.detail ?? null,
        isLoading: stationDetailState?.isLoading ?? false,
        errorMessage: stationDetailState?.errorMessage ?? null,
        loadProfilePopupOpen: stationDetailState?.loadProfilePopupOpen ?? false,
        backLabel:
          view.returnScreen === 'training-plan-exercise-detail'
            ? 'Back to exercise in plan'
            : 'Back to gym detail',
      },
    )
  },

  'exercise-variant-detail': (state, view) => {
    const selectedRow =
      state.exercisesScreen.groups
        .flatMap((group) => group.rows)
        .find((row) => row.variant_id === view.variantId) ?? null
    const returnVariant = returnScreenVariantNames(state, view)
    return createScreenElement<ExerciseVariantDetailScreenState>(
      pbExerciseVariantDetailScreenTag,
      {
        variantId: view.variantId,
        row: selectedRow,
        fallbackExerciseName:
          view.fallbackExerciseName ?? returnVariant?.exerciseName ?? null,
        fallbackVariantName:
          view.fallbackVariantName ?? returnVariant?.variantName ?? null,
      },
    )
  },

  'workout-detail': (state, view) => {
    const detailState =
      state.workoutDetailScreen?.workoutId === view.workoutId
        ? state.workoutDetailScreen
        : null
    return createScreenElement<WorkoutDetailScreenState>(
      pbWorkoutDetailScreenTag,
      {
        workoutId: view.workoutId,
        detail: detailState?.detail ?? null,
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
        enableVariantRowNavigation: true,
        returnScreen: view.returnScreen,
      },
    )
  },
}
