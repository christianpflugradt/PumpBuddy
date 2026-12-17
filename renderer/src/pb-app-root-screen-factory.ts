import type { AppState, ViewState } from './workout-types'

type ScreenKind = ViewState['screen']

type ScreenView<K extends ScreenKind> = Extract<ViewState, { screen: K }>

export type ScreenFactories<K extends ScreenKind> = {
  [P in K]: (state: AppState, view: ScreenView<P>) => HTMLElement
}

export const createScreenElement = <S>(tag: string, state: S): HTMLElement => {
  const element = document.createElement(tag) as HTMLElement & { state: S }
  element.state = state
  return element
}
