import { execSync } from 'child_process'
import { existsSync, mkdirSync } from 'fs'
import { resolve } from 'path'
import minimist from 'minimist'
import { loadExcludePatterns } from './config.js'
import { getCurrentBranch } from './utils/git.js'
import { validateFrom, generateMonths } from './utils/months.js'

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
    console.error((err as Error).message)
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
  const originalHead = execSync('git rev-parse HEAD', { cwd: repoPath, stdio: 'pipe' }).toString().trim()

  const stashOutput = execSync('git stash', { cwd: repoPath, stdio: 'pipe' }).toString().trim()
  const didStash = !stashOutput.includes('No local changes to save')
  if (didStash) {
    console.log(`   ✓ Stashed local changes`)
  }

  mkdirSync(outputDir, { recursive: true })

  const months = generateMonths(fromArg)
  console.log(`\n📅 Monthly history: ${repoPath}`)
  console.log(`   ${months[0]} → ${months[months.length - 1]} (${months.length} months)\n`)

  // TODO: loop (Task 3)

  execSync(`git checkout ${branch} --quiet`, { cwd: repoPath, stdio: 'pipe' })
  if (didStash) {
    execSync('git stash pop', { cwd: repoPath, stdio: 'pipe' })
    console.log(`\n   ✓ Restored branch '${branch}' and unstashed local changes`)
  } else {
    console.log(`\n   ✓ Restored branch '${branch}'`)
  }
  console.log('\n✅ Done (no snapshots computed yet)\n')
}

main().catch(err => { console.error('❌', err); process.exit(1) })
