import { writeFileSync, mkdirSync, renameSync, existsSync } from 'fs'
import { resolve } from 'path'
import type { PackageReport, QualityReport, ReportSummary } from './types.js'
import { DEFAULT_THRESHOLDS } from './config.js'

export function assembleSummary(
  packages: PackageReport[],
  repoPercentage: number
): ReportSummary {
  const totalLoc = packages.reduce((s, p) => s + p.loc, 0)

  const avgInstability = totalLoc > 0
    ? packages.reduce((s, p) => s + p.coupling.instability * p.loc, 0) / totalLoc
    : 0

  return {
    complexityRatio:     avg(packages.map(p => p.complexityRatio)),
    unitSizeRatio:       avg(packages.map(p => p.unitSizeRatio)),
    duplicatePercentage: repoPercentage,
    avgInstability:      round(avgInstability),
    avgImportsPerFile:   avg(packages.map(p => p.avgImportsPerFile)),
    packageCount:        packages.length,
    sourceFileCount:     packages.reduce((s, p) => s + p.sourceFiles, 0),
    totalLoc,
  }
}

export function writeReport(
  report: QualityReport,
  outputDir: string
): void {
  mkdirSync(outputDir, { recursive: true })
  mkdirSync(resolve(outputDir, 'history'), { recursive: true })

  const latestPath = resolve(outputDir, 'latest.json')
  const previousPath = resolve(outputDir, 'previous.json')

  // Rotate: latest → previous before writing new latest
  if (existsSync(latestPath)) {
    renameSync(latestPath, previousPath)
  }

  writeFileSync(latestPath, JSON.stringify(report, null, 2))
}

export function buildReport(
  packages: PackageReport[],
  repoPercentage: number,
  commit: string,
  branch: string
): QualityReport {
  return {
    timestamp: new Date().toISOString(),
    commit,
    branch,
    summary: assembleSummary(packages, repoPercentage),
    thresholds: DEFAULT_THRESHOLDS,
    packages,
  }
}

function avg(values: number[]): number {
  if (values.length === 0) return 0
  return round(values.reduce((s, v) => s + v, 0) / values.length)
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}
