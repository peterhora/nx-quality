# Monthly History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `src/monthly-history.ts` — a new script that produces one quality snapshot per calendar month (taken at the 1st of each month), caches results across re-runs, and adds a Monthly tab to the dashboard.

**Architecture:** A new standalone entry-point script that reuses all existing metric modules unchanged. A small `src/utils/months.ts` utility handles the pure month-range logic (testable in isolation). The main script handles git operations, the per-month metric loop, and writing output to `.quality/monthly/`. The dashboard gains a Monthly tab that reads `monthly/index.json`.

**Tech Stack:** TypeScript ESM, tsx (no build step), minimist for CLI args, vitest for tests. Reuses existing: `measureComplexity`, `measureUnitSize`, `measureImports`, `getCouplingMetrics`, `measureDuplication`, `buildReport`, `discoverPackages`, `countLoc`, `getCurrentBranch`.

---

## File Map

| Action | Path | Responsibility |
|--------|------|---------------|
| **Create** | `src/utils/months.ts` | `validateFrom`, `generateMonths`, `currentYYYYMM` — pure functions, no side effects |
| **Create** | `src/monthly-history.ts` | CLI entry point: pre-flight checks, snapshot loop, restore |
| **Create** | `tests/utils/months.test.ts` | Unit tests for month utilities |
| **Modify** | `package.json` | Add `"monthly"` npm script |
| **Modify** | `dashboard/index.html` | Add Monthly tab, load `monthly/index.json`, `renderMonthly()` |
| **Modify** | `README.md` | Document monthly history command |

---

## Task 1: Month utilities (TDD)

**Files:**
- Create: `nx-quality/src/utils/months.ts`
- Create: `nx-quality/tests/utils/months.test.ts`

- [ ] **Step 1.1: Write the failing tests**

Create `tests/utils/months.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { validateFrom, generateMonths, currentYYYYMM } from '../../src/utils/months.js'

describe('validateFrom', () => {
  it('accepts valid YYYYMM', () => {
    expect(() => validateFrom('202501')).not.toThrow()
    expect(() => validateFrom('202512')).not.toThrow()
  })
  it('rejects wrong format', () => {
    expect(() => validateFrom('2025-01')).toThrow('YYYYMM')
    expect(() => validateFrom('20251')).toThrow('YYYYMM')
    expect(() => validateFrom('')).toThrow('YYYYMM')
  })
  it('rejects invalid month', () => {
    expect(() => validateFrom('202500')).toThrow('01–12')
    expect(() => validateFrom('202513')).toThrow('01–12')
  })
})

describe('generateMonths', () => {
  it('generates a single month when from equals to', () => {
    expect(generateMonths('202503', '202503')).toEqual(['2025-03'])
  })
  it('generates months within the same year', () => {
    expect(generateMonths('202501', '202503')).toEqual(['2025-01', '2025-02', '2025-03'])
  })
  it('handles year boundary', () => {
    expect(generateMonths('202511', '202602')).toEqual([
      '2025-11', '2025-12', '2026-01', '2026-02',
    ])
  })
  it('returns empty array when from is after to', () => {
    expect(generateMonths('202503', '202502')).toEqual([])
  })
})

describe('currentYYYYMM', () => {
  it('returns a 6-digit string', () => {
    expect(currentYYYYMM()).toMatch(/^\d{6}$/)
  })
})
```

- [ ] **Step 1.2: Run tests to confirm they fail**

```bash
cd nx-quality && npx vitest run tests/utils/months.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 1.3: Implement `src/utils/months.ts`**

```typescript
export function validateFrom(from: string): void {
  if (!/^\d{6}$/.test(from)) {
    throw new Error(`--from must be in YYYYMM format (e.g. 202501), got: "${from}"`)
  }
  const month = parseInt(from.slice(4), 10)
  if (month < 1 || month > 12) {
    throw new Error(`--from has invalid month ${month} — must be 01–12`)
  }
}

