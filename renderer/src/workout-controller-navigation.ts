import { configuratorNavigationHandlers } from './workout-controller-navigation-configurator'
import { exerciseNavigationHandlers } from './workout-controller-navigation-exercises'
import { gymNavigationHandlers } from './workout-controller-navigation-gyms'
import type {
  NavigationDeps,
  NavigationHandler,
} from './workout-controller-navigation-shared'
import { topLevelNavigationHandlers } from './workout-controller-navigation-top-level'
import { trainingPlanNavigationHandlers } from './workout-controller-navigation-training-plans'

const navigationHandlers = new Map<string, NavigationHandler>(
  Object.entries({
    ...topLevelNavigationHandlers,
    ...configuratorNavigationHandlers,
    ...trainingPlanNavigationHandlers,
    ...gymNavigationHandlers,
    ...exerciseNavigationHandlers,
  }),
)

export const handleScreenNavigationAction = (
  event: Event,
  action: string,
  deps: NavigationDeps,
): boolean => {
  const handler = navigationHandlers.get(action)
  if (!handler) {
    return false
  }
  handler(event, deps)
  return true
}
