# Monthly History — Design Spec

**Date:** 2026-03-19
**Status:** Approved

---

## Overview

A new script `src/monthly-history.ts` that produces one quality snapshot per calendar month, taken from the state of the repo on the 1st of each month. Snapshots are written to `monthly/YYYY-MM.json` and indexed by `monthly/index.json`. The dashboard Trend view gains a Monthly tab reading this index.

---

## CLI Interface

```
npx tsx src/monthly-history.ts --from 202501 [--repo <path>] [--output <path>]
```

| Arg | Default | Description |
|---|---|---|
| `--from` | required | Start month in `YYYYMM` format (inclusive) |
| `--repo` | `../../fidoo-fx-fe` | Path to target monorepo |
| `--output` | `../.quality/monthly` | Output directory for monthly snapshots |

A convenience npm script is added to `nx-quality/package.json`:

```json
"monthly": "tsx src/monthly-history.ts"
```

The script generates months from `--from` through the current calendar month (e.g. run in March 2026 → months 2025-01 through 2026-03).

---

## Pre-flight Checks

Executed before any git operations, in this order:

1. **`--from` validation** — must match `YYYYMM`, month must be 01–12. Exit 1 with a clear message if invalid.
2. **Shallow clone check** — same as `history.ts`: detect `.git/shallow`, print instructions to run `git fetch --unshallow`, exit 1.
3. **`node_modules` presence check** — verify `<repoPath>/node_modules` exists. If absent, print:
   > *"Run `npm install` in `<repoPath>` first. Only needed once — `node_modules` is gitignored and persists across all git checkouts."*
   Exit 1.
4. **Capture branch and HEAD** — call `getCurrentBranch(repoPath)` and `git rev-parse HEAD` once here, before any checkout, storing both for use in the restore step.
5. **Stash local changes** — `git stash` in target repo. Capture the output and set `didStash = !output.includes('No local changes to save')`. Only call `git stash pop` during restore if `didStash` is true.

---

## Monthly Snapshot Loop

### Month list generation

Build an ordered array of `YYYY-MM` strings from `--from` through the current month. Example: `--from 202501` in March 2026 → `["2025-01", "2025-02", ..., "2026-03"]`.

### Per-month algorithm

Each iteration is wrapped in `try/catch`. On failure, log a warning and continue to the next month — do not abort the loop or skip the final restore.

For each `YYYY-MM`:

1. **Skip if already computed** — if `<outputDir>/YYYY-MM.json` exists, log `skipped (cached)` and continue to the next month. No git checkout, no metrics.
2. **Find commit** — `git rev-list -n 1 --before="YYYY-MM-02 00:00:00" HEAD` in the target repo. This returns the last commit that existed on or before midnight on the 1st of the month. `--before="YYYY-MM-02"` is the correct boundary for all months including the current one (e.g. in mid-March, `--before="2026-03-02"` returns the last commit on or before March 1st).
3. **No commit found** — if the command returns empty (repo predates that month), log a warning and skip.
4. **Checkout** — `git checkout <hash> --quiet`.
5. **Run all five metrics:**
   - Complexity (ESLint AST, per-package)
   - Unit size (ESLint AST, per-package)
   - Imports (ESLint AST, per-package)
   - Coupling — `npx nx graph` with `cwd: repoPath`. Gracefully returns `{}` on failure.
   - Duplication — `npx jscpd` resolved from `nx-quality/node_modules`. Intermediate output goes to `<outputDir>/jscpd-tmp/` (overwritten each iteration — sequential processing means no collision). Gracefully returns `{ repoPercentage: 0, perPackage: {} }` on failure. Each package's `duplicatePercentage` is populated from `perPackage[pkg.name] ?? 0` — the same pattern as `analyze.ts`.
6. **Build report** — `buildReport(packageReports, repoPercentage, shortHash, branch)` where `shortHash` is `hash.slice(0, 8)` for consistency with `history.ts`. Override `report.timestamp` to `${YYYY}-${MM}-01T00:00:00Z`.
7. **Write** — `monthly/YYYY-MM.json`. Written even if the commit hash is identical to the previous month (produces a flat line in the chart, honestly reflecting no change).

### Deduplication behaviour

If two consecutive months resolve to the same commit hash (no commits landed between them), both months still get a JSON file. The chart renders a flat segment — an accurate representation that no changes occurred.

### Restore

After the loop (runs even if iterations errored):
- `git checkout <branch> --quiet` where `<branch>` is the branch name captured during pre-flight (before any checkout). Using the branch name avoids leaving the repo in detached HEAD state.
- `git stash pop` only if `didStash` is true (set during pre-flight).

---

## Output Layout

Monthly output is written to `<outputDir>/` (default: `../.quality/monthly/`), which is a sibling of `../.quality/history/` — not nested inside it.

```
.quality/
  latest.json
  previous.json
  history/          ← per-commit snapshots (history.ts)
  monthly/          ← per-month snapshots (monthly-history.ts)
    2025-01.json
    2025-02.json
    ...
    index.json
  jscpd-tmp/        ← existing single-run tmp (analyze.ts)
```

The `jscpd-tmp/` dir inside `monthly/` is used for intermediate jscpd output during the monthly loop and is safe to delete after the run.

## Output Format

Each `YYYY-MM.json` is a `QualityReport` (identical shape to `latest.json`):

```jsonc
{
  "timestamp": "2025-01-01T00:00:00Z",
  "commit": "<hash>",
  "branch": "main",
  "summary": { ... },
  "packages": [ ... ]
}
```

`monthly/index.json` is an ordered array of filenames, written after the loop completes. It is built from all `YYYY-MM.json` files present in the output directory (both cached and newly computed), sorted chronologically — so re-runs correctly include previously computed months:

```json
["2025-01.json", "2025-02.json", ..., "2026-03.json"]
```

---

## Dashboard Integration

The existing Trend view reads `history/index.json` (per-commit snapshots). The dashboard gains a **Monthly** tab that reads `monthly/index.json` when present.

- X-axis labels: `YYYY-MM` strings
- Same metrics and chart structure as the per-commit Trend view
- No structural change to `QualityReport` — same JSON shape, different file path and directory

---

## npm / npx Dependency Strategy

**Core insight:** `node_modules` is listed in `.gitignore` and is therefore never modified by git checkout. Running `npm install` once in the target repo at any commit is sufficient for all historical checkouts.

| Tool | Resolved from | Requirement |
|---|---|---|
| `npx jscpd` | `nx-quality/node_modules` | Always available (local devDep) |
| `npx nx graph` | `<repoPath>/node_modules` | Requires one-time `npm install` in target repo |

Both tools fail gracefully (coupling → `{}`, duplication → `0`) so a partial failure produces a usable snapshot rather than a hard crash.

---

## README Update

A new section in `nx-quality/README.md` documents:
- Purpose of monthly history
- The one-time `npm install` pre-requisite
- CLI usage with `--from` example
- Output file locations
- How to view results in the dashboard