export function currentYYYYMM(): string {
  const now = new Date()
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function generateMonths(from: string, to?: string): string[] {
  const toStr = to ?? currentYYYYMM()
  let year = parseInt(from.slice(0, 4), 10)
  let month = parseInt(from.slice(4), 10)
  const toYear = parseInt(toStr.slice(0, 4), 10)
  const toMonth = parseInt(toStr.slice(4), 10)

  const months: string[] = []
  while (year < toYear || (year === toYear && month <= toMonth)) {
    months.push(`${year}-${String(month).padStart(2, '0')}`)
    month++
    if (month > 12) { month = 1; year++ }
  }
  return months
}
```

- [ ] **Step 1.4: Run tests to confirm they pass**

```bash
cd nx-quality && npx vitest run tests/utils/months.test.ts
```

Expected: all tests PASS.

- [ ] **Step 1.5: Commit**

```bash
git add nx-quality/src/utils/months.ts nx-quality/tests/utils/months.test.ts
git commit -m "feat: add month utilities (generateMonths, validateFrom)"
```

---

## Task 2: `monthly-history.ts` — pre-flight and loop skeleton

**Files:**
- Create: `nx-quality/src/monthly-history.ts`

- [ ] **Step 2.1: Create the script with pre-flight checks only** (no loop yet)

Create `src/monthly-history.ts`:

```typescript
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

  const fromArg = args['from'] as string | undefined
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

  // Shallow clone check
  if (existsSync(resolve(repoPath, '.git/shallow'))) {
    console.error(`\nError: ${repoPath} is a shallow clone (.git/shallow exists).`)
    console.error('Monthly history requires the full commit graph.')
    console.error('Run: git fetch --unshallow\n')
    process.exit(1)
  }

  // node_modules check
  if (!existsSync(resolve(repoPath, 'node_modules'))) {
    console.error(`\nError: ${repoPath}/node_modules not found.`)
    console.error(`Run \`npm install\` in ${repoPath} first.`)
    console.error('Only needed once — node_modules is gitignored and persists across all git checkouts.\n')
    process.exit(1)
  }

  // Capture branch and original HEAD before any checkout
  const branch = getCurrentBranch(repoPath)
  const originalHead = execSync('git rev-parse HEAD', { cwd: repoPath, stdio: 'pipe' }).toString().trim()

  // Stash local changes
  const stashOutput = execSync('git stash', { cwd: repoPath, stdio: 'pipe' }).toString().trim()
  const didStash = !stashOutput.includes('No local changes to save')
  if (didStash) console.log(`   Stashed local changes in ${repoPath}`)

  mkdirSync(outputDir, { recursive: true })

  const months = generateMonths(fromArg)
  console.log(`\n📅 Monthly history: ${repoPath}`)
  console.log(`   ${months[0]} → ${months[months.length - 1]} (${months.length} months)\n`)

  // TODO: loop (Task 3)

  // Restore
  execSync(`git checkout ${branch} --quiet`, { cwd: repoPath, stdio: 'pipe' })
  if (didStash) {
    execSync('git stash pop', { cwd: repoPath, stdio: 'pipe' })
    console.log(`\n   ✓ Restored branch '${branch}' and unstashed local changes`)
  } else {
    console.log(`\n   ✓ Restored branch '${branch}'`)
  }

  console.log(`\n✅ Done (no snapshots computed yet)\n`)
}

main().catch(err => {
  console.error('❌', err)
  process.exit(1)
})
```

- [ ] **Step 2.2: Verify it runs without error**

```bash
cd nx-quality && npx tsx src/monthly-history.ts --from 202501 --repo ../../fidoo-fx-fe
```

Expected: prints month range, "Restored branch 'main'", exits 0. If `node_modules` is absent it should exit 1 with a clear message.

- [ ] **Step 2.3: Commit skeleton**

```bash
git add nx-quality/src/monthly-history.ts
git commit -m "feat: add monthly-history.ts skeleton with pre-flight checks"
```

---

## Task 3: Snapshot loop

**Files:**
- Modify: `nx-quality/src/monthly-history.ts`

- [ ] **Step 3.1: Replace the `// TODO: loop` comment with the full loop**

