import { resolve, relative, join } from 'path'
import { readFileSync, readdirSync, statSync } from 'fs'
import { parseConfig, loadExcludePatterns } from './config.js'
import { getSourceFiles } from './utils/files.js'
import { getCurrentCommit, getCurrentBranch } from './utils/git.js'
import { measureComplexity } from './metrics/complexity.js'
import { measureUnitSize } from './metrics/unitSize.js'
import { measureImports } from './metrics/imports.js'
import { getCouplingMetrics } from './metrics/coupling.js'
import { measureDuplication, dupPercentage } from './metrics/duplication.js'
import { buildReport, writeReport } from './report.js'
import type { PackageReport } from './types.js'

async function main() {
  const config = parseConfig(process.argv)
  const excludePatterns = loadExcludePatterns()

  console.log(`\n📊 nx-quality — analyzing ${config.repoPath}`)
  console.log(`   output → ${config.outputDir}\n`)

  // Discover all Nx packages (directories with project.json)
  const packages = discoverPackages(config.repoPath, config.projectFilter)
  console.log(`   found ${packages.length} packages`)

  // Run coupling once for the whole repo (uses nx graph)
  console.log('   [1/5] coupling...')
  const couplingMap = await getCouplingMetrics(config.repoPath, config.outputDir)

  // Run duplication once for the whole repo
  console.log('   [2/5] duplication...')
  const { repoPercentage, perPackage: dupPerPackage } = await measureDuplication(
    config.repoPath, config.outputDir, excludePatterns
  )

  // Run per-package metrics
  const packageReports: PackageReport[] = []
  let done = 0

  // Exclude patterns without **/generated/** — for LOC we count all source code
  const locExcludePatterns = excludePatterns.filter(p => !p.includes('generated'))

  for (const pkg of packages) {
    const files = await getSourceFiles(pkg.absPath, excludePatterns)
    const locFiles = await getSourceFiles(pkg.absPath, locExcludePatterns)
    const loc = countLoc(locFiles)
    const analysisLoc = countLoc(files)

    process.stdout.write(`   [3-5/5] ${pkg.name} (${files.length} files)...\r`)

    const [complexity, unitSize, imports] = await Promise.all([
      measureComplexity(files),
      measureUnitSize(files),
      measureImports(files),
    ])

    packageReports.push({
      name: pkg.name,
      path: pkg.relPath,
      loc,
      sourceFiles: files.length,
      functionCount: complexity.functionCount,
      complexityRatio: complexity.complexityRatio,
      complexityViolationCount: complexity.complexityViolationCount,
      unitSizeRatio: unitSize.unitSizeRatio,
      unitSizeViolationCount: unitSize.unitSizeViolationCount,
      duplicatePercentage: dupPercentage(dupPerPackage[pkg.name] ?? 0, analysisLoc),
      coupling: couplingMap[pkg.name] ?? { afferent: 0, efferent: 0, instability: 0 },
      avgImportsPerFile: imports.avgImportsPerFile,
      violations: [...complexity.violations, ...unitSize.violations],
    })
    done++
  }

  console.log(`\n   ✓ analyzed ${done} packages`)

  const commit = getCurrentCommit(config.repoPath)
  const branch = getCurrentBranch(config.repoPath)
  const report = buildReport(packageReports, repoPercentage, commit, branch)

  writeReport(report, config.outputDir)

  if (config.diff) {
    const { loadPreviousReport, computeRegressions, printRegressionTable, shouldExit1 } = await import('./diff.js')
    const previous = loadPreviousReport(config.outputDir)
    if (previous) {
      const regressions = computeRegressions(previous, report)
      printRegressionTable(regressions)
      if (shouldExit1(regressions)) process.exit(1)
    } else {
      console.log('ℹ️  No previous report found — skipping diff (first run)')
    }
  }

  // Print summary
  const s = report.summary
  console.log(`\n📈 Summary (${commit} on ${branch})`)
  console.log(`   Complexity ratio:    ${(s.complexityRatio * 100).toFixed(1)}%`)
  console.log(`   Unit size ratio:     ${(s.unitSizeRatio * 100).toFixed(1)}%`)
  console.log(`   Duplication:         ${s.duplicatePercentage.toFixed(1)}%`)
  console.log(`   Avg instability:     ${s.avgInstability.toFixed(2)}`)
  console.log(`   Avg imports/file:    ${s.avgImportsPerFile.toFixed(1)}`)
  console.log(`\n   Report: ${resolve(config.outputDir, 'latest.json')}\n`)
}

export function discoverPackages(repoPath: string, filter?: string) {
  const results: Array<{ name: string; absPath: string; relPath: string }> = []
  findProjectJsonDirs(repoPath, repoPath, results)
  if (filter) return results.filter(p => p.name === filter)
  return results
}

export function findProjectJsonDirs(
  root: string,
  current: string,
  results: Array<{ name: string; absPath: string; relPath: string }>
) {
  let entries: string[]
  try {
    entries = readdirSync(current)
  } catch {
    return
  }
  if (entries.includes('project.json')) {
    let projectName: string
    try {
      const projectJson = JSON.parse(readFileSync(join(current, 'project.json'), 'utf8'))
      projectName = projectJson.name ?? relative(root, current)
    } catch {
      projectName = relative(root, current)
    }
    results.push({
      name: projectName,
      absPath: current,
      relPath: relative(root, current),
    })
    return // don't recurse into nested packages
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue
    const full = join(current, entry)
    try {
      if (statSync(full).isDirectory()) {
        findProjectJsonDirs(root, full, results)
      }
    } catch { /* skip */ }
  }
}

export function countLoc(files: string[]): number {
  return files.reduce((sum, file) => {
    try {
      return sum + readFileSync(file, 'utf8').split('\n').length
    } catch {
      return sum
    }
  }, 0)
}

main().catch(err => {
  console.error('❌', err)
  process.exit(1)
})
