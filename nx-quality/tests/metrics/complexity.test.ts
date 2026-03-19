import { describe, it, expect } from 'vitest'
import { resolve } from 'path'
import { measureComplexity } from '../../src/metrics/complexity.js'

const FIXTURES = resolve(import.meta.dirname, '../fixtures')

describe('measureComplexity', () => {
  it('returns zero violations for a simple function', async () => {
    const result = await measureComplexity([`${FIXTURES}/simple.ts`])
    expect(result.complexityViolationCount).toBe(0)
    expect(result.functionCount).toBeGreaterThan(0)
    expect(result.complexityRatio).toBe(0)
    expect(result.violations).toHaveLength(0)
  })

  it('detects a function exceeding complexity threshold', async () => {
    const result = await measureComplexity([`${FIXTURES}/complex.ts`])
    expect(result.complexityViolationCount).toBe(1)
    expect(result.functionCount).toBe(1)
    expect(result.complexityRatio).toBe(1)
    expect(result.violations[0].metric).toBe('complexity')
    expect(result.violations[0].value).toBeGreaterThan(10)
    expect(result.violations[0].threshold).toBe(10)
  })

  it('returns ratio as violations/total', async () => {
    const result = await measureComplexity([
      `${FIXTURES}/simple.ts`,
      `${FIXTURES}/complex.ts`,
    ])
    expect(result.functionCount).toBe(2)
    expect(result.complexityViolationCount).toBe(1)
    expect(result.complexityRatio).toBeCloseTo(0.5)
  })
})
