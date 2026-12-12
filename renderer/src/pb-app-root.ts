import type { AppState } from './workout-types'
import './pb-configurator-exit-guard'
import { pbStartScreenTag, registerPbStartScreen } from './pb-start-screen'
import type { CompletionScreenState } from './pb-completion-screen'
import {
  pbCompletionScreenTag,
  registerPbCompletionScreen,
} from './pb-completion-screen'
import type { ExerciseScreenState } from './pb-exercise-screen'
import {
  pbExerciseScreenTag,
  registerPbExerciseScreen,
} from './pb-exercise-screen'
import {
  pbStravaMappingScreenTag,
  registerPbStravaMappingScreen,
} from './pb-strava-mapping-screen'
import type { AboutScreenState } from './pb-about-screen'
import { pbAboutScreenTag, registerPbAboutScreen } from './pb-about-screen'
import type { SettingsScreenState } from './pb-settings-screen'
import {
  pbSettingsScreenTag,
  registerPbSettingsScreen,
} from './pb-settings-screen'
import type { HistoryScreenState } from './pb-history-screen'
import {
  pbHistoryScreenTag,
  registerPbHistoryScreen,
} from './pb-history-screen'
import type { ProgressScreenState } from './pb-progress-screen'
import {
  pbProgressScreenTag,
  registerPbProgressScreen,
} from './pb-progress-screen'
import type { ExercisesScreenState } from './pb-exercises-screen'
import {
  pbExercisesScreenTag,
  registerPbExercisesScreen,
} from './pb-exercises-screen'
import type { GymsScreenState } from './pb-gyms-screen'
import { pbGymsScreenTag, registerPbGymsScreen } from './pb-gyms-screen'
import type { TrainingPlansScreenState } from './pb-training-plans-screen'
import {
  pbTrainingPlansScreenTag,
  registerPbTrainingPlansScreen,
} from './pb-training-plans-screen'
import type { TrainingPlanDetailScreenState } from './pb-training-plan-detail-screen'
import {
  pbTrainingPlanDetailScreenTag,
  registerPbTrainingPlanDetailScreen,
} from './pb-training-plan-detail-screen'
import type { TrainingPlanExerciseDetailScreenState } from './pb-training-plan-exercise-detail-screen'
import {
  pbTrainingPlanExerciseDetailScreenTag,
  registerPbTrainingPlanExerciseDetailScreen,
} from './pb-training-plan-exercise-detail-screen'
import type { GymDetailScreenState } from './pb-gym-detail-screen'
import {
  pbGymDetailScreenTag,
  registerPbGymDetailScreen,
} from './pb-gym-detail-screen'
import type { StationDetailScreenState } from './pb-station-detail-screen'
import {
  pbStationDetailScreenTag,
  registerPbStationDetailScreen,
} from './pb-station-detail-screen'
import type { ExerciseVariantDetailScreenState } from './pb-exercise-variant-detail-screen'
import {
  pbExerciseVariantDetailScreenTag,
  registerPbExerciseVariantDetailScreen,
} from './pb-exercise-variant-detail-screen'
import type { WorkoutDetailScreenState } from './pb-workout-detail-screen'
import {
  pbWorkoutDetailScreenTag,
  registerPbWorkoutDetailScreen,
} from './pb-workout-detail-screen'
import {
  pbConfiguratorLoadProfilesScreenTag,
  registerPbConfiguratorLoadProfilesScreen,
  type ConfiguratorLoadProfilesScreenState,
} from './pb-configurator-load-profiles-screen'
import {
  pbConfiguratorOverviewScreenTag,
  registerPbConfiguratorOverviewScreen,
  type ConfiguratorOverviewScreenState,
} from './pb-configurator-overview-screen'
import {
  pbConfiguratorLoadProfileEditorScreenTag,
  registerPbConfiguratorLoadProfileEditorScreen,
  type ConfiguratorLoadProfileEditorScreenState,
} from './pb-configurator-load-profile-editor-screen'
import {
  pbConfiguratorGymsScreenTag,
  registerPbConfiguratorGymsScreen,
  type ConfiguratorGymsScreenState,
} from './pb-configurator-gyms-screen'
import {
  pbConfiguratorGymEditorScreenTag,
  registerPbConfiguratorGymEditorScreen,
  type ConfiguratorGymEditorScreenState,
} from './pb-configurator-gym-editor-screen'
import {
  pbConfiguratorStationEditorScreenTag,
  registerPbConfiguratorStationEditorScreen,
  type ConfiguratorStationEditorScreenState,
} from './pb-configurator-station-editor-screen'
import {
  pbConfiguratorExercisesScreenTag,
  registerPbConfiguratorExercisesScreen,
  type ConfiguratorExercisesScreenState,
} from './pb-configurator-exercises-screen'
import {
  pbConfiguratorExerciseEditorScreenTag,
  registerPbConfiguratorExerciseEditorScreen,
  type ConfiguratorExerciseEditorScreenState,
} from './pb-configurator-exercise-editor-screen'
import {
  pbConfiguratorExerciseVariantEditorScreenTag,
  registerPbConfiguratorExerciseVariantEditorScreen,
  type ConfiguratorExerciseVariantEditorScreenState,
} from './pb-configurator-exercise-variant-editor-screen'
import {
  pbConfiguratorTrainingPlansScreenTag,
  registerPbConfiguratorTrainingPlansScreen,
  type ConfiguratorTrainingPlansScreenState,
} from './pb-configurator-training-plans-screen'
import {
  pbConfiguratorTrainingPlanEditorScreenTag,
  registerPbConfiguratorTrainingPlanEditorScreen,
  type ConfiguratorTrainingPlanEditorScreenState,
} from './pb-configurator-training-plan-editor-screen'