Replace the `// TODO: loop (Task 3)` comment in `monthly-history.ts` with:

```typescript
  const excludePatterns = loadExcludePatterns()
  let computed = 0
  let skipped = 0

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
        `git rev-list -n 1 --before="${before}" HEAD`,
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
      const packageReports = []

      for (const pkg of pkgs) {
        const files = await getSourceFiles(pkg.absPath, excludePatterns)
        if (files.length === 0) continue
        const [complexity, unitSize, imports] = await Promise.all([
          measureComplexity(files),
          measureUnitSize(files),
          measureImports(files),
        ])
        packageReports.push({
          name: pkg.name,
          path: pkg.relPath,
          loc: countLoc(files),
          sourceFiles: files.length,
          functionCount: complexity.functionCount,
          complexityRatio: complexity.complexityRatio,
          complexityViolationCount: complexity.complexityViolationCount,
          unitSizeRatio: unitSize.unitSizeRatio,
          unitSizeViolationCount: unitSize.unitSizeViolationCount,
          duplicatePercentage: perPackage[pkg.name] ?? 0,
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
    }
  }
```

Also add the missing imports at the top of the file (after the existing imports):

```typescript
import { writeFileSync, readdirSync } from 'fs'  // add writeFileSync, readdirSync to existing fs import
import { getSourceFiles } from './utils/files.js'
import { measureComplexity } from './metrics/complexity.js'
import { measureUnitSize } from './metrics/unitSize.js'
import { measureImports } from './metrics/imports.js'
import { getCouplingMetrics } from './metrics/coupling.js'
import { measureDuplication } from './metrics/duplication.js'
import { buildReport } from './report.js'
import { discoverPackages, countLoc } from './analyze.js'
```

**Important:** the `existsSync` and `mkdirSync` are already imported; merge `writeFileSync` and `readdirSync` into the existing `import { ... } from 'fs'` line.

- [ ] **Step 3.2: Add index rebuild after the restore block**

After the restore block (after the `console.log` for restored branch), add:

```typescript
  // Rebuild index from all present YYYY-MM.json files (cached + newly computed)
  const allFiles = readdirSync(outputDir)
    .filter(f => /^\d{4}-\d{2}\.json$/.test(f))
    .sort()
  writeFileSync(resolve(outputDir, 'index.json'), JSON.stringify(allFiles, null, 2))

  console.log(`\n✅ Monthly history written to ${outputDir}`)
  console.log(`   ${computed} computed, ${skipped} cached, ${allFiles.length} total in index.json\n`)
```

And remove the old `console.log('✅ Done (no snapshots computed yet)')` line.

- [ ] **Step 3.3: Smoke-test with a short range**

Run with just 2 months to verify the loop works end-to-end (pick months you know have commits):

```bash
cd nx-quality && npx tsx src/monthly-history.ts --from 202502 --repo ../../fidoo-fx-fe
```

Expected:
- Each month prints `2025-02 <hash>... ✓`
- Files appear in `.quality/monthly/`
- `index.json` lists the files
- Re-running the same command prints `skipped (cached)` for all months

- [ ] **Step 3.4: Verify caching works**

Run the same command again immediately:

```bash
cd nx-quality && npx tsx src/monthly-history.ts --from 202502 --repo ../../fidoo-fx-fe
```

Expected: all months print `skipped (cached)`, 0 computed, all cached.

- [ ] **Step 3.5: Commit**

```bash
git add nx-quality/src/monthly-history.ts
git commit -m "feat: implement monthly-history snapshot loop with caching"
```

---

## Task 4: Dashboard Monthly tab

**Files:**
- Modify: `nx-quality/dashboard/index.html`

The dashboard currently has three tabs: Snapshot, Trend, Science. We add a **Monthly** tab between Trend and Science. It loads `./monthly/index.json`, reads each `./monthly/YYYY-MM.json`, and renders the same five line charts as Trend — but with `YYYY-MM` x-axis labels.

- [ ] **Step 4.1: Add the Monthly tab button**

