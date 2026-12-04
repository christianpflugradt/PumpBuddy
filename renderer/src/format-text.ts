export const formatWholeNumber = (value: number): string =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(
    Math.max(0, Math.floor(value)),
  )

export const pluralize = (
  count: number,
  singular: string,
  plural = `${singular}s`,
): string =>
  `${formatWholeNumber(count)} ${Math.floor(count) === 1 ? singular : plural}`

export const normalizeName = (value: string): string =>
  value.trim().toLocaleLowerCase('en-US')
