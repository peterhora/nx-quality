import { readFileSync, existsSync } from 'fs'
import { resolve } from 'path'
import type { QualityReport } from './types.js'

export interface Regression {
  packageName: string
  metric: string
  prev: number
  curr: number
  threshold: number
}

type MetricKey = 'complexityRatio' | 'unitSizeRatio' | 'duplicatePercentage' | 'avgImportsPerFile'

const PACKAGE_METRICS: MetricKey[] = [
  'complexityRatio',
  'unitSizeRatio',
  'duplicatePercentage',
  'avgImportsPerFile',
]

export function computeRegressions(
  prev: QualityReport,
  curr: QualityReport
): Regression[] {
  const regressions: Regression[] = []
  const thresholds = curr.thresholds

  const prevMap = Object.fromEntries(prev.packages.map(p => [p.name, p]))

  for (const pkg of curr.packages) {
    const prevPkg = prevMap[pkg.name]
    if (!prevPkg) continue

    // Check package-scoped metrics
    for (const metric of PACKAGE_METRICS) {
      const thresholdEntry = thresholds[metric === 'duplicatePercentage'
        ? 'duplicatePercentagePackage'
        : metric] ?? thresholds[metric]
      if (!thresholdEntry) continue

      const prevVal = prevPkg[metric] as number
      const currVal = pkg[metric] as number
      const warn = thresholdEntry.warn
      const block = thresholdEntry.block

      const newlyCrossedWarn = prevVal <= warn && currVal > warn
      const alreadyAboveBlockAndWorse = prevVal > block && currVal > prevVal

      if (newlyCrossedWarn || alreadyAboveBlockAndWorse) {
        regressions.push({
          packageName: pkg.name,
          metric,
          prev: prevVal,
          curr: currVal,
          threshold: warn,
        })
      }
    }

    // Check instability
    const prevInst = prevPkg.coupling.instability
    const currInst = pkg.coupling.instability
    const instWarn = thresholds.instability.warn
    const instBlock = thresholds.instability.block

    if ((prevInst <= instWarn && currInst > instWarn) ||
        (prevInst > instBlock && currInst > prevInst)) {
      regressions.push({
        packageName: pkg.name,
        metric: 'instability',
        prev: prevInst,
        curr: currInst,
        threshold: instWarn,
      })
    }
  }

  return regressions
}

export function shouldExit1(regressions: Regression[]): boolean {
  return regressions.length > 0
}

export function printRegressionTable(regressions: Regression[]): void {
  if (regressions.length === 0) {
    console.log('✅ No regressions detected')
    return
  }
  console.log(`\n⚠️  ${regressions.length} regression(s) detected:\n`)
  console.log('  Package                         Metric                Prev    Curr    Warn')
  console.log('  ' + '─'.repeat(80))
  for (const r of regressions) {
    const pkg = r.packageName.padEnd(32)
    const metric = r.metric.padEnd(20)
    const prev = r.prev.toFixed(3).padStart(7)
    const curr = r.curr.toFixed(3).padStart(7)
    const threshold = r.threshold.toFixed(3).padStart(7)
    console.log(`  ${pkg} ${metric} ${prev} → ${curr}  (warn: ${threshold})`)
  }
  console.log()
}

export function loadPreviousReport(outputDir: string): QualityReport | null {
  const path = resolve(outputDir, 'previous.json')
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as QualityReport
  } catch {
    return null
  }
}
