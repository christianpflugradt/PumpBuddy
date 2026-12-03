export type SideMenuMiddleScreen =
  | 'progress'
  | 'history'
  | 'exercises'
  | 'training-plans'
  | 'gyms'

export type SideMenuMiddleApiScreen =
  | 'progress'
  | 'history'
  | 'exercises'
  | 'training_plans'
  | 'gyms'

export type SideMenuMiddleClickCounts = Record<SideMenuMiddleScreen, number>

type SideMenuMiddleCountPayload = Partial<
  Record<SideMenuMiddleScreen | SideMenuMiddleApiScreen, unknown>
>

const emptySideMenuMiddleClickCounts = (): SideMenuMiddleClickCounts => ({
  progress: 0,
  history: 0,
  exercises: 0,
  'training-plans': 0,
  gyms: 0,
})

export const resolveSideMenuMiddleScreen = (
  action: string,
): SideMenuMiddleScreen | null => {
  if (action === 'navigate-progress') {
    return 'progress'
  }

  if (action === 'navigate-history') {
    return 'history'
  }

  if (action === 'navigate-exercises') {
    return 'exercises'
  }

  if (action === 'navigate-training-plans') {
    return 'training-plans'
  }

  if (action === 'navigate-gyms') {
    return 'gyms'
  }

  return null
}

export const sideMenuMiddleScreenToApiScreen = (
  screen: SideMenuMiddleScreen,
): SideMenuMiddleApiScreen =>
  screen === 'training-plans' ? 'training_plans' : screen

const parseCount = (value: unknown): number | null => {
  if (value === undefined) {
    return 0
  }

  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    return null
  }

  return value
}

export const normalizeSideMenuMiddleClickCounts = (
  raw: unknown,
): SideMenuMiddleClickCounts => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptySideMenuMiddleClickCounts()
  }

  const payload = raw as SideMenuMiddleCountPayload
  const progress = parseCount(payload.progress)
  const history = parseCount(payload.history)
  const exercises = parseCount(payload.exercises)
  const trainingPlans = parseCount(
    payload['training-plans'] ?? payload.training_plans,
  )
  const gyms = parseCount(payload.gyms)

  if (
    progress === null ||
    history === null ||
    exercises === null ||
    trainingPlans === null ||
    gyms === null
  ) {
    return emptySideMenuMiddleClickCounts()
  }

  return {
    progress,
    history,
    exercises,
    'training-plans': trainingPlans,
    gyms,
  }
}
