import {
  type ConfiguratorExerciseEditorScreenState,
  pbConfiguratorExerciseEditorScreenTag,
} from './pb-configurator-exercise-editor-screen'
import {
  type ConfiguratorExerciseVariantEditorScreenState,
  pbConfiguratorExerciseVariantEditorScreenTag,
} from './pb-configurator-exercise-variant-editor-screen'
import {
  type ConfiguratorExercisesScreenState,
  pbConfiguratorExercisesScreenTag,
} from './pb-configurator-exercises-screen'
import {
  type ConfiguratorGymEditorScreenState,
  pbConfiguratorGymEditorScreenTag,
} from './pb-configurator-gym-editor-screen'
import {
  type ConfiguratorGymsScreenState,
  pbConfiguratorGymsScreenTag,
} from './pb-configurator-gyms-screen'
import {
  type ConfiguratorLoadProfileEditorScreenState,
  pbConfiguratorLoadProfileEditorScreenTag,
} from './pb-configurator-load-profile-editor-screen'
import {
  type ConfiguratorLoadProfilesScreenState,
  pbConfiguratorLoadProfilesScreenTag,
} from './pb-configurator-load-profiles-screen'
import {
  type ConfiguratorOverviewScreenState,
  pbConfiguratorOverviewScreenTag,
} from './pb-configurator-overview-screen'
import {
  type ConfiguratorStationEditorScreenState,
  pbConfiguratorStationEditorScreenTag,
} from './pb-configurator-station-editor-screen'
import {
  type ConfiguratorTrainingPlanEditorScreenState,
  pbConfiguratorTrainingPlanEditorScreenTag,
} from './pb-configurator-training-plan-editor-screen'
import {
  type ConfiguratorTrainingPlansScreenState,
  pbConfiguratorTrainingPlansScreenTag,
} from './pb-configurator-training-plans-screen'
import {
  createScreenElement,
  type ScreenFactories,
} from './pb-app-root-screen-factory'
import type { AppState } from './workout-types'

type ConfiguratorScreenKind =
  | 'configurator-overview'
  | 'configurator-load-profiles'
  | 'configurator-load-profile-detail'
  | 'configurator-gym-detail'
  | 'configurator-station-detail'
  | 'configurator-gyms'
  | 'configurator-exercises'
  | 'configurator-training-plans'
  | 'configurator-training-plan-detail'
  | 'configurator-exercise-detail'
  | 'configurator-exercise-variant-detail'

const emptyOverviewState: ConfiguratorOverviewScreenState = {
  counts: {
    loadProfiles: 0,
    gyms: 0,
    stations: 0,
    exercises: 0,
    exerciseVariants: 0,
    trainingPlans: 0,
  },
  isLoading: false,
  errorMessage: null,
}

const exerciseDetailVariants = (
  state: AppState,
  exerciseId: string | null,
): ConfiguratorExerciseEditorScreenState['variants'] => {
  if (
    exerciseId === null ||
    state.configuratorExerciseDetailScreen?.exerciseId !== exerciseId
  ) {
    return []
  }
  return state.configuratorExerciseDetailScreen.variants
}

const stationCompatibilityState = (
  state: AppState,
  gymId: string,
  stationId: string | null,
): AppState['configuratorStationCompatibilityScreen'] | null =>
  stationId !== null &&
  state.configuratorStationCompatibilityScreen?.gymId === gymId &&
  state.configuratorStationCompatibilityScreen.stationId === stationId
    ? state.configuratorStationCompatibilityScreen
    : null

const exerciseVariantCompatibilityState = (
  state: AppState,
  exerciseId: string,
  variantId: string | null,
): AppState['configuratorExerciseVariantCompatibilityScreen'] | null =>
  variantId !== null &&
  state.configuratorExerciseVariantCompatibilityScreen?.exerciseId ===
    exerciseId &&
  state.configuratorExerciseVariantCompatibilityScreen.variantId === variantId
    ? state.configuratorExerciseVariantCompatibilityScreen
    : null

