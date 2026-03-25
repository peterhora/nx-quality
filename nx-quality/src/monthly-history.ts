import { execSync } from 'child_process'
import { existsSync, mkdirSync, writeFileSync, readdirSync } from 'fs'
import { resolve } from 'path'
import minimist from 'minimist'
import { loadExcludePatterns } from './config.js'
import { getCurrentBranch } from './utils/git.js'
import { validateFrom, generateMonths } from './utils/months.js'
import { getSourceFiles } from './utils/files.js'
import { measureComplexity } from './metrics/complexity.js'
import { measureUnitSize } from './metrics/unitSize.js'
import { measureImports } from './metrics/imports.js'
import { getCouplingMetrics } from './metrics/coupling.js'
import { measureDuplication, dupPercentage } from './metrics/duplication.js'
import { buildReport } from './report.js'
import { discoverPackages, countLoc } from './analyze.js'

async function main() {
  const args = minimist(process.argv.slice(2), {
    string: ['from', 'repo', 'output'],
    default: {
      repo: resolve('../../fidoo-fx-fe'),
      output: resolve('../.quality/monthly'),
    },
  })

  const fromArg: string = args['from']

  if (!fromArg) {
    console.error('Error: --from is required (e.g. --from 202501)')
    process.exit(1)
  }

  try {
    validateFrom(fromArg)
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`)
    process.exit(1)
  }

  const repoPath = resolve(args['repo'])
  const outputDir = resolve(args['output'])

  if (existsSync(resolve(repoPath, '.git/shallow'))) {
    console.error(`Error: ${repoPath} is a shallow clone.`)
    console.error(`Run: git fetch --unshallow`)
    console.error(`in ${repoPath} before running this script.`)
    process.exit(1)
  }

  if (!existsSync(resolve(repoPath, 'node_modules'))) {
    console.error(`Error: ${repoPath}/node_modules not found.`)
    console.error(`Run \`npm install\` in ${repoPath} first.`)
    console.error(`Only needed once — node_modules is gitignored and persists across all git checkouts.`)
    process.exit(1)
  }

  const branch = getCurrentBranch(repoPath)

  if (branch === 'HEAD') {
    console.error(`Error: ${repoPath} is in detached HEAD state.`)
    console.error(`Run: git checkout <branch> (e.g. git checkout fxdev)`)
    console.error(`in ${repoPath} before running this script.`)
    process.exit(1)
  }

  const branchTipSha = execSync('git rev-parse HEAD', { cwd: repoPath, stdio: 'pipe' }).toString().trim()

  mkdirSync(outputDir, { recursive: true })

  const months = generateMonths(fromArg)

  if (months.length === 0) {
    console.log('No months to process — --from is in the future or after current month.')
    return
  }

  console.log(`\n📅 Monthly history: ${repoPath}`)
  console.log(`   ${months[0]} → ${months[months.length - 1]} (${months.length} months)\n`)

  const stashOutput = execSync('git stash -u', { cwd: repoPath, stdio: 'pipe' }).toString().trim()
  const didStash = !stashOutput.includes('No local changes to save')
  if (didStash) {
    console.log(`   ✓ Stashed local changes`)
  }

  const excludePatterns = loadExcludePatterns()
  let computed = 0
  let skipped = 0

  try {
    for (const yyyyMM of months) {
      const outFile = resolve(outputDir, `${yyyyMM}.json`)

      // Skip if already cached
      if (existsSync(outFile)) {
        console.log(`   ${yyyyMM} skipped (cached)`)
        skipped++
        continue
      }

      try {
        // Find commit at 1st of month
        const [year, mo] = yyyyMM.split('-')
        const before = `${year}-${mo}-02 00:00:00`
        const hash = execSync(
          `git rev-list -n 1 --before="${before}" ${branchTipSha}`,
          { cwd: repoPath, stdio: 'pipe' }
        ).toString().trim()

        if (!hash) {
          console.warn(`   ${yyyyMM} skipped (no commits before ${before})`)
          continue
        }

        process.stdout.write(`   ${yyyyMM} ${hash.slice(0, 8)}...`)

        execSync(`git checkout ${hash} --quiet`, { cwd: repoPath, stdio: 'pipe' })

        // All five metrics
        const couplingMap = await getCouplingMetrics(repoPath, outputDir)
        const { repoPercentage, perPackage } = await measureDuplication(repoPath, outputDir, excludePatterns)
        const pkgs = discoverPackages(repoPath)
        const locExcludePatterns = excludePatterns.filter(p => !p.includes('generated'))
        const packageReports = []

        for (const pkg of pkgs) {
          const files = await getSourceFiles(pkg.absPath, excludePatterns)
          if (files.length === 0) continue
          const locFiles = await getSourceFiles(pkg.absPath, locExcludePatterns)
          const loc = countLoc(locFiles)
          const analysisLoc = countLoc(files)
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
            duplicatePercentage: dupPercentage(perPackage[pkg.name] ?? 0, analysisLoc),
            coupling: couplingMap[pkg.name] ?? { afferent: 0, efferent: 0, instability: 0 },
            avgImportsPerFile: imports.avgImportsPerFile,
            violations: [...complexity.violations, ...unitSize.violations],
          })
        }

        const report = buildReport(packageReports, repoPercentage, hash.slice(0, 8), branch)
        report.timestamp = `${year}-${mo}-01T00:00:00Z`

        writeFileSync(outFile, JSON.stringify(report, null, 2))
        computed++
        process.stdout.write(` ✓\n`)
      } catch (err) {
        console.warn(`\n   ⚠️  ${yyyyMM} failed: ${(err as Error).message}`)
        try {
          execSync(`git checkout ${branchTipSha} --quiet`, { cwd: repoPath, stdio: 'pipe' })
        } catch { /* best effort */ }
      }
    }
  } finally {
    // Restore branch (always runs)
    try {
      execSync(`git checkout ${branch} --quiet`, { cwd: repoPath, stdio: 'pipe' })
      if (didStash) {
        try {
          execSync('git stash pop', { cwd: repoPath, stdio: 'pipe' })
          console.log(`\n   ✓ Restored branch '${branch}' and unstashed local changes`)
        } catch {
          // stash pop can fail when untracked files stashed with -u are now tracked
          // (e.g. vitest.workspace.ts was untracked but exists in the restored branch).
          // The files are already present from the checkout — just drop the stash.
          execSync('git stash drop', { cwd: repoPath, stdio: 'pipe' })
          console.log(`\n   ✓ Restored branch '${branch}' (stash dropped — files already present from checkout)`)
        }
      } else {
        console.log(`\n   ✓ Restored branch '${branch}'`)
      }
    } catch (e) {
      console.error(`\n   ERROR: failed to restore: ${(e as Error).message}`)
      console.error(`   You may need to run manually: git checkout ${branch}`)
      if (didStash) console.error('   And: git stash pop or git stash drop')
    }

    // Rebuild index from all present YYYY-MM.json files
    try {
      const allFiles = readdirSync(outputDir)
        .filter(f => /^\d{4}-\d{2}\.json$/.test(f))
        .sort()
      writeFileSync(resolve(outputDir, 'index.json'), JSON.stringify(allFiles, null, 2))
      console.log(`\n✅ Monthly history written to ${outputDir}`)
      console.log(`   ${computed} computed, ${skipped} cached, ${allFiles.length} total in index.json\n`)
    } catch (e) {
      console.error(`\n   ERROR: failed to write index.json: ${(e as Error).message}`)
    }
  }
}

main().catch(err => { console.error('❌', err); process.exit(1) })
