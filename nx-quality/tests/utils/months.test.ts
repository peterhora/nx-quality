import { describe, it, expect } from 'vitest'
import { validateFrom, generateMonths, currentYYYYMM } from '../../src/utils/months.js'

describe('validateFrom', () => {
  it('accepts valid YYYYMM', () => {
    expect(() => validateFrom('202501')).not.toThrow()
    expect(() => validateFrom('202512')).not.toThrow()
  })
  it('rejects wrong format', () => {
    expect(() => validateFrom('2025-01')).toThrow('YYYYMM')
    expect(() => validateFrom('20251')).toThrow('YYYYMM')
    expect(() => validateFrom('')).toThrow('YYYYMM')
  })
  it('rejects invalid month', () => {
    expect(() => validateFrom('202500')).toThrow('01–12')
    expect(() => validateFrom('202513')).toThrow('01–12')
  })
})

describe('generateMonths', () => {
  it('generates a single month when from equals to', () => {
    expect(generateMonths('202503', '202503')).toEqual(['2025-03'])
  })
  it('generates months within the same year', () => {
    expect(generateMonths('202501', '202503')).toEqual(['2025-01', '2025-02', '2025-03'])
  })
  it('handles year boundary', () => {
    expect(generateMonths('202511', '202602')).toEqual([
      '2025-11', '2025-12', '2026-01', '2026-02',
    ])
  })
  it('returns empty array when from is after to', () => {
    expect(generateMonths('202503', '202502')).toEqual([])
  })
})

describe('currentYYYYMM', () => {
  it('returns a 6-digit string', () => {
    expect(currentYYYYMM()).toMatch(/^\d{6}$/)
  })
})