export const configuratorScreenFactories: ScreenFactories<ConfiguratorScreenKind> =
  {
    'configurator-overview': (state) =>
      createScreenElement<ConfiguratorOverviewScreenState>(
        pbConfiguratorOverviewScreenTag,
        state.configuratorOverviewScreen ?? emptyOverviewState,
      ),

    'configurator-load-profiles': (state) =>
      createScreenElement<ConfiguratorLoadProfilesScreenState>(
        pbConfiguratorLoadProfilesScreenTag,
        {
          mode: 'list',
          loadProfiles:
            state.configuratorLoadProfilesScreen?.loadProfiles ?? [],
          selectedLoadProfile: null,
          isLoading: state.configuratorLoadProfilesScreen?.isLoading ?? false,
          errorMessage:
            state.configuratorLoadProfilesScreen?.errorMessage ?? null,
        },
      ),

    'configurator-load-profile-detail': (state, { loadProfileId }) => {
      const detailState =
        loadProfileId === null ||
        state.configuratorLoadProfileDetailScreen?.loadProfileId ===
          loadProfileId
          ? state.configuratorLoadProfileDetailScreen
          : null
      return createScreenElement<ConfiguratorLoadProfileEditorScreenState>(
        pbConfiguratorLoadProfileEditorScreenTag,
        {
          mode: loadProfileId === null ? 'create' : 'edit',
          loadProfiles:
            state.configuratorLoadProfilesScreen?.loadProfiles ?? [],
          detail: loadProfileId === null ? null : (detailState?.detail ?? null),
          isLoading: detailState?.isLoading ?? false,
          errorMessage: detailState?.errorMessage ?? null,
        },
      )
    },

    'configurator-gym-detail': (state, { gymId }) => {
      const detailState =
        gymId === null || state.configuratorGymDetailScreen?.gymId === gymId
          ? state.configuratorGymDetailScreen
          : null
      return createScreenElement<ConfiguratorGymEditorScreenState>(
        pbConfiguratorGymEditorScreenTag,
        {
          mode: gymId === null ? 'create' : 'edit',
          gyms: state.configuratorGymsScreen?.gyms ?? [],
          detail: gymId === null ? null : (detailState?.detail ?? null),
          stations: detailState?.stations ?? [],
          isLoading: detailState?.isLoading ?? false,
          errorMessage: detailState?.errorMessage ?? null,
        },
      )
    },

    'configurator-station-detail': (state, { gymId, stationId }) => {
      const station =
        stationId === null
          ? null
          : (state.configuratorGymDetailScreen?.stations?.find(
              (entry) => entry.id === stationId,
            ) ?? null)
      const compatibilityState = stationCompatibilityState(
        state,
        gymId,
        stationId,
      )
      return createScreenElement<ConfiguratorStationEditorScreenState>(
        pbConfiguratorStationEditorScreenTag,
        {
          gymId,
          gymName: state.configuratorGymDetailScreen?.detail?.name ?? null,
          station,
          loadProfiles:
            state.configuratorLoadProfilesScreen?.loadProfiles ?? [],
          compatibility: compatibilityState?.detail ?? null,
          isCompatibilityLoading: compatibilityState?.isLoading ?? false,
          compatibilityError: compatibilityState?.errorMessage ?? null,
        },
      )
    },

    'configurator-gyms': (state) =>
      createScreenElement<ConfiguratorGymsScreenState>(
        pbConfiguratorGymsScreenTag,
        {
          mode: 'list',
          gyms: state.configuratorGymsScreen?.gyms ?? [],
          selectedGym: null,
          isLoading: state.configuratorGymsScreen?.isLoading ?? false,
          errorMessage: state.configuratorGymsScreen?.errorMessage ?? null,
        },
      ),

    'configurator-exercises': (state) =>
      createScreenElement<ConfiguratorExercisesScreenState>(
        pbConfiguratorExercisesScreenTag,
        {
          mode: 'list',
          exercises: state.configuratorExercisesScreen?.exercises ?? [],
          selectedExercise: null,
          isLoading: state.configuratorExercisesScreen?.isLoading ?? false,
          errorMessage: state.configuratorExercisesScreen?.errorMessage ?? null,
        },
      ),

    'configurator-training-plans': (state) => {
      const screen = state.configuratorTrainingPlansScreen
      return createScreenElement<ConfiguratorTrainingPlansScreenState>(
        pbConfiguratorTrainingPlansScreenTag,
        {
          mode: 'list',
          trainingPlans: screen?.trainingPlans ?? [],
          exercises: screen?.exercises ?? [],
          isLoading: screen?.isLoading ?? false,
          errorMessage: screen?.errorMessage ?? null,
        },
      )
    },

    'configurator-training-plan-detail': (state, { trainingPlanId }) => {
      const detailState =
        state.trainingPlanDetailScreen.trainingPlanId === trainingPlanId
          ? state.trainingPlanDetailScreen
          : null
      return createScreenElement<ConfiguratorTrainingPlanEditorScreenState>(
        pbConfiguratorTrainingPlanEditorScreenTag,
        {
          trainingPlanId,
          detail: detailState?.detail ?? null,
          exercises: state.configuratorTrainingPlansScreen?.exercises ?? [],
          defaultSetDropPercent: state.sessionUser?.setDropPercent ?? null,
          isLoading: detailState?.isLoading ?? false,
          errorMessage: detailState?.errorMessage ?? null,
        },
      )
    },

    'configurator-exercise-detail': (state, { exerciseId }) => {
      const exercises = state.configuratorExercisesScreen?.exercises ?? []
      return createScreenElement<ConfiguratorExerciseEditorScreenState>(
        pbConfiguratorExerciseEditorScreenTag,
        {
          mode: exerciseId === null ? 'create' : 'edit',
          exercises,
          detail:
            exerciseId === null
              ? null
              : (exercises.find((exercise) => exercise.id === exerciseId) ??
                null),
          isLoading: false,
          errorMessage: null,
          variants: exerciseDetailVariants(state, exerciseId),
        },
      )
    },

    'configurator-exercise-variant-detail': (
      state,
      { exerciseId, variantId },
    ) => {
      const exercise = state.configuratorExercisesScreen?.exercises.find(
        (entry) => entry.id === exerciseId,
      )
      const detail =
        state.configuratorExerciseDetailScreen?.exerciseId === exerciseId
          ? state.configuratorExerciseDetailScreen
          : null
      const compatibilityState = exerciseVariantCompatibilityState(
        state,
        exerciseId,
        variantId,
      )
      return createScreenElement<ConfiguratorExerciseVariantEditorScreenState>(
        pbConfiguratorExerciseVariantEditorScreenTag,
        {
          exerciseId,
          exerciseName: exercise?.name ?? 'Exercise',
          variant:
            variantId === null
              ? null
              : (detail?.variants.find((entry) => entry.id === variantId) ??
                null),
          isLoading: detail?.isLoading ?? false,
          errorMessage: detail?.errorMessage ?? null,
          compatibility: compatibilityState?.detail ?? null,
          isCompatibilityLoading: compatibilityState?.isLoading ?? false,
          compatibilityError: compatibilityState?.errorMessage ?? null,
        },
      )
    },
  }
