export const formatSecondsToMinutesSeconds = (totalSeconds: number): string => {
  const normalized = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(normalized / 60)
  const seconds = normalized % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export const formatElapsedTime = (totalSeconds: number): string => {
  const normalized = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(normalized / 60)
  const seconds = normalized % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export const elapsedSecondsSince = (timestamp: string): number | null => {
  const completedAt = Date.parse(timestamp)
  if (!Number.isFinite(completedAt)) {
    return null
  }
  return Math.max(0, Math.floor((Date.now() - completedAt) / 1000))
}
