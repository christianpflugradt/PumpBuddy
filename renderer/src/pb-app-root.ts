import type { AppState, ViewState } from './workout-types'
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
import { registerPbHistoryScreen } from './pb-history-screen'
import { registerPbProgressScreen } from './pb-progress-screen'
import { registerPbExercisesScreen } from './pb-exercises-screen'
import { registerPbGymsScreen } from './pb-gyms-screen'
import { registerPbTrainingPlansScreen } from './pb-training-plans-screen'
import { registerPbTrainingPlanDetailScreen } from './pb-training-plan-detail-screen'
import { registerPbTrainingPlanExerciseDetailScreen } from './pb-training-plan-exercise-detail-screen'
import { registerPbGymDetailScreen } from './pb-gym-detail-screen'
import { registerPbStationDetailScreen } from './pb-station-detail-screen'
import { registerPbExerciseVariantDetailScreen } from './pb-exercise-variant-detail-screen'
import { registerPbWorkoutDetailScreen } from './pb-workout-detail-screen'
import { registerPbConfiguratorLoadProfilesScreen } from './pb-configurator-load-profiles-screen'
import { registerPbConfiguratorOverviewScreen } from './pb-configurator-overview-screen'
import { registerPbConfiguratorLoadProfileEditorScreen } from './pb-configurator-load-profile-editor-screen'
import { registerPbConfiguratorGymsScreen } from './pb-configurator-gyms-screen'
import { registerPbConfiguratorGymEditorScreen } from './pb-configurator-gym-editor-screen'
import { registerPbConfiguratorStationEditorScreen } from './pb-configurator-station-editor-screen'
import { registerPbConfiguratorExercisesScreen } from './pb-configurator-exercises-screen'
import { registerPbConfiguratorExerciseEditorScreen } from './pb-configurator-exercise-editor-screen'
import { registerPbConfiguratorExerciseVariantEditorScreen } from './pb-configurator-exercise-variant-editor-screen'
import { registerPbConfiguratorTrainingPlansScreen } from './pb-configurator-training-plans-screen'
import { registerPbConfiguratorTrainingPlanEditorScreen } from './pb-configurator-training-plan-editor-screen'
import { configuratorScreenFactories } from './pb-app-root-configurator-screens'
import { libraryScreenFactories } from './pb-app-root-library-screens'
import {
  createScreenElement,
  type ScreenFactories,
} from './pb-app-root-screen-factory'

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

const startScreen = (state: AppRootState, errorMessage?: string): HTMLElement =>
  createScreenElement<AppState['startScreen']>(pbStartScreenTag, {
    ...state.startScreen,
    sessionUser: state.sessionUser ?? null,
    ...(errorMessage === undefined ? {} : { errorMessage }),
  })

const workoutPlanScreen = (
  state: AppRootState,
  createScreen: (plan: NonNullable<AppRootState['workoutPlan']>) => HTMLElement,
): HTMLElement =>
  state.workoutPlan
    ? createScreen(state.workoutPlan)
    : startScreen(state, 'Unable to render the workout plan.')

const appScreenFactories: ScreenFactories<ViewState['screen']> = {
  ...configuratorScreenFactories,
  ...libraryScreenFactories,
  start: (state) => startScreen(state),
  settings: (state) =>
    createScreenElement<SettingsScreenState>(pbSettingsScreenTag, {
      sessionUser: state.sessionUser ?? null,
      gyms: state.startScreen.gyms,
    }),
  'strava-exercise-mapping': () =>
    document.createElement(pbStravaMappingScreenTag),
  about: (state) =>
    createScreenElement<AboutScreenState>(pbAboutScreenTag, {
      metadata: state.aboutScreen?.metadata ?? null,
      errorMessage: state.aboutScreen?.errorMessage ?? null,
    }),
  completion: (state) =>
    workoutPlanScreen(state, (plan) =>
      createScreenElement<CompletionScreenState>(pbCompletionScreenTag, {
        plan,
        completion: state.completion,
      }),
    ),
  exercise: (state, { exerciseIndex }) =>
    workoutPlanScreen(state, (plan) =>
      createScreenElement<ExerciseScreenState>(
        pbExerciseScreenTag,
        exerciseScreenState(state, plan, exerciseIndex),
      ),
    ),
}

const createAppScreen = (state: AppRootState): HTMLElement => {
  const createScreen = appScreenFactories[state.viewState.screen] as (
    state: AppRootState,
    view: ViewState,
  ) => HTMLElement
  return createScreen(state, state.viewState)
}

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

  get state(): AppRootState | null {
    return this.#state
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
    container.append(createAppScreen(state))
  }
}

export const registerPbAppRoot = (): void => {
  if (!customElements.get(pbAppRootTag)) {
    customElements.define(pbAppRootTag, PbAppRootElement)
  }
}
