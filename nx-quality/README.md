# nx-quality

A standalone CLI tool that measures code quality across the `fidoo-fx-fe` Nx monorepo and produces a JSON report + static HTML dashboard.

## Overview

nx-quality scans every Nx package (any directory containing a `project.json`) and computes five metrics:

| Metric | What it measures | Tool |
|--------|-----------------|------|
| **Complexity ratio** | Fraction of functions exceeding cyclomatic complexity 10 | ESLint `complexity` rule |
| **Unit size ratio** | Fraction of functions exceeding 50 lines | ESLint `max-lines-per-function` |
| **Avg imports/file** | Average number of import statements per source file | Regex scan |
| **Instability index** | Efferent / (efferent + afferent) coupling per package | `nx graph` output |
| **Duplication %** | Percentage of duplicated lines repo-wide, attributed to packages | `jscpd` |

Each metric has a **warn** and **block** threshold (see [Thresholds](#thresholds)). The `--diff` flag compares consecutive runs and exits with code 1 if any metric newly crosses a threshold — useful in CI.

The `history` command replays past commits to build a trend timeline, which the dashboard renders as line charts. It works with squash-merge PR workflows where `--merges` would find nothing.

## Directory layout

```
code_quality/
├── nx-quality/          ← this tool
│   ├── src/
│   │   ├── analyze.ts   ← main CLI entry point
│   │   ├── history.ts   ← git replay command
│   │   ├── diff.ts      ← regression detection
│   │   ├── report.ts    ← JSON report assembly
│   │   ├── config.ts    ← CLI args + thresholds
│   │   ├── types.ts     ← shared TypeScript interfaces
│   │   ├── metrics/     ← one module per metric
│   │   └── utils/       ← file walker, git helpers
│   ├── dashboard/
│   │   └── index.html   ← static HTML dashboard (source)
│   └── exclude.json     ← glob patterns to skip
└── .quality/            ← output directory (gitignored reports)
    ├── latest.json      ← most recent full report
    ├── previous.json    ← report before the latest (for --diff)
    ├── history/         ← per-commit snapshots (written by history command)
    │   └── index.json
    └── index.html       ← dashboard (copy of dashboard/index.html)
```

## Pre-requirements

### This tool (`nx-quality`)

```bash
cd code_quality/nx-quality
npm install
```

Node 22 required. All dependencies are dev-only (tsx, vitest, eslint, jscpd).

### The monorepo (`fidoo-fx-fe`)

| Metric | Needs monorepo `npm install`? | Why |
|--------|------------------------------|-----|
| Complexity, Unit size, Imports | **No** | Read source files directly; ESLint runs from nx-quality's own `node_modules` |
| Duplication | **No** | `jscpd` is in nx-quality's `node_modules`; scans source files directly |
| **Coupling (instability)** | **Yes** | Runs `npx nx graph` inside the monorepo — requires `nx` in monorepo's `node_modules/.bin/` |

If the monorepo `npm install` hasn't been run, the tool will still complete but coupling/instability will be 0 for all packages and you'll see:

```
⚠️  nx graph failed — coupling metrics will be empty: …
```

To get instability data, run `npm install` in `fidoo-fx-fe` first:

```bash
cd fidoo-fx-fe && npm install
```

This only needs to be done once (or after dependency changes). The other four metrics work immediately without it.

## Usage

### Run analysis on a single package (fast, good for smoke-testing)

```bash
npm run analyze -- --repo ../../fidoo-fx-fe --project fnapp-party
```

Output:
```
📊 nx-quality — analyzing /…/fidoo-fx-fe
   output → /…/.quality

   found 1 packages
   [1/5] coupling...
   [2/5] duplication...
   [3-5/5] fnapp-party (129 files)...

   ✓ analyzed 1 packages

📈 Summary (a6d50691 on fxdev)
   Complexity ratio:    0.0%
   Unit size ratio:     0.0%
   Duplication:         0.0%
   Avg instability:     0.91
   Avg imports/file:    6.1

   Report: /…/.quality/latest.json
```

### Run analysis on the full repo

```bash
npm run analyze -- --repo ../../fidoo-fx-fe
```

Takes 5–10 minutes. Writes `latest.json` to `.quality/` and rotates the previous run to `previous.json`.

### CLI flags

| Flag | Default | Description |
|------|---------|-------------|
| `--repo <path>` | `../../fidoo-fx-fe` | Path to the Nx monorepo root |
| `--project <name>` | _(all packages)_ | Analyse a single package by name |
| `--output <path>` | `../.quality` | Directory to write reports into |
| `--diff` | `false` | Compare to previous run and exit 1 on regression |

### Regression detection (CI mode)

Run twice — the second run compares against the first:

```bash
npm run analyze -- --repo ../../fidoo-fx-fe --diff
```

If any metric newly crosses its warn threshold (or worsens beyond the block threshold), the tool prints a regression table and exits with code 1:

```
⚠️  1 regression(s) detected:

  Package                         Metric                Prev    Curr    Warn
  ────────────────────────────────────────────────────────────────────────────
  fnapp-checkout                  complexityRatio   0.040 → 0.063  (warn: 0.050)
```

### Open the dashboard

```bash
npm run dashboard
```

This copies the dashboard to `.quality/` and starts a local server. Open `http://localhost:3000`.

The dashboard has three sections:

- **Snapshot** — summary metric cards + a sortable table of all packages. Click any row to open the drill-down panel (per-metric gauges, violations list, coupling counts).
- **Trend** — five line charts over time, rendered from the history snapshots.

> The dashboard requires a local server — `fetch()` from `file://` will be blocked by CORS. `npm run dashboard` handles this automatically.

### Build a history timeline

Replay commits (works with squash-merge PRs) since a given date:

```bash
npm run history -- --repo ../../fidoo-fx-fe --since 2026-01-01
```

This checks out each commit, runs the per-package metrics (duplication is skipped for speed), writes a snapshot JSON to `.quality/history/`, and restores `HEAD`. Then open the dashboard to see the Trend view.

> **Requires a full clone.** If the monorepo is a shallow clone, the command will exit with an error. Fix it with:
> ```bash
> cd fidoo-fx-fe && git fetch --unshallow
> ```

> **Warning:** The history command does `git checkout` on the monorepo. If interrupted it will leave the monorepo in a detached HEAD state — run `git checkout fxdev` to recover.

#### History flags

| Flag | Default | Description |
|------|---------|-------------|
| `--repo <path>` | `../../fidoo-fx-fe` | Path to the Nx monorepo root |
| `--since <date>` | `2025-09-01` | Replay commits from this date onward |
| `--output <path>` | `../.quality/history` | Directory to write snapshot JSONs |
| `--max <n>` | `50` | Cap the number of commits replayed (most recent N) |

### Monthly history

One snapshot per calendar month, taken at the 1st of each month. Results are cached — re-running with a wider `--from` only computes missing months.

**Pre-requisite (one-time):**

First, install dependencies in the target monorepo:

```bash
cd path/to/fidoo-fx-fe
npm install
```

This installs `node_modules` and persists across git checkouts. It is only needed once (or after dependency changes).

**Usage:**

```bash
npm run monthly -- --from 202501
# or with explicit options:
npx tsx src/monthly-history.ts --from 202501 [--repo /path] [--output /path]
```

**Arguments:**

| Arg | Default | Description |
|-----|---------|-------------|
| `--from` | required | Start month `YYYYMM` (e.g. `202501`), inclusive |
| `--repo` | `../../fidoo-fx-fe` | Path to target monorepo |
| `--output` | `../.quality/monthly` | Output directory |

**Output:**

Each run writes one JSON file per month and rebuilds an index:

```
.quality/
  monthly/
    2025-01.json   ← one QualityReport per month
    2025-02.json
    ...
    index.json     ← ordered list of filenames (rebuilt on every run)
```

**Incremental runs:** If a month's file already exists it is skipped. Running `--from 202401` after `--from 202501` computes the 12 missing older months, reuses existing snapshots, and rebuilds `index.json` covering all 24.

**View the results:** After running, open the dashboard and click the **Monthly** tab:

```bash
npm run dashboard
```

## Thresholds

Defined in `src/config.ts`. All thresholds are applied per-package unless noted.

| Metric | Warn | Block | Scope |
|--------|------|-------|-------|
| Complexity ratio | 5% | 10% | package |
| Unit size ratio | 5% | 10% | package |
| Duplication % | 3% | 5% | repo |
| Duplication % | 5% | 10% | package |
| Instability index | 0.80 | 0.90 | package |
| Avg imports/file | 15 | 20 | package |

**Complexity ratio** = functions with cyclomatic complexity > 10 ÷ total functions in package.
**Unit size ratio** = functions over 50 lines ÷ total functions in package.
**Instability** = efferent dependencies ÷ (efferent + afferent). 0 = stable (depended on), 1 = unstable (depends on many others).

## Excluded paths

Defined in `exclude.json`. The following are skipped by all metrics:

```
**/generated/**
**/mockMerkData/**
**/*.spec.ts / **/*.spec.tsx
**/*.test.ts / **/*.test.tsx
**/__tests__/**
**/dist/**
**/node_modules/**
```

To add exclusions, edit `exclude.json`.

## Validating a fresh run with a colleague

Here is a quick walkthrough for onboarding a new developer or confirming the tool is working correctly.

### 1. Run a single-package analysis

Pick any package you know well:

```bash
npm run analyze -- --repo ../../fidoo-fx-fe --project <your-package>
```

Check the console output:
- `found 1 packages` — package was discovered
- `coupling...` line appears — nx graph ran (or gracefully skipped if nx isn't installed in the monorepo)
- `duplication...` line appears — jscpd ran
- Summary prints with all five metrics

### 2. Inspect the JSON output

```bash
cat ../.quality/latest.json | head -60
```

You should see a `summary` block with all five metric keys, a `thresholds` block, and a `packages` array with one entry. Key things to spot-check:

- `summary.avgImportsPerFile` — should be a plausible number (e.g. 5–15 for a typical package)
- `packages[0].coupling.instability` — between 0 and 1
- `packages[0].violations` — array (may be empty; that's fine)
- `timestamp`, `commit`, `branch` — filled in from the repo's git state

### 3. Open the dashboard

```bash
npm run dashboard
# → http://localhost:3000
```

Click the package row in the table. The drill-down panel should show five gauges with colour-coded values (green / amber / red based on thresholds). If there are violations, they appear in a table below the gauges.

### 4. Run the full repo (optional, ~5–10 min)

```bash
npm run analyze -- --repo ../../fidoo-fx-fe
```

Then reopen the dashboard (`npm run dashboard`) to see all packages ranked by metric.

### 5. Test regression detection

Run the full repo twice, then:

```bash
npm run analyze -- --repo ../../fidoo-fx-fe --diff
```

On the second run, `previous.json` exists so the diff will compare. If nothing changed, you'll see:

```
✅ No regressions detected
```

### 6. Run the test suite

```bash
npm test
```

All 22 tests should pass in under 2 seconds. If any fail, check that `node_modules` is installed (`npm install`) and that you're on Node 22+.

## Verifying the metrics work: good vs bad code examples

Each metric has a set of minimal fixture files in `tests/fixtures/` and a corresponding unit test that proves the metric catches violations. The unit tests are the fastest way to verify the tool is working correctly before running it against the full monorepo.

```bash
npm test
# 22 tests pass in < 2 seconds
```

Below is a per-metric breakdown of what triggers a violation, what "safe" code looks like, and where to see real signals in the monorepo.

---

### Complexity (cyclomatic complexity ratio)

**What triggers it:** A function where the number of independent paths through the code exceeds 10. Each `if`, `else if`, `switch case`, ternary `?`, `&&`, `||` adds one path.

**Bad — triggers a violation** (`tests/fixtures/complex.ts`):
```typescript
export function complexFunction(a: number, b: number, c: number): string {
  if (a > 0) {
    if (b > 0) {
      if (c > 0) { return 'all positive' }
      else if (c < -10) { return 'c very negative' }
      else { return 'c slightly negative' }
    } else if (b < -10) { return 'b very negative' }
    else { return 'b slightly negative' }
  } else if (a < -10) { return 'a very negative' }
  else if (a === 0) { return 'a is zero' }
  else { return 'a slightly negative' }
}
// ESLint complexity: 11 → violation (threshold: 10)
```

**Good — no violation** (`tests/fixtures/simple.ts`):
```typescript
export const add = (a: number, b: number): number => a + b
// ESLint complexity: 1 → clean
```

**Verify with the unit test:**
```bash
npx vitest run tests/metrics/complexity.test.ts
```

**In the JSON report**, look at a package's entry:
```json
"complexityRatio": 0.08,
"complexityViolationCount": 4,
"violations": [
  { "metric": "complexity", "file": "…/handler.ts", "line": 23, "value": 13, "threshold": 10 }
]
```
A `complexityRatio` above `0.05` (warn) or `0.10` (block) means more than 5–10% of functions in the package are too complex. The `violations` array tells you exactly which functions and lines to fix.

**Monorepo signal:** Run against `fnapp-party` — the package has 129 files. If `complexityRatio` is `0`, the package's functions are all within threshold. If you open `src/addCmProduct/addCmProduct.ts` and count the `if` branches, you'll see why many application-layer functions stay clean: they delegate to helper functions rather than nesting logic.

---

### Unit size (function length ratio)

**What triggers it:** A function body that exceeds 50 executable lines (blank lines and comments excluded).

**Bad — triggers a violation** (`tests/fixtures/large.ts`):
```typescript
export function largeFunction(input: string): string {
  const line01 = input.trim()
  const line02 = line01.toLowerCase()
  // … 48 more lines …
  return line50
}
// 51 executable lines → violation (threshold: 50)
```

**Good — no violation** (`tests/fixtures/simple.ts`):
```typescript
export const add = (a: number, b: number): number => a + b
// 1 line → clean
```

**Verify with the unit test:**
```bash
npx vitest run tests/metrics/unitSize.test.ts
```

**In the JSON report:**
```json
"unitSizeRatio": 0.06,
"unitSizeViolationCount": 3,
"violations": [
  { "metric": "unitSize", "file": "…/buildPayload.ts", "line": 1, "value": 72, "threshold": 50 }
]
```
The `value` is the actual line count of the offending function. A ratio above `0.05` (warn) means more than 1 in 20 functions in the package is too long.

---

### Avg imports/file

**What triggers it:** The average number of `import` statements across all source files in a package exceeds 15 (warn) or 20 (block). Both value imports and `import type` count; re-exports (`export { … } from`) do not.

**Bad — high import count** (`tests/fixtures/many-imports.ts`):
```typescript
import { a } from './a'
import { b } from './b'
// … 16 more import lines …
import type { S } from './s'
// 18 imports in one file
```

**Good — low import count** (`tests/fixtures/simple.ts`):
```typescript
import { foo } from './foo'
import { bar } from './bar'
// 2 imports
```

**Verify with the unit test:**
```bash
npx vitest run tests/metrics/imports.test.ts
```

**In the JSON report:**
```json
"avgImportsPerFile": 18.3
```

**Real monorepo signal:** `fnapp-party/src/businessStructures.ts` has **51 import lines** and `fnapp-party/src/index.ts` has **49**. These barrel/aggregation files pull the package average up. Run:

```bash
npm run analyze -- --repo ../../fidoo-fx-fe --project fnapp-party
cat ../.quality/latest.json | python3 -c "import json,sys; p=json.load(sys.stdin)['packages'][0]; print('avg imports:', p['avgImportsPerFile'])"
```

If you see `6.1`, that's the average over all 129 files. The barrel files are outliers but most files are clean — that's what the average reveals.

---

### Instability index (coupling)

**What triggers it:** A package where efferent (outgoing) dependencies outnumber or overwhelm afferent (incoming) ones. Formula: `efferent / (efferent + afferent)`. Ranges from 0 (stable, many things depend on it) to 1 (unstable, depends on everything, nothing depends on it).

**Interpretation:**

| Instability | Meaning | Example |
|-------------|---------|---------|
| 0.0 | Fully stable — a foundational library | `platform-shared` |
| 0.5 | Balanced — both used by others and uses others | mid-layer SDKs |
| 1.0 | Fully unstable — leaf package, depends on many, nothing depends on it | `fnapp-scripts`, leaf apps |

Neither extreme is inherently wrong — leaf apps are expected to be fully unstable. The warn threshold (`0.80`) is intended to catch **mid-layer packages** that have drifted to depend on too many things.

**Verify with the unit test** (uses a 4-package fixture graph):
```bash
npx vitest run tests/metrics/coupling.test.ts
```

**Real monorepo signal — already above threshold:**
```bash
npm run analyze -- --repo ../../fidoo-fx-fe --project fnapp-party
```
```
Avg instability: 0.91   ← above block threshold (0.90)
```

```bash
npm run analyze -- --repo ../../fidoo-fx-fe --project fnapp-scripts
```
```
Avg instability: 1.00   ← maximum instability (leaf package)
```

Compare with a stable library:
```bash
npm run analyze -- --repo ../../fidoo-fx-fe --project platform-shared
```
```
Avg instability: 0.18   ← stable, many packages depend on it
```

**In the JSON report:**
```json
"coupling": { "afferent": 2, "efferent": 19, "instability": 0.905 }
```
`fnapp-party` has 19 outgoing dependencies and only 2 incoming — the dashboard will colour this **red**.

---

### Duplication %

**What it measures:** Percentage of lines that appear in more than one place, repo-wide (via `jscpd` with a minimum token threshold of 50). Results are then attributed to packages by file path.

There is no unit test for this metric — `jscpd` is slow and requires a real codebase. To verify it works:

```bash
# Run against the full repo (takes 5–10 min)
npm run analyze -- --repo ../../fidoo-fx-fe
cat ../.quality/latest.json | python3 -c "
import json, sys
r = json.load(sys.stdin)
print('repo duplication:', r['summary']['duplicatePercentage'], '%')
pkgs = sorted(r['packages'], key=lambda p: p['duplicatePercentage'], reverse=True)
for p in pkgs[:5]:
    print(f\"  {p['name']}: {p['duplicatePercentage']:.1f} clone lines\")
"
```

A `duplicatePercentage` of `0` on a single-package run is expected — `jscpd` needs cross-file comparison across the full codebase to find meaningful clones.

---

### Reading the dashboard colours

When you open `npm run dashboard`, each metric cell is coloured based on where it sits relative to the thresholds:

- **Green** — below warn threshold — no action needed
- **Amber** — between warn and block — worth investigating
- **Red** — above block threshold — should be addressed

Click any row to open the drill-down panel. The **Violations** table shows the exact file, line number, actual value, and threshold for every complexity and unit-size violation in that package — giving you a direct link to the code that needs attention.

## Development

```bash
npm test          # run tests once
npm run test:watch  # watch mode
```

The codebase is TypeScript ESM (`"type": "module"`). All source imports use `.js` extensions (resolved by tsx at runtime). No build step is needed — `tsx` runs TypeScript directly.
