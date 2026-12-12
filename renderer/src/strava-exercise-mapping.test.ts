import { describe, expect, it } from 'vitest'
import {
  countUnmappedEntries,
  searchExerciseTypes,
  sortMappingGroups,
  sourceLabel,
  suggestExerciseTypes,
} from './strava-exercise-mapping'
import type {
  StravaExerciseMapping,
  StravaExerciseMappingVariant,
} from './workout-contract'

const catalog = [
  { key: 'TRICEPS_PRESSDOWN', label: 'Triceps Pressdown' },
  { key: 'CABLE_TRICEPS_PUSHDOWN', label: 'Cable Triceps Pushdown' },
  { key: 'BENCH_PRESS', label: 'Bench Press' },
  { key: 'TRICEP_DIP', label: 'Tricep Dip' },
]

const entry = (
  name: string,
  effective?: string,
): StravaExerciseMappingVariant => ({
  id: name,
  name,
  status: 'active',
  source: effective ? 'AUTOMATIC' : 'NONE',
  ...(effective ? { effective_type: effective } : {}),
})

const group = (
  name: string,
  effective: string | undefined,
  variants: StravaExerciseMappingVariant[] = [],
): StravaExerciseMapping => ({ ...entry(name, effective), variants })

describe('strava exercise mapping', () => {
  // @verifies REQ-1149
  it('labels every source', () => {
    expect(
      (['MANUAL', 'AUTOMATIC', 'INHERITED', 'NONE'] as const).map(sourceLabel),
    ).toEqual(['Manual', 'Automatic', 'From exercise', 'Not mapped'])
  })

  // @verifies REQ-1150
  it('suggests by substring of any label word, ranked by distinct matched words then label', () => {
    expect(
      suggestExerciseTypes('Pressdown', catalog).map((type) => type.key),
    ).toEqual(['TRICEPS_PRESSDOWN'])
    expect(
      suggestExerciseTypes('Tri', catalog).map((type) => type.key),
    ).toEqual(['CABLE_TRICEPS_PUSHDOWN', 'TRICEP_DIP', 'TRICEPS_PRESSDOWN'])
    expect(
      suggestExerciseTypes('Bench-press, press x', catalog).map(
        (type) => type.key,
      ),
    ).toEqual(['BENCH_PRESS', 'TRICEPS_PRESSDOWN'])
  })

  // @verifies REQ-1150
  it('ignores short words and counts a repeated word once', () => {
    expect(suggestExerciseTypes('a b', catalog)).toEqual([])
    expect(
      suggestExerciseTypes('tri tri tri', catalog).map((type) => type.key),
    ).toEqual(['CABLE_TRICEPS_PUSHDOWN', 'TRICEP_DIP', 'TRICEPS_PRESSDOWN'])
  })

  // @verifies REQ-1151
  it('searches the whole trimmed term with underscores read as spaces', () => {
    expect(
      searchExerciseTypes('  triceps_press ', catalog).map((type) => type.key),
    ).toEqual(['TRICEPS_PRESSDOWN'])
    expect(searchExerciseTypes('S PUSH', catalog)).toEqual([catalog[1]])
    expect(searchExerciseTypes('  ', catalog)).toEqual([])
  })

  // @verifies REQ-1149
  it('puts groups with an unmapped entry first, then sorts by name', () => {
    const sorted = sortMappingGroups([
      group('Squat', 'SQUAT'),
      group('Curl', 'CURL', [entry('b'), entry('a', 'CURL')]),
      group('Row', 'ROW'),
      group('Dip', undefined),
    ])

    expect(sorted.map((item) => item.name)).toEqual([
      'Curl',
      'Dip',
      'Row',
      'Squat',
    ])
    expect(sorted[0]?.variants.map((variant) => variant.name)).toEqual([
      'a',
      'b',
    ])
  })

  // @verifies REQ-1129
  it('counts exercises and variants without an effective type', () => {
    expect(
      countUnmappedEntries([
        group('Curl', 'CURL', [entry('a'), entry('b', 'CURL')]),
        group('Dip', undefined),
      ]),
    ).toBe(2)
    expect(countUnmappedEntries([])).toBe(0)
  })
})