export const pbAppRootTag = 'pb-app-root'

type AppRootState = AppState

type ExerciseScreen = HTMLElement & { state: ExerciseScreenState | null }

const exerciseScreenState = (
  state: AppRootState,
  plan: ExerciseScreenState['plan'],
  exerciseIndex: number,
): ExerciseScreenState => ({
  plan,
  exerciseIndex,
  startScreen: {
    selectedWorkoutMode: state.startScreen.selectedWorkoutMode,
    selectedGymId: state.startScreen.selectedGymId,
    gyms: state.startScreen.gyms,
  },
  confirmDialog: state.confirmDialog,
  activeWorkout: state.activeWorkout,
  workoutSave: state.workoutSave,
  uiFeedback: state.uiFeedback,
})

const sameView = (
  left: AppRootState['viewState'],
  right: AppRootState['viewState'],
): boolean => {
  const leftEntries = Object.entries(left)
  return (
    leftEntries.length === Object.keys(right).length &&
    leftEntries.every(
      ([key, value]) => (right as Record<string, unknown>)[key] === value,
    )
  )
}

class PbAppRootElement extends HTMLElement {
  #state: AppRootState | null = null
  #renderedView: AppRootState['viewState'] | null = null

  connectedCallback(): void {
    registerPbStartScreen()
    registerPbExerciseScreen()
    registerPbCompletionScreen()
    registerPbSettingsScreen()
    registerPbAboutScreen()
    registerPbStravaMappingScreen()
    registerPbHistoryScreen()
    registerPbProgressScreen()
    registerPbExercisesScreen()
    registerPbGymsScreen()
    registerPbTrainingPlansScreen()
    registerPbTrainingPlanDetailScreen()
    registerPbTrainingPlanExerciseDetailScreen()
    registerPbGymDetailScreen()
    registerPbStationDetailScreen()
    registerPbExerciseVariantDetailScreen()
    registerPbWorkoutDetailScreen()
    registerPbConfiguratorOverviewScreen()
    registerPbConfiguratorLoadProfilesScreen()
    registerPbConfiguratorLoadProfileEditorScreen()
    registerPbConfiguratorGymsScreen()
    registerPbConfiguratorGymEditorScreen()
    registerPbConfiguratorStationEditorScreen()
    registerPbConfiguratorExercisesScreen()
    registerPbConfiguratorExerciseEditorScreen()
    registerPbConfiguratorExerciseVariantEditorScreen()
    registerPbConfiguratorTrainingPlansScreen()
    registerPbConfiguratorTrainingPlanEditorScreen()
    this.#render()
  }

