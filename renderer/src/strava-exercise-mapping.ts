import type {
  StravaExerciseMapping,
  StravaExerciseMappingSource,
  StravaExerciseType,
} from './workout-contract'

const MIN_WORD_LENGTH = 2

const NON_ALPHANUMERIC = /[^\p{L}\p{N}]+/u

export const sourceLabel = (source: StravaExerciseMappingSource): string => {
  switch (source) {
    case 'MANUAL':
      return 'Manual'
    case 'AUTOMATIC':
      return 'Automatic'
    case 'INHERITED':
      return 'From exercise'
    default:
      return 'Not mapped'
  }
}

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(NON_ALPHANUMERIC)
    .filter((word) => word.length > 0)

const compareText = (left: string, right: string): number =>
  left.localeCompare(right, 'en')

export const suggestExerciseTypes = (
  name: string,
  catalog: readonly StravaExerciseType[],
): StravaExerciseType[] => {
  const queryWords = [
    ...new Set(wordsOf(name).filter((word) => word.length >= MIN_WORD_LENGTH)),
  ]
  return catalog
    .map((entry) => {
      const labelWords = wordsOf(entry.label)
      const matches = queryWords.filter((word) =>
        labelWords.some((labelWord) => labelWord.includes(word)),
      ).length
      return { entry, matches }
    })
    .filter(({ matches }) => matches > 0)
    .sort(
      (left, right) =>
        right.matches - left.matches ||
        compareText(left.entry.label, right.entry.label),
    )
    .map(({ entry }) => entry)
}

export const searchExerciseTypes = (
  term: string,
  catalog: readonly StravaExerciseType[],
): StravaExerciseType[] => {
  const needle = term.trim().replaceAll('_', ' ').toLowerCase()
  return needle.length === 0
    ? []
    : catalog.filter((entry) => entry.label.toLowerCase().includes(needle))
}

const hasUnmappedEntry = (group: StravaExerciseMapping): boolean =>
  !group.effective_type || group.variants.some((entry) => !entry.effective_type)

export const sortMappingGroups = (
  groups: readonly StravaExerciseMapping[],
): StravaExerciseMapping[] =>
  groups
    .map((group) => ({
      ...group,
      variants: [...group.variants].sort((left, right) =>
        compareText(left.name, right.name),
      ),
    }))
    .sort(
      (left, right) =>
        Number(hasUnmappedEntry(right)) - Number(hasUnmappedEntry(left)) ||
        compareText(left.name, right.name),
    )

export const countUnmappedEntries = (
  groups: readonly StravaExerciseMapping[],
): number =>
  groups.reduce(
    (count, group) =>
      count +
      Number(!group.effective_type) +
      group.variants.filter((entry) => !entry.effective_type).length,
    0,
  )
