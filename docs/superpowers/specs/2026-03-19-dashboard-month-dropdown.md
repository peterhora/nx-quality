# Spec: Remove Trend Tab, Add Month Dropdown to Snapshot View

**Date:** 2026-03-19
**File:** `nx-quality/dashboard/index.html`

## Summary

Two changes to the nx-quality dashboard:
1. Remove the Trend tab entirely (superseded by the Monthly tab).
2. Replace the Snapshot view's static `latest.json` load with a month dropdown backed by `monthly/index.json`.

## Assumptions

- Monthly snapshot JSON files (e.g. `monthly/2025-01.json`) have the same `QualityReport` schema as `latest.json`: they contain `.summary`, `.packages`, and `.thresholds`. `render()` works against them unchanged.
- `monthly/index.json` contains an array of full filenames with `.json` extensions, e.g. `["2025-01.json", "2025-02.json", ...]`. This is confirmed by the existing `fetch('./monthly/index.json')` block which uses `files.map(f => fetch('./monthly/' + f))`. The dropdown strips `.json` to form option values (e.g. `"2025-01"`), then re-appends it to fetch (e.g. `./monthly/2025-01.json`).
- The filename stem (e.g. `2025-01`) and `h.timestamp.slice(0, 7)` in the JSON content refer to the same month. The dropdown uses the filename stem as the display label.

## Changes

### 1. Remove Trend Tab

Remove the following from `index.html`:

- The `<div class="tab" ...>Trend</div>` button in the `.tabs` bar.
- The `<div id="view-trend" ...>` view div and all its contents.
- The `fetch('./history/index.json')` block (~lines 356–365) and its callback. **Important:** this block is immediately followed by the separate `fetch('./monthly/index.json')` block (~lines 367–377) which populates `monthlyHistory` for the Monthly tab — leave that block untouched.
- The `renderTrend()` function (the only consumer of `history`).
- The `let history = []` variable declaration and all references to it.

### 2. Month Dropdown in Snapshot View

**HTML — `#month-select` is static HTML:**

`#month-select` is a static HTML element (not dynamically inserted by JS). It is already present in the DOM when JS runs. Insert it as the first child of `#view-snapshot`, before `#summary-cards`:

```html
<div id="view-snapshot" class="view active">
  <select id="month-select" style="background:#1a1d27;border:1px solid #2d3748;color:#e2e8f0;padding:6px 10px;border-radius:6px;font-size:0.85rem;margin-bottom:16px;"></select>
  <div class="summary" id="summary-cards"></div>
  <table id="pkg-table">...</table>
  <div id="drilldown" style="display:none"></div>
</div>
```

**Data loading — snapshot dropdown:**

Remove the existing `fetch('./latest.json')` call and its `.catch`.

Add a new fetch dedicated to the dropdown. This is **intentionally separate** from the existing `fetch('./monthly/index.json')` block that populates `monthlyHistory` for the Monthly tab's charts — they serve different purposes and must not be merged:

```
fetch('./monthly/index.json')                       // dropdown-specific fetch
  → on success:
      parse file list: ["2025-01.json", "2025-02.json", ...]
      strip ".json" from each entry to get option values: ["2025-01", "2025-02", ...]
      sort newest-first
      if list is empty → show empty-state (see below)
      populate <select id="month-select"> with <option value="YYYY-MM">YYYY-MM</option>
      select newest entry (index 0) as default
      fetch ./monthly/<newest>.json → report = data → render()
  → on failure → show empty-state (see below)
```

**Interaction:**

Add a `change` event listener on `#month-select`:
- Fetch `./monthly/${selectedValue}.json`
- On success: `report = data; render()`
- On error: set `document.getElementById('meta').textContent = 'Error loading ' + selectedValue`

**render() — meta line:**

`render()` currently sets `#meta` to:
```js
`commit ${report.commit} · ${report.branch} · ${new Date(report.timestamp).toLocaleString()} · ${s.packageCount} packages`
```

Replace this with:
```js
`${document.getElementById('month-select').value} · ${s.packageCount} packages`
```

Dropping `report.commit`, `report.branch`, and `report.timestamp` from the meta line is **intentional**: monthly snapshots represent the state at the 1st of the month, not a specific commit, so the month label is more meaningful.

No other changes to `render()` are needed.

**Empty state:**

If the monthly index fetch fails or returns an empty list, the view is replaced entirely. Since `#month-select` is static HTML inside `#view-snapshot`, overwriting `view-snapshot.innerHTML` will also remove it — this is intentional for the empty state:

```js
document.getElementById('meta').textContent = ''
document.getElementById('view-snapshot').innerHTML =
  '<div class="notice">No monthly data yet — run: npx tsx src/monthly-history.ts --from YYYYMM</div>'
```

## Out of Scope

- No "Latest run" / `latest.json` option in the dropdown.
- No changes to the Monthly tab, Science tab, or data generation scripts.
- No changes to `renderMonthly()`, `monthlyHistory`, or the existing monthly fetch block.
