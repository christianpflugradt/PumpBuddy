import { describe, it, expect } from 'vitest'
import {
  formatLoadDisplayNumber,
  formatLoadInputDisplay,
  formatLoadWithUnitDisplay,
} from './workout-load-display'

describe('workout-load-display', () => {
  // @verifies REQ-1061
  it('formats integers without decimals', () => {
    expect(formatLoadDisplayNumber(10)).toBe('10')
  })

  // @verifies REQ-1061
  it('formats decimals with trimming', () => {
    expect(formatLoadDisplayNumber(10.5)).toBe('10.5')
    expect(formatLoadDisplayNumber(10.0)).toBe('10')
  })

  // @verifies REQ-1062
  it('returns null for invalid values', () => {
    expect(formatLoadDisplayNumber(null)).toBe(null)
    expect(formatLoadDisplayNumber(Number.NaN)).toBe(null)
  })

  // @verifies REQ-1062
  it('formats input display', () => {
    expect(formatLoadInputDisplay(12.34)).toBe('12.34')
    expect(formatLoadInputDisplay(null)).toBe('')
  })

  // @verifies REQ-1063, REQ-1064
  it('formats with unit', () => {
    expect(formatLoadWithUnitDisplay(15)).toBe('15 kg')
    expect(formatLoadWithUnitDisplay(null)).toBe('—')
  })

  // @verifies REQ-1061
  it('rounds to two decimal places and trims trailing zeros', () => {
    expect(formatLoadDisplayNumber(10.126)).toBe('10.13')
    expect(formatLoadDisplayNumber(10.104)).toBe('10.1')
    expect(formatLoadDisplayNumber(0.001)).toBe('0')
    expect(formatLoadDisplayNumber(19.999)).toBe('20')
  })

  // @verifies REQ-1062
  it('shows no load as empty input text and rejects infinite loads', () => {
    expect(formatLoadInputDisplay(Number.POSITIVE_INFINITY)).toBe('')
    expect(formatLoadInputDisplay(0)).toBe('0')
  })

  // @verifies REQ-1063
  it('shows a missing or infinite load as a dash without unit', () => {
    expect(formatLoadWithUnitDisplay(Number.NEGATIVE_INFINITY)).toBe('—')
  })

  // @verifies REQ-1064
  it('appends the kg unit to the rounded load', () => {
    expect(formatLoadWithUnitDisplay(12.5)).toBe('12.5 kg')
    expect(formatLoadWithUnitDisplay(10.126)).toBe('10.13 kg')
  })
})
