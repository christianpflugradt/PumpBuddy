import { loadAboutMetadata } from './workout-api'
import { createConfiguratorDetailLoaders } from './workout-controller-screen-data-configurator-details'
import { createConfiguratorListLoaders } from './workout-controller-screen-data-configurator-lists'
import { createGymScreenLoaders } from './workout-controller-screen-data-gyms'
import type { ScreenDataContext } from './workout-controller-screen-data-loading'
import { createTrainingPlanScreenLoaders } from './workout-controller-screen-data-training-plans'
import { createWorkoutScreenLoaders } from './workout-controller-screen-data-workouts'

export type ScreenDataLoaders = {
  loadAboutScreenMetadata: () => Promise<void>
  loadConfiguratorOverviewScreenData: () => Promise<void>
  loadConfiguratorLoadProfilesScreenData: () => Promise<void>
  loadConfiguratorGymsScreenData: () => Promise<void>
  loadConfiguratorExercisesScreenData: () => Promise<void>
  loadConfiguratorTrainingPlansScreenData: () => Promise<void>
  loadConfiguratorExerciseDetailScreenData: (
    exerciseId: string,
  ) => Promise<void>
  loadConfiguratorGymDetailScreenData: (gymId: string) => Promise<void>
  loadConfiguratorStationCompatibilityScreenData: (
    gymId: string,
    stationId: string,
  ) => Promise<void>
  loadConfiguratorExerciseVariantCompatibilityScreenData: (
    exerciseId: string,
    variantId: string,
  ) => Promise<void>
  loadConfiguratorLoadProfileDetailScreenData: (
    loadProfileId: string,
  ) => Promise<void>
  loadHistoryScreenData: () => Promise<void>
  loadProgressScreenData: () => Promise<void>
  loadExercisesScreenData: () => Promise<void>
  loadGymsScreenData: () => Promise<void>
  loadGymDetailScreenData: (gymId: string) => Promise<void>
  loadStationDetailScreenData: (
    gymId: string,
    stationId: string,
  ) => Promise<void>
  loadWorkoutDetailScreenData: (workoutId: string) => Promise<void>
  loadTrainingPlansScreenData: () => Promise<void>
  loadTrainingPlanDetailScreenData: (
    trainingPlanId: string,
    selectedGymId?: string | null,
    selectedVersionNumber?: number | null,
  ) => Promise<void>
}

const loadAboutScreenMetadata = async (
  context: ScreenDataContext,
): Promise<void> => {
  const { getState, setState, render, fetchJson } = context
  const state = getState()
  if (state.aboutScreen?.metadata) {
    return
  }

  try {
    const metadata = await loadAboutMetadata(fetchJson)
    setState({
      ...state,
      aboutScreen: {
        metadata,
        errorMessage: null,
      },
    })
    render()
  } catch {
    setState({
      ...state,
      aboutScreen: {
        metadata: null,
        errorMessage: 'Unable to load build metadata right now.',
      },
    })
    render()
  }
}

export const createScreenDataController = (
  deps: ScreenDataContext,
): ScreenDataLoaders => ({
  loadAboutScreenMetadata: () => loadAboutScreenMetadata(deps),
  ...createConfiguratorListLoaders(deps),
  ...createConfiguratorDetailLoaders(deps),
  ...createWorkoutScreenLoaders(deps),
  ...createGymScreenLoaders(deps),
  ...createTrainingPlanScreenLoaders(deps),
})