In `dashboard/index.html`, find:
```html
    <div class="tab" onclick="showView('trend')">Trend</div>
    <div class="tab" onclick="showView('science')">Science</div>
```

Replace with:
```html
    <div class="tab" onclick="showView('trend')">Trend</div>
    <div class="tab" onclick="showView('monthly')">Monthly</div>
    <div class="tab" onclick="showView('science')">Science</div>
```

- [ ] **Step 4.2: Add the Monthly view div**

Find:
```html
  <!-- Trend view -->
  <div id="view-trend" class="view">
    <div id="trend-content"><div class="notice">Loading history...</div></div>
  </div>
```

After the closing `</div>` of `view-trend`, add:
```html

  <!-- Monthly view -->
  <div id="view-monthly" class="view">
    <div id="monthly-content"><div class="notice">Loading monthly history...</div></div>
  </div>
```

- [ ] **Step 4.3: Add JS to load monthly data**

In the `<script>` block, find:
```javascript
    let history = []
```

Add after it:
```javascript
    let monthlyHistory = []
```

Find the existing history-loading block:
```javascript
    // Load history
    fetch('./history/index.json')
      .then(r => r.json())
      .then(async files => {
        history = await Promise.all(
          files.map(f => fetch(`./history/${f}`).then(r => r.json()).catch(() => null))
        )
        history = history.filter(Boolean)
        renderTrend()
      })
      .catch(() => { /* no history */ })
```

After it, add:
```javascript
    // Load monthly history
    fetch('./monthly/index.json')
      .then(r => r.json())
      .then(async files => {
        monthlyHistory = await Promise.all(
          files.map(f => fetch(`./monthly/${f}`).then(r => r.json()).catch(() => null))
        )
        monthlyHistory = monthlyHistory.filter(Boolean)
        renderMonthly()
      })
      .catch(() => { /* no monthly history */ })
```

- [ ] **Step 4.4: Add `renderMonthly()` function**

Find the closing `}` of `renderTrend()` (at line ~543). After it, add:

```javascript
    function renderMonthly() {
      const container = document.getElementById('monthly-content')
      if (monthlyHistory.length === 0) {
        container.innerHTML = '<div class="notice">No monthly history yet — run: npx tsx src/monthly-history.ts --from YYYYMM</div>'
        return
      }

      const labels = monthlyHistory.map(h => h.timestamp.slice(0, 7))
      const metrics = [
        { key: 'complexityRatio',     infoKey: 'complexity',  label: 'Complexity Ratio',  color: '#fc8181', format: v => (v*100).toFixed(1)+'%' },
        { key: 'unitSizeRatio',       infoKey: 'unitSize',    label: 'Unit Size Ratio',    color: '#f6ad55', format: v => (v*100).toFixed(1)+'%' },
        { key: 'duplicatePercentage', infoKey: 'duplication', label: 'Duplication %',      color: '#68d391', format: v => v.toFixed(1)+'%' },
        { key: 'avgInstability',      infoKey: 'instability', label: 'Avg Instability',    color: '#76e4f7', format: v => v.toFixed(2) },
        { key: 'avgImportsPerFile',   infoKey: 'imports',     label: 'Avg Imports/File',   color: '#b794f4', format: v => v.toFixed(1) },
      ]

      container.innerHTML = `<div class="chart-grid">${metrics.map(m => `
        <div class="chart-container">
          <h3>${m.label} <span class="info-btn" onclick="showInfo('${m.infoKey}',this)">i</span></h3>
          <canvas id="monthly-chart-${m.key}"></canvas>
        </div>`).join('')}</div>`

      for (const m of metrics) {
        const data = monthlyHistory.map(h => h.summary[m.key] ?? 0)
        new Chart(document.getElementById(`monthly-chart-${m.key}`), {
          type: 'line',
          data: {
            labels,
            datasets: [{ data, borderColor: m.color, backgroundColor: m.color + '20', fill: true, tension: 0.3, pointRadius: 4 }],
          },
          options: {
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: '#718096', maxTicksLimit: 12 }, grid: { color: '#1a1d27' } },
              y: { ticks: { color: '#718096' }, grid: { color: '#2d3748' } },
            },
          },
        })
      }
    }
```

