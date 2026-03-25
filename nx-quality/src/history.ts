import { execSync } from 'child_process'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs'
import { resolve } from 'path'
import minimist from 'minimist'
import { loadExcludePatterns } from './config.js'
import { getSourceFiles } from './utils/files.js'
import { getCurrentBranch } from './utils/git.js'
import { measureComplexity } from './metrics/complexity.js'
import { measureUnitSize } from './metrics/unitSize.js'
import { measureImports } from './metrics/imports.js'
import { getCouplingMetrics } from './metrics/coupling.js'
import { buildReport } from './report.js'
import { discoverPackages, countLoc } from './analyze.js'

async function main() {
  const args = minimist(process.argv.slice(2), {
    string: ['repo', 'since', 'output'],
    default: {
      repo: resolve('../../fidoo-fx-fe'),
      since: '2025-09-01',
      output: resolve('../.quality/history'),
      max: 50,
    },
  })

  const repoPath = resolve(args['repo'])
  const since = args['since']
  const outputDir = resolve(args['output'])
  const maxCommits = Number(args['max'])

  const shallowFile = resolve(repoPath, '.git/shallow')
  if (existsSync(shallowFile)) {
    console.error(`\nError: ${repoPath} is a shallow clone (.git/shallow exists).`)
    console.error('History replay requires the full commit graph.')
    console.error('Run: git fetch --unshallow')
    console.error('Then re-run: npm run history\n')
    process.exit(1)
  }

  mkdirSync(outputDir, { recursive: true })

  console.log(`\n📅 History replay: ${repoPath} since ${since}`)

  // Get all commits since date (works with squash-merge linear history)
  const logOutput = execSync(
    `git log --format="%H|%aI|%s" --since="${since}" --reverse`,
    { cwd: repoPath, stdio: 'pipe' }
  ).toString().trim()

  if (!logOutput) {
    console.log(`No commits found since ${since}`)
    return
  }

  const allCommits = logOutput.split('\n').map(line => {
    const [hash, date, ...subjectParts] = line.split('|')
    return { hash, shortHash: hash.slice(0, 8), date, subject: subjectParts.join('|') }
  })

  // Cap to --max most recent commits (allCommits is oldest-first due to --reverse)
  const commits = allCommits.length > maxCommits
    ? allCommits.slice(allCommits.length - maxCommits)
    : allCommits

  if (allCommits.length > maxCommits) {
    console.log(`   Found ${allCommits.length} commits — capped to ${maxCommits} most recent (use --max to change)\n`)
  } else {
    console.log(`   Found ${commits.length} commits\n`)
  }

  const excludePatterns = loadExcludePatterns()
  const branch = getCurrentBranch(repoPath)
  const currentHead = execSync('git rev-parse HEAD', { cwd: repoPath }).toString().trim()

  // Stash any local changes so git checkout doesn't abort
  const stashOutput = execSync('git stash -u', { cwd: repoPath, stdio: 'pipe' }).toString().trim()
  const didStash = !stashOutput.includes('No local changes to save')
  if (didStash) {
    console.log(`   Stashed local changes in ${repoPath}`)
  }

  const historyIndex: string[] = []

  for (let i = 0; i < commits.length; i++) {
    const commit = commits[i]
    process.stdout.write(`   [${i + 1}/${commits.length}] ${commit.shortHash} ${commit.subject.slice(0, 50)}\r`)

    try {
      // Checkout this commit
      execSync(`git checkout ${commit.hash} --quiet`, { cwd: repoPath, stdio: 'pipe' })

      // Discover packages (reuses exported function from analyze.ts)
      const pkgs = discoverPackages(repoPath)

      const tmpOutputDir = resolve(outputDir, '../tmp-history')
      mkdirSync(tmpOutputDir, { recursive: true })

      const couplingMap = await getCouplingMetrics(repoPath, tmpOutputDir)
      const locExcludePatterns = excludePatterns.filter(p => !p.includes('generated'))
      const packageReports = []

      for (const pkg of pkgs) {
        const files = await getSourceFiles(pkg.absPath, excludePatterns)
        if (files.length === 0) continue
        const locFiles = await getSourceFiles(pkg.absPath, locExcludePatterns)
        const [complexity, unitSize, imports] = await Promise.all([
          measureComplexity(files),
          measureUnitSize(files),
          measureImports(files),
        ])
        packageReports.push({
          name: pkg.name, path: pkg.relPath,
          loc: countLoc(locFiles),
          sourceFiles: files.length,
          functionCount: complexity.functionCount,
          complexityRatio: complexity.complexityRatio,
          complexityViolationCount: complexity.complexityViolationCount,
          unitSizeRatio: unitSize.unitSizeRatio,
          unitSizeViolationCount: unitSize.unitSizeViolationCount,
          duplicatePercentage: 0, // skipped in history replay
          coupling: couplingMap[pkg.name] ?? { afferent: 0, efferent: 0, instability: 0 },
          avgImportsPerFile: imports.avgImportsPerFile,
          violations: [],
        })
      }

      const report = buildReport(packageReports, 0, commit.shortHash, branch)
      // Override timestamp with commit date
      report.timestamp = commit.date

      const dateStr = commit.date.replace(/:/g, '-').slice(0, 19)
      const filename = `${dateStr}-${commit.shortHash}.json`
      const filePath = resolve(outputDir, filename)

      writeFileSync(filePath, JSON.stringify(report, null, 2))
      historyIndex.push(filename)
    } catch (err) {
      console.warn(`\n   ⚠️  skipped ${commit.shortHash}: ${(err as Error).message}`)
    }
  }

  // Restore HEAD and unstash
  execSync(`git checkout ${currentHead} --quiet`, { cwd: repoPath, stdio: 'pipe' })
  if (didStash) {
    try {
      execSync('git stash pop', { cwd: repoPath, stdio: 'pipe' })
      console.log(`\n\n   ✓ Restored HEAD and unstashed local changes`)
    } catch {
      execSync('git stash drop', { cwd: repoPath, stdio: 'pipe' })
      console.log(`\n\n   ✓ Restored HEAD (stash dropped — files already present from checkout)`)
    }
  } else {
    console.log(`\n\n   ✓ Restored HEAD`)
  }

  // Write history index
  writeFileSync(
    resolve(outputDir, 'index.json'),
    JSON.stringify(historyIndex, null, 2)
  )

  console.log(`\n✅ History written to ${outputDir}`)
  console.log(`   ${historyIndex.length} snapshots in index.json\n`)
}

main().catch(err => {
  console.error('❌', err)
  process.exit(1)
})