  set state(value: AppRootState | null) {
    const previous = this.#state
    this.#state = value
    const onlyGuardOrDraftChanged =
      previous &&
      value &&
      previous !== value &&
      previous.viewState === value.viewState &&
      (previous.configuratorDraft !== value.configuratorDraft ||
        previous.configuratorExitGuard !== value.configuratorExitGuard) &&
      Object.keys(value).every(
        (key) =>
          key === 'configuratorDraft' ||
          key === 'configuratorExitGuard' ||
          previous[key as keyof AppRootState] ===
            value[key as keyof AppRootState],
      )
    if (onlyGuardOrDraftChanged) {
      this.#renderExitGuard(value)
      return
    }
    this.#render()
  }

  get state(): AppRootState | null {
    return this.#state
  }

  #renderExitGuard(state: AppRootState): void {
    const exitGuard = this.querySelector('pb-configurator-exit-guard') as
      | (HTMLElement & {
          state: { open: boolean }
        })
      | null
    if (exitGuard) {
      exitGuard.state = { open: state.configuratorExitGuard !== null }
    }
  }

  #render(): void {
    const state = this.#state
    if (!state) {
      this.innerHTML = ''
      return
    }

    if (state.viewState.screen === 'exercise' && state.workoutPlan) {
      const exercise = this.querySelector<ExerciseScreen>(pbExerciseScreenTag)
      if (
        exercise?.state?.plan.id === state.workoutPlan.id &&
        exercise.state.exerciseIndex === state.viewState.exerciseIndex
      ) {
        exercise.state = exerciseScreenState(
          state,
          state.workoutPlan,
          state.viewState.exerciseIndex,
        )
        this.#renderExitGuard(state)
        return
      }
    }

    if (this.#updateConfiguratorScreenInPlace(state)) {
      this.#renderExitGuard(state)
      return
    }

    this.innerHTML = `<div class="pb-app-root"></div><pb-configurator-exit-guard></pb-configurator-exit-guard>`

    this.#renderExitGuard(state)

    const container = this.querySelector('.pb-app-root')
    if (!(container instanceof HTMLElement)) {
      return
    }

    this.#mountScreen(state, container)
  }

  // A configurator screen owns user input (drafts, focus), so a state update
  // for the same view must reach the existing element instead of replacing it.
  #updateConfiguratorScreenInPlace(state: AppRootState): boolean {
    const screenKind = state.viewState.screen
    if (
      !screenKind.startsWith('configurator-') ||
      this.#renderedView === null ||
      !sameView(this.#renderedView, state.viewState)
    ) {
      return false
    }
    const current = this.querySelector('.pb-app-root')?.firstElementChild as
      | (HTMLElement & { state: unknown })
      | null
      | undefined
    if (!current) {
      return false
    }
    const staging = document.createElement('div')
    this.#mountScreen(state, staging)
    const next = staging.firstElementChild as
      | (HTMLElement & { state: unknown })
      | null
    if (!next || next.localName !== current.localName) {
      return false
    }
    current.state = next.state
    return true
  }

  #mountScreen(state: AppRootState, container: HTMLElement): void {
    this.#renderedView = state.viewState
    if (state.viewState.screen === 'start') {
      const el = document.createElement(pbStartScreenTag) as HTMLElement & {
        state: AppState['startScreen']
      }
      el.state = {
        ...state.startScreen,
        sessionUser: state.sessionUser ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-overview') {
      const el = document.createElement(
        pbConfiguratorOverviewScreenTag,
      ) as HTMLElement & {
        state: ConfiguratorOverviewScreenState
      }
      el.state = state.configuratorOverviewScreen ?? {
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
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-load-profiles') {
      const el = document.createElement(
        pbConfiguratorLoadProfilesScreenTag,
      ) as HTMLElement & {
        state: ConfiguratorLoadProfilesScreenState
      }
      el.state = {
        mode: 'list',
        loadProfiles: state.configuratorLoadProfilesScreen?.loadProfiles ?? [],
        selectedLoadProfile: null,
        isLoading: state.configuratorLoadProfilesScreen?.isLoading ?? false,
        errorMessage:
          state.configuratorLoadProfilesScreen?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-load-profile-detail') {
      const loadProfileId = state.viewState.loadProfileId
      const detailState =
        loadProfileId === null ||
        state.configuratorLoadProfileDetailScreen?.loadProfileId ===
          loadProfileId
          ? state.configuratorLoadProfileDetailScreen
          : null
      const el = document.createElement(
        pbConfiguratorLoadProfileEditorScreenTag,
      ) as HTMLElement & {
        state: ConfiguratorLoadProfileEditorScreenState
      }
      el.state = {
        mode: loadProfileId === null ? 'create' : 'edit',
        loadProfiles: state.configuratorLoadProfilesScreen?.loadProfiles ?? [],
        detail: loadProfileId === null ? null : (detailState?.detail ?? null),
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-gym-detail') {
      const gymId = state.viewState.gymId
      const detailState =
        gymId === null || state.configuratorGymDetailScreen?.gymId === gymId
          ? state.configuratorGymDetailScreen
          : null
      const el = document.createElement(
        pbConfiguratorGymEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorGymEditorScreenState }
      el.state = {
        mode: gymId === null ? 'create' : 'edit',
        gyms: state.configuratorGymsScreen?.gyms ?? [],
        detail: gymId === null ? null : (detailState?.detail ?? null),
        stations: detailState?.stations ?? [],
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-station-detail') {
      const { gymId, stationId } = state.viewState
      const station =
        stationId === null
          ? null
          : (state.configuratorGymDetailScreen?.stations?.find(
              (entry) => entry.id === stationId,
            ) ?? null)
      const compatibilityState =
        stationId !== null &&
        state.configuratorStationCompatibilityScreen?.gymId === gymId &&
        state.configuratorStationCompatibilityScreen.stationId === stationId
          ? state.configuratorStationCompatibilityScreen
          : null
      const el = document.createElement(
        pbConfiguratorStationEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorStationEditorScreenState }
      el.state = {
        gymId,
        gymName: state.configuratorGymDetailScreen?.detail?.name ?? null,
        station,
        loadProfiles: state.configuratorLoadProfilesScreen?.loadProfiles ?? [],
        compatibility: compatibilityState?.detail ?? null,
        isCompatibilityLoading: compatibilityState?.isLoading ?? false,
        compatibilityError: compatibilityState?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-gyms') {
      const gyms = state.configuratorGymsScreen?.gyms ?? []
      const el = document.createElement(
        pbConfiguratorGymsScreenTag,
      ) as HTMLElement & {
        state: ConfiguratorGymsScreenState
      }
      el.state = {
        mode: 'list',
        gyms,
        selectedGym: null,
        isLoading: state.configuratorGymsScreen?.isLoading ?? false,
        errorMessage: state.configuratorGymsScreen?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-exercises') {
      const exercises = state.configuratorExercisesScreen?.exercises ?? []
      const el = document.createElement(
        pbConfiguratorExercisesScreenTag,
      ) as HTMLElement & { state: ConfiguratorExercisesScreenState }
      el.state = {
        mode: 'list',
        exercises,
        selectedExercise: null,
        isLoading: state.configuratorExercisesScreen?.isLoading ?? false,
        errorMessage: state.configuratorExercisesScreen?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-training-plans') {
      const el = document.createElement(
        pbConfiguratorTrainingPlansScreenTag,
      ) as HTMLElement & { state: ConfiguratorTrainingPlansScreenState }
      const screen = state.configuratorTrainingPlansScreen
      el.state = {
        mode: 'list',
        trainingPlans: screen?.trainingPlans ?? [],
        exercises: screen?.exercises ?? [],
        isLoading: screen?.isLoading ?? false,
        errorMessage: screen?.errorMessage ?? null,
      }
      container.append(el)
      return
    }
    if (state.viewState.screen === 'configurator-training-plan-detail') {
      const detailState =
        state.trainingPlanDetailScreen.trainingPlanId ===
        state.viewState.trainingPlanId
          ? state.trainingPlanDetailScreen
          : null
      const el = document.createElement(
        pbConfiguratorTrainingPlanEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorTrainingPlanEditorScreenState }
      el.state = {
        trainingPlanId: state.viewState.trainingPlanId,
        detail: detailState?.detail ?? null,
        exercises: state.configuratorTrainingPlansScreen?.exercises ?? [],
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-exercise-detail') {
      const exerciseId = state.viewState.exerciseId
      const exercises = state.configuratorExercisesScreen?.exercises ?? []
      const el = document.createElement(
        pbConfiguratorExerciseEditorScreenTag,
      ) as HTMLElement & {
        state: ConfiguratorExerciseEditorScreenState
      }
      el.state = {
        mode: exerciseId === null ? 'create' : 'edit',
        exercises,
        detail:
          exerciseId === null
            ? null
            : (exercises.find((exercise) => exercise.id === exerciseId) ??
              null),
        isLoading: false,
        errorMessage: null,
        variants:
          exerciseId === null
            ? []
            : state.configuratorExerciseDetailScreen?.exerciseId === exerciseId
              ? state.configuratorExerciseDetailScreen.variants
              : [],
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'configurator-exercise-variant-detail') {
      const { exerciseId, variantId } = state.viewState
      const exercise = state.configuratorExercisesScreen?.exercises.find(
        (entry) => entry.id === exerciseId,
      )
      const detail =
        state.configuratorExerciseDetailScreen?.exerciseId === exerciseId
          ? state.configuratorExerciseDetailScreen
          : null
      const compatibilityState =
        variantId !== null &&
        state.configuratorExerciseVariantCompatibilityScreen?.exerciseId ===
          exerciseId &&
        state.configuratorExerciseVariantCompatibilityScreen.variantId ===
          variantId
          ? state.configuratorExerciseVariantCompatibilityScreen
          : null
      const el = document.createElement(
        pbConfiguratorExerciseVariantEditorScreenTag,
      ) as HTMLElement & { state: ConfiguratorExerciseVariantEditorScreenState }
      el.state = {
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
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'settings') {
      const el = document.createElement(pbSettingsScreenTag) as HTMLElement & {
        state: SettingsScreenState
      }
      el.state = {
        sessionUser: state.sessionUser ?? null,
        gyms: state.startScreen.gyms,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'strava-exercise-mapping') {
      container.append(document.createElement(pbStravaMappingScreenTag))
      return
    }

    if (state.viewState.screen === 'about') {
      const el = document.createElement(pbAboutScreenTag) as HTMLElement & {
        state: AboutScreenState
      }
      el.state = {
        metadata: state.aboutScreen?.metadata ?? null,
        errorMessage: state.aboutScreen?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'history') {
      const el = document.createElement(pbHistoryScreenTag) as HTMLElement & {
        state: HistoryScreenState
      }
      el.state = {
        workouts: state.historyScreen.workouts,
        isLoading: state.historyScreen.isLoading,
        errorMessage: state.historyScreen.errorMessage,
        restoreWorkoutId: state.historyScreen.restoreWorkoutId,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'progress') {
      const el = document.createElement(pbProgressScreenTag) as HTMLElement & {
        state: ProgressScreenState
      }
      el.state = {
        workouts: state.progressScreen.workouts,
        isLoading: state.progressScreen.isLoading,
        errorMessage: state.progressScreen.errorMessage,
        selectedWorkoutId: state.progressScreen.selectedWorkoutId ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'exercises') {
      const el = document.createElement(pbExercisesScreenTag) as HTMLElement & {
        state: ExercisesScreenState
      }
      el.state = {
        groups: state.exercisesScreen.groups,
        isLoading: state.exercisesScreen.isLoading,
        errorMessage: state.exercisesScreen.errorMessage,
        restoreScrollY: state.exercisesScreen.restoreScrollY,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'gyms') {
      const el = document.createElement(pbGymsScreenTag) as HTMLElement & {
        state: GymsScreenState
      }
      el.state = {
        gyms: state.gymsScreen.gyms,
        isLoading: state.gymsScreen.isLoading,
        errorMessage: state.gymsScreen.errorMessage,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'training-plans') {
      const el = document.createElement(
        pbTrainingPlansScreenTag,
      ) as HTMLElement & {
        state: TrainingPlansScreenState
      }
      el.state = {
        trainingPlans: state.trainingPlansScreen.trainingPlans,
        isLoading: state.trainingPlansScreen.isLoading,
        errorMessage: state.trainingPlansScreen.errorMessage,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'training-plan-detail') {
      const trainingPlanId = state.viewState.trainingPlanId
      const selectedGymId = state.viewState.selectedGymId
      const selectedVersionNumber = state.viewState.selectedVersionNumber
      const detailState =
        state.trainingPlanDetailScreen.trainingPlanId === trainingPlanId &&
        state.trainingPlanDetailScreen.selectedGymId === selectedGymId &&
        state.trainingPlanDetailScreen.selectedVersionNumber ===
          selectedVersionNumber
          ? state.trainingPlanDetailScreen
          : null
      const el = document.createElement(
        pbTrainingPlanDetailScreenTag,
      ) as HTMLElement & {
        state: TrainingPlanDetailScreenState
      }
      el.state = {
        trainingPlanId,
        selectedGymId,
        selectedVersionNumber,
        detail: detailState?.detail ?? null,
        gyms: state.startScreen.gyms,
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'training-plan-exercise-detail') {
      const trainingPlanId = state.viewState.trainingPlanId
      const trainingPlanExerciseId = state.viewState.trainingPlanExerciseId
      const selectedGymId = state.viewState.selectedGymId
      const selectedVersionNumber = state.viewState.selectedVersionNumber
      const detailState =
        state.trainingPlanDetailScreen.trainingPlanId === trainingPlanId &&
        state.trainingPlanDetailScreen.selectedGymId === selectedGymId &&
        state.trainingPlanDetailScreen.selectedVersionNumber ===
          selectedVersionNumber
          ? state.trainingPlanDetailScreen
          : null
      const detail = detailState?.detail ?? null
      const selectedGym =
        selectedGymId === null
          ? null
          : (state.startScreen.gyms.find((gym) => gym.id === selectedGymId) ??
            null)
      const el = document.createElement(
        pbTrainingPlanExerciseDetailScreenTag,
      ) as HTMLElement & {
        state: TrainingPlanExerciseDetailScreenState
      }
      el.state = {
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
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'gym-detail') {
      const gymId = state.viewState.gymId
      const el = document.createElement(pbGymDetailScreenTag) as HTMLElement & {
        state: GymDetailScreenState
      }
      el.state = {
        gymId,
        detail:
          state.gymDetailScreen.gymId === gymId
            ? state.gymDetailScreen.detail
            : null,
        activeSheet: state.gymDetailScreen.activeSheet,
        isLoading:
          state.gymDetailScreen.gymId === gymId
            ? state.gymDetailScreen.isLoading
            : false,
        errorMessage:
          state.gymDetailScreen.gymId === gymId
            ? state.gymDetailScreen.errorMessage
            : null,
        stationChooser:
          state.gymDetailScreen.gymId === gymId
            ? state.gymDetailScreen.stationChooser
            : null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'station-detail') {
      const gymId = state.viewState.gymId
      const stationId = state.viewState.stationId
      const stationDetailState =
        state.stationDetailScreen.gymId === gymId &&
        state.stationDetailScreen.stationId === stationId
          ? state.stationDetailScreen
          : null
      const selectedStation =
        state.gymDetailScreen.detail?.stations.find(
          (station) => station.id === stationId,
        ) ?? null
      const el = document.createElement(
        pbStationDetailScreenTag,
      ) as HTMLElement & {
        state: StationDetailScreenState
      }
      el.state = {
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
          state.viewState.returnScreen === 'training-plan-exercise-detail'
            ? 'Back to exercise in plan'
            : 'Back to gym detail',
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'exercise-variant-detail') {
      const variantId = state.viewState.variantId
      const selectedRow =
        state.exercisesScreen.groups
          .flatMap((group) => group.rows)
          .find((row) => row.variant_id === variantId) ?? null
      const gymVariant =
        state.viewState.returnScreen === 'gym-detail'
          ? (state.gymDetailScreen.detail?.exercise_groups
              .flatMap((group) =>
                group.variants.map((variant) => ({
                  exerciseName: group.exercise_name,
                  variantName: variant.variant_name,
                  variantId: variant.variant_id,
                })),
              )
              .find((variant) => variant.variantId === variantId) ?? null)
          : null
      const stationVariant =
        state.viewState.returnScreen === 'station-detail'
          ? (state.stationDetailScreen.detail?.suitable_variant_groups
              .flatMap((group) =>
                group.variants.map((variant) => ({
                  exerciseName: group.exercise_name,
                  variantName: variant.variant_name,
                  variantId: variant.variant_id,
                })),
              )
              .find((variant) => variant.variantId === variantId) ?? null)
          : null
      const trainingPlanVariant =
        state.viewState.returnScreen === 'training-plan-exercise-detail'
          ? (state.trainingPlanDetailScreen.detail?.exercises
              .flatMap((exercise) =>
                exercise.variants.map((variant) => ({
                  exerciseName: exercise.exercise_name,
                  variantName: variant.variant_name,
                  variantId: variant.variant_id,
                })),
              )
              .find((variant) => variant.variantId === variantId) ?? null)
          : null
      const el = document.createElement(
        pbExerciseVariantDetailScreenTag,
      ) as HTMLElement & {
        state: ExerciseVariantDetailScreenState
      }
      el.state = {
        variantId,
        row: selectedRow,
        fallbackExerciseName:
          state.viewState.fallbackExerciseName ??
          gymVariant?.exerciseName ??
          stationVariant?.exerciseName ??
          trainingPlanVariant?.exerciseName ??
          null,
        fallbackVariantName:
          state.viewState.fallbackVariantName ??
          gymVariant?.variantName ??
          stationVariant?.variantName ??
          trainingPlanVariant?.variantName ??
          null,
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'workout-detail') {
      const detailState =
        state.workoutDetailScreen?.workoutId === state.viewState.workoutId
          ? state.workoutDetailScreen
          : null
      const el = document.createElement(
        pbWorkoutDetailScreenTag,
      ) as HTMLElement & {
        state: WorkoutDetailScreenState
      }
      el.state = {
        workoutId: state.viewState.workoutId,
        detail: detailState?.detail ?? null,
        isLoading: detailState?.isLoading ?? false,
        errorMessage: detailState?.errorMessage ?? null,
        enableVariantRowNavigation: true,
        returnScreen: state.viewState.returnScreen,
      }
      container.append(el)
      return
    }

    if (!state.workoutPlan) {
      const el = document.createElement(pbStartScreenTag) as HTMLElement & {
        state: AppState['startScreen']
      }
      el.state = {
        ...state.startScreen,
        sessionUser: state.sessionUser ?? null,
        errorMessage: 'Unable to render the workout plan.',
      }
      container.append(el)
      return
    }

    if (state.viewState.screen === 'completion') {
      const el = document.createElement(
        pbCompletionScreenTag,
      ) as HTMLElement & { state: CompletionScreenState }
      el.state = {
        plan: state.workoutPlan,
        completion: state.completion,
      }
      container.append(el)
      return
    }

    const exerciseEl = document.createElement(
      pbExerciseScreenTag,
    ) as ExerciseScreen
    exerciseEl.state = exerciseScreenState(
      state,
      state.workoutPlan,
      state.viewState.exerciseIndex,
    )
    container.append(exerciseEl)
  }
}

export const registerPbAppRoot = (): void => {
  if (!customElements.get(pbAppRootTag)) {
    customElements.define(pbAppRootTag, PbAppRootElement)
  }
}
