import type { AppState } from './workout-types'
import type { AppContext, AppStore } from './workout-controller-context'
import { handleScreenNavigationAction } from './workout-controller-navigation'
import {
  resolveSideMenuMiddleScreen,
  type SideMenuMiddleScreen,
} from './side-menu-preferences'
import {
  mergeSessionUser,
  parseSessionUserResponse,
  serializeAuthIncrementSideMenuMiddleClickRequest,
} from './openapi-contract'

const sideMenuScreenByAction: Record<
  SideMenuMiddleScreen,
  AppState['viewState']['screen']
> = {
  progress: 'progress',
  history: 'history',
  exercises: 'exercises',
  'training-plans': 'training-plans',
  gyms: 'gyms',
}

const isSideMenuEvent = (event: Event): boolean => {
  const path =
    typeof event.composedPath === 'function' ? event.composedPath() : []
  return path.some(
    (target) => target instanceof Element && target.matches('pb-side-menu'),
  )
}

const requestSideMenuMiddleClickIncrement = async (
  store: AppStore,
  screen: SideMenuMiddleScreen,
): Promise<void> => {
  try {
    const response = await fetch('/auth/session/side-menu-middle-clicks', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify(
        serializeAuthIncrementSideMenuMiddleClickRequest(screen),
      ),
    })

    if (!response.ok) {
      return
    }

    const nextSessionUser = parseSessionUserResponse(await response.json())
    const currentSessionUser = store.getState().sessionUser
    if (!currentSessionUser) {
      return
    }

    store.setState({
      ...store.getState(),
      sessionUser: mergeSessionUser(currentSessionUser, nextSessionUser),
    })
    store.render()
  } catch (error) {
    console.warn('Unable to persist side-menu preference.', error)
  }
}

const persistSideMenuMiddleClickCount = (
  store: AppStore,
  screen: SideMenuMiddleScreen,
): void => {
  if (store.getState().sessionUser) {
    void requestSideMenuMiddleClickIncrement(store, screen)
  }
}

export const handleNavigationAction = (
  context: AppContext,
  event: Event,
  action: string,
): boolean => {
  const { getState, setState, render, screenData } = context
  const screenBeforeNavigation = getState().viewState.screen
  const middleSideMenuScreen = isSideMenuEvent(event)
    ? resolveSideMenuMiddleScreen(action)
    : null
  const handled = handleScreenNavigationAction(event, action, {
    getState,
    setState,
    render,
    ...screenData,
  })
  if (!(handled && middleSideMenuScreen)) {
    return handled
  }

  const targetScreen = sideMenuScreenByAction[middleSideMenuScreen]
  if (
    screenBeforeNavigation !== targetScreen &&
    getState().viewState.screen === targetScreen
  ) {
    persistSideMenuMiddleClickCount(context, middleSideMenuScreen)
  }
  return true
}
