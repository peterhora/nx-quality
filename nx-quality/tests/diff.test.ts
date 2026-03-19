import { describe, it, expect } from 'vitest'
import { computeRegressions, shouldExit1 } from '../src/diff.js'
import type { QualityReport } from '../src/types.js'

function makeReport(overrides: Partial<QualityReport['packages'][0]> = {}): QualityReport {
  const pkg = {
    name: 'pkg-a', path: 'libs/pkg-a', loc: 100, sourceFiles: 5, functionCount: 10,
    complexityRatio: 0.03, complexityViolationCount: 0,
    unitSizeRatio: 0.02, unitSizeViolationCount: 0,
    duplicatePercentage: 1.0,
    coupling: { afferent: 3, efferent: 2, instability: 0.4 },
    avgImportsPerFile: 5,
    violations: [],
    ...overrides,
  }
  return {
    timestamp: new Date().toISOString(), commit: 'abc', branch: 'main',
    summary: { complexityRatio: 0.03, unitSizeRatio: 0.02, duplicatePercentage: 1.0,
      avgInstability: 0.4, avgImportsPerFile: 5, packageCount: 1, sourceFileCount: 5, totalLoc: 100 },
    thresholds: {
      complexityRatio: { warn: 0.05, block: 0.10, scope: 'package' },
      unitSizeRatio: { warn: 0.05, block: 0.10, scope: 'package' },
      duplicatePercentage: { warn: 3.0, block: 5.0, scope: 'repo' },
      duplicatePercentagePackage: { warn: 5.0, block: 10.0, scope: 'package' },
      instability: { warn: 0.8, block: 0.9, scope: 'package' },
      avgImportsPerFile: { warn: 15, block: 20, scope: 'package' },
    },
    packages: [pkg],
  }
}

describe('computeRegressions', () => {
  it('detects a metric newly crossing warn threshold', () => {
    const prev = makeReport({ complexityRatio: 0.04 })  // below warn (0.05)
    const curr = makeReport({ complexityRatio: 0.06 })  // above warn
    const regressions = computeRegressions(prev, curr)
    expect(regressions).toHaveLength(1)
    expect(regressions[0].metric).toBe('complexityRatio')
  })

  it('does not trigger when already above warn but below block and not newly crossed', () => {
    const prev = makeReport({ complexityRatio: 0.07 })  // already above warn
    const curr = makeReport({ complexityRatio: 0.08 })  // still above warn, below block
    const regressions = computeRegressions(prev, curr)
    expect(regressions).toHaveLength(0)
  })

  it('triggers when already above block threshold and worsened', () => {
    const prev = makeReport({ complexityRatio: 0.11 })  // above block
    const curr = makeReport({ complexityRatio: 0.13 })  // worse
    const regressions = computeRegressions(prev, curr)
    expect(regressions).toHaveLength(1)
  })

  it('does not trigger when metric improved', () => {
    const prev = makeReport({ complexityRatio: 0.06 })
    const curr = makeReport({ complexityRatio: 0.04 })
    const regressions = computeRegressions(prev, curr)
    expect(regressions).toHaveLength(0)
  })
})

describe('shouldExit1', () => {
  it('returns true when there are regressions', () => {
    expect(shouldExit1([{ packageName: 'a', metric: 'x', prev: 0.04, curr: 0.06, threshold: 0.05 }])).toBe(true)
  })
  it('returns false when no regressions', () => {
    expect(shouldExit1([])).toBe(false)
  })
})
