import { describe, it, expect } from 'vitest'
import { dupPercentage } from '../../src/metrics/duplication.js'

describe('dupPercentage', () => {
  it('converts raw duplicate lines to a percentage of total LOC', () => {
    // 50 duplicate lines out of 1000 total = 5%
    expect(dupPercentage(50, 1000)).toBeCloseTo(5.0, 5)
  })

  it('returns 0 when loc is 0 to avoid division by zero', () => {
    expect(dupPercentage(100, 0)).toBe(0)
  })

  it('returns 0 when there are no duplicate lines', () => {
    expect(dupPercentage(0, 500)).toBe(0)
  })

  it('does not return a raw line count as the percentage', () => {
    // This is the regression: monthly-history.ts was storing raw line counts
    // (e.g. 178) directly as duplicatePercentage instead of converting.
    // 178 duplicate lines out of 1 LOC should be 17800%, not stored as 178%.
    const rawLines = 178
    const loc = 1
    expect(dupPercentage(rawLines, loc)).toBeCloseTo(17800, 0)
    expect(dupPercentage(rawLines, loc)).not.toBe(rawLines)
  })
})
