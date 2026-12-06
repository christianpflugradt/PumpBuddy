const DAY_MS = 24 * 60 * 60 * 1000

export const RECENT_WINDOW_DAYS = 30

export const isWithinRecentWindow = (completedAt: Date, now: Date): boolean =>
  now.getTime() - completedAt.getTime() <= RECENT_WINDOW_DAYS * DAY_MS

export const wholeDaysAgo = (completedAt: Date, now: Date): number =>
  Math.max(0, Math.floor((now.getTime() - completedAt.getTime()) / DAY_MS))
