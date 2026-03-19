import { describe, it, expect } from 'vitest'
import { assembleSummary } from '../src/report.js'
import type { PackageReport } from '../src/types.js'

const mockPackages: PackageReport[] = [
  {
    name: 'pkg-a', path: 'libs/pkg-a', loc: 1000, sourceFiles: 10, functionCount: 50,
    complexityRatio: 0.1, complexityViolationCount: 5,
    unitSizeRatio: 0.06, unitSizeViolationCount: 3,
    duplicatePercentage: 2.0,
    coupling: { afferent: 3, efferent: 7, instability: 0.7 },
    avgImportsPerFile: 8,
    violations: [],
  },
  {
    name: 'pkg-b', path: 'libs/pkg-b', loc: 500, sourceFiles: 5, functionCount: 20,
    complexityRatio: 0.0, complexityViolationCount: 0,
    unitSizeRatio: 0.0, unitSizeViolationCount: 0,
    duplicatePercentage: 0.0,
    coupling: { afferent: 5, efferent: 0, instability: 0.0 },
    avgImportsPerFile: 3,
    violations: [],
  },
]

describe('assembleSummary', () => {
  it('computes LOC-weighted avgInstability', () => {
    const summary = assembleSummary(mockPackages, 4.0)
    // (0.7 * 1000 + 0.0 * 500) / (1000 + 500) = 700/1500 ≈ 0.467
    expect(summary.avgInstability).toBeCloseTo(0.467, 2)
  })

  it('averages complexity ratio across packages', () => {
    const summary = assembleSummary(mockPackages, 4.0)
    expect(summary.complexityRatio).toBeCloseTo(0.05, 2) // (0.1 + 0.0) / 2
  })

  it('includes package and file counts', () => {
    const summary = assembleSummary(mockPackages, 4.0)
    expect(summary.packageCount).toBe(2)
    expect(summary.sourceFileCount).toBe(15)
    expect(summary.totalLoc).toBe(1500)
  })
})
