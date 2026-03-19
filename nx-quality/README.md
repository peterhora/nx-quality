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

The `history` command replays past merge commits to build a trend timeline, which the dashboard renders as line charts.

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

Replay all merge commits since a given date:

```bash
npm run history -- --repo ../../fidoo-fx-fe --since 2026-01-01
```

This checks out each commit, runs the per-package metrics (duplication is skipped for speed), writes a snapshot JSON to `.quality/history/`, and restores `HEAD`. Then open the dashboard to see the Trend view.

> **Warning:** The history command does `git checkout` on the monorepo. If interrupted it will leave the monorepo in a detached HEAD state — run `git checkout fxdev` to recover.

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

## Development

```bash
npm test          # run tests once
npm run test:watch  # watch mode
```

The codebase is TypeScript ESM (`"type": "module"`). All source imports use `.js` extensions (resolved by tsx at runtime). No build step is needed — `tsx` runs TypeScript directly.
