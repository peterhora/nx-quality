import { describe, it, expect } from 'vitest'
import { resolve } from 'path'
import { measureUnitSize } from '../../src/metrics/unitSize.js'

const FIXTURES = resolve(import.meta.dirname, '../fixtures')

describe('measureUnitSize', () => {
  it('returns zero violations for a small function', async () => {
    const result = await measureUnitSize([`${FIXTURES}/simple.ts`])
    expect(result.unitSizeViolationCount).toBe(0)
    expect(result.unitSizeRatio).toBe(0)
  })

  it('detects a function exceeding 50 LOC', async () => {
    const result = await measureUnitSize([`${FIXTURES}/large.ts`])
    expect(result.unitSizeViolationCount).toBe(1)
    expect(result.violations[0].metric).toBe('unitSize')
    expect(result.violations[0].threshold).toBe(50)
  })
})