- [ ] **Step 4.5: Verify dashboard in browser**

```bash
cd nx-quality && npm run dashboard
```

Open `http://localhost:3000`. Confirm:
- "Monthly" tab appears between Trend and Science
- Clicking it renders five line charts with YYYY-MM x-axis labels (if `.quality/monthly/` has data)
- If no data, shows the "No monthly history yet" notice

- [ ] **Step 4.6: Commit**

```bash
git add nx-quality/dashboard/index.html
git commit -m "feat: add Monthly tab to dashboard"
```

---

## Task 5: package.json script and README

**Files:**
- Modify: `nx-quality/package.json`
- Modify: `nx-quality/README.md`

- [ ] **Step 5.1: Add `monthly` npm script to `package.json`**

In `nx-quality/package.json`, find:
```json
    "history": "tsx src/history.ts",
```

Add after it:
```json
    "monthly": "tsx src/monthly-history.ts",
```

- [ ] **Step 5.2: Verify the npm script works**

```bash
cd nx-quality && npm run monthly -- --from 202502 --repo ../../fidoo-fx-fe
```

Expected: runs and prints cached results (if Task 3 data is already present).

- [ ] **Step 5.3: Add monthly history section to README.md**

In `nx-quality/README.md`, find the `## History replay` section (or wherever the `history` command is documented). After that section, add:

```markdown
## Monthly history

Produces one quality snapshot per calendar month, taken from the state of the repo on the 1st of each month. Results are cached — re-running with a wider `--from` only computes the missing months.

### Pre-requisite (one-time)

```bash
cd path/to/fidoo-fx-fe
npm install
```

`node_modules` is gitignored and persists across all git checkouts — you only need to run this once, not once per month.

### Usage

```bash
# From code_quality/nx-quality/
npm run monthly -- --from 202501

# Or explicitly:
npx tsx src/monthly-history.ts --from 202501 [--repo /path/to/repo] [--output /path/to/output]
```

| Arg | Default | Description |
|-----|---------|-------------|
| `--from` | required | Start month `YYYYMM` (e.g. `202501`) — inclusive |
| `--repo` | `../../fidoo-fx-fe` | Path to the target monorepo |
| `--output` | `../.quality/monthly` | Output directory |

### Output

```
.quality/
  monthly/
    2025-01.json   ← one QualityReport per month
    2025-02.json
    ...
    index.json     ← ordered list of filenames (rebuilt on every run)
```

Each `YYYY-MM.json` has the same structure as `latest.json`. The `timestamp` field is set to `YYYY-MM-01T00:00:00Z`.

### Incremental runs

If `2025-01.json` already exists it is skipped — no checkout, no metrics. Running `--from 202401` after previously running `--from 202501` will compute the 12 missing older months and reuse the existing 12, then rebuild `index.json` to cover all 24.

### Dashboard

After running monthly history, open the dashboard and click the **Monthly** tab to see trend charts with one data point per month.

```bash
npm run dashboard
```
```

- [ ] **Step 5.4: Commit**

```bash
git add nx-quality/package.json nx-quality/README.md
git commit -m "docs: add monthly history npm script and README section"
```

---

## Task 6: Full test suite

- [ ] **Step 6.1: Run the full test suite to confirm nothing is broken**

```bash
cd nx-quality && npm test
```

Expected: all existing tests pass. The new `tests/utils/months.test.ts` also passes.

- [ ] **Step 6.2: Run monthly on a real range and inspect output**

```bash
cd nx-quality && npx tsx src/monthly-history.ts --from 202501 --repo ../../fidoo-fx-fe
```

Verify:
- One `.json` per month in `.quality/monthly/`
- Each file has `timestamp`, `commit`, `summary`, `packages`
- `index.json` lists all files in chronological order
- Re-run produces all `skipped (cached)`

- [ ] **Step 6.3: Verify dashboard end-to-end**

```bash
npm run dashboard
```

Open `http://localhost:3000`, click Monthly tab, confirm charts render with YYYY-MM labels.
