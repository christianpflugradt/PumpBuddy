export const dispatchUiAction = (
  host: HTMLElement,
  action: string,
  payload?: unknown,
  respond?: (result: { ok: boolean; errorMessage?: string }) => void,
): void => {
  host.dispatchEvent(
    new CustomEvent('pb-ui-action', {
      bubbles: true,
      composed: true,
      detail: {
        action,
        ...(payload === undefined ? {} : { payload }),
        ...(respond ? { respond } : {}),
      },
    }),
  )
}

export const findClickedActionElement = (
  host: HTMLElement,
  event: Event,
): HTMLElement | null => {
  const target = event.target
  if (!(target instanceof Element)) {
    return null
  }

  const actionElement = target.closest<HTMLElement>('[data-ui-action]')
  return actionElement && host.contains(actionElement) ? actionElement : null
}

export const findClickedAction = <Action extends string>(
  host: HTMLElement,
  event: Event,
): { actionElement: HTMLElement; action: Action } | null => {
  const actionElement = findClickedActionElement(host, event)
  const action = actionElement?.dataset.uiAction as Action | undefined
  return actionElement && action ? { actionElement, action } : null
}
