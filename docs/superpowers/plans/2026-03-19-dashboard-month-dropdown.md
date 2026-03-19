# Dashboard Month Dropdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the Trend tab from the dashboard and replace the static `latest.json` snapshot with a month dropdown backed by `monthly/index.json`.

**Architecture:** All changes are confined to `nx-quality/dashboard/index.html` — a self-contained single-file dashboard with inline JS. No build step or test framework exists; verification is manual via `npm run dashboard`. Tasks proceed in order: remove dead code first, then add new behaviour.

**Tech Stack:** Vanilla HTML/JS, Chart.js (CDN), served via `npx serve .quality/`

---

## File Map

| File | Change |
|------|--------|
| `nx-quality/dashboard/index.html` | Remove Trend tab + history code; add month dropdown; update render() |

No new files. No other files touched.

---

### Task 1: Remove Trend tab button and view

**Files:**
- Modify: `nx-quality/dashboard/index.html` (lines ~132, ~148–150)

- [ ] **Step 1: Delete the Trend tab button**

In the `.tabs` div (around line 131–135), remove:
```html
<div class="tab" onclick="showView('trend')">Trend</div>
```

- [ ] **Step 2: Delete the Trend view div**

Remove the entire `#view-trend` block (around lines 148–150):
```html
<!-- Trend view -->
<div id="view-trend" class="view">
  <div id="trend-content"><div class="notice">Loading history...</div></div>
</div>
```

- [ ] **Step 3: Verify in browser**

Run `npm run dashboard` in `nx-quality/`. Open the dashboard. Confirm only three tabs are visible: Snapshot, Monthly, Science. Clicking any of them switches the view correctly.

- [ ] **Step 4: Commit**

```bash
git add nx-quality/dashboard/index.html
git commit -m "feat: remove trend tab from dashboard"
```

---

### Task 2: Remove history variable, history fetch, and renderTrend()

**Files:**
- Modify: `nx-quality/dashboard/index.html` (lines ~282, ~356–365, ~523–562)

- [ ] **Step 1: Remove `let history = []`**

In the script block, remove the line (around line 282):
```js
let history = []
```

- [ ] **Step 2: Remove the `fetch('./history/index.json')` block**

Remove the entire block (around lines 356–365). It starts with `// Load history` and ends with the closing `})`. **Do not touch** the next block which starts with `// Load monthly history` — that one must stay.

```js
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

- [ ] **Step 3: Remove `renderTrend()`**

Remove the entire `renderTrend()` function (around lines 523–562).

- [ ] **Step 4: Verify no broken references**

Search the file for any remaining references to `history` (not `monthlyHistory`). There should be none. Also confirm `renderTrend` does not appear anywhere.

- [ ] **Step 5: Commit**

```bash
git add nx-quality/dashboard/index.html
git commit -m "feat: remove history data loading and renderTrend"
```

---

### Task 3: Add month dropdown HTML

**Files:**
- Modify: `nx-quality/dashboard/index.html` (inside `#view-snapshot`)

- [ ] **Step 1: Insert `<select id="month-select">` as first child of `#view-snapshot`**

The `#view-snapshot` div currently looks like:
```html
<div id="view-snapshot" class="view active">
  <div class="summary" id="summary-cards"></div>
  <table id="pkg-table">
    <thead id="pkg-thead"></thead>
    <tbody id="pkg-tbody"></tbody>
  </table>
  <div id="drilldown" style="display:none"></div>
</div>
```

Add the `<select>` before `#summary-cards`:
```html
<div id="view-snapshot" class="view active">
  <select id="month-select" style="background:#1a1d27;border:1px solid #2d3748;color:#e2e8f0;padding:6px 10px;border-radius:6px;font-size:0.85rem;margin-bottom:16px;"></select>
  <div class="summary" id="summary-cards"></div>
  <table id="pkg-table">
    <thead id="pkg-thead"></thead>
    <tbody id="pkg-tbody"></tbody>
  </table>
  <div id="drilldown" style="display:none"></div>
</div>
```

- [ ] **Step 2: Verify HTML structure**

Open the dashboard. The Snapshot tab should show an empty dropdown above the (currently empty) summary cards area.

- [ ] **Step 3: Commit**

```bash
git add nx-quality/dashboard/index.html
git commit -m "feat: add month select dropdown HTML to snapshot view"
```

---

### Task 4: Replace latest.json fetch with monthly dropdown loader

**Files:**
- Modify: `nx-quality/dashboard/index.html` (around lines 345–353)

- [ ] **Step 1: Remove the `fetch('./latest.json')` block**

Remove:
```js
// Load report
fetch('./latest.json')
  .then(r => r.json())
  .then(data => {
    report = data
    render()
  })
  .catch(() => {
    document.getElementById('meta').textContent = 'Error: could not load latest.json — run: npx serve .quality/'
  })
```

- [ ] **Step 2: Add the dropdown loader in its place**

Insert the following block where the removed code was:

```js
// Load monthly snapshot list and populate dropdown
fetch('./monthly/index.json')
  .then(r => r.json())
  .then(async files => {
    const months = files
      .map(f => f.replace('.json', ''))
      .sort()
      .reverse()

    if (months.length === 0) {
      document.getElementById('meta').textContent = ''
      document.getElementById('view-snapshot').innerHTML =
        '<div class="notice">No monthly data yet — run: npx tsx src/monthly-history.ts --from YYYYMM</div>'
      return
    }

    const sel = document.getElementById('month-select')
    months.forEach(m => {
      const opt = document.createElement('option')
      opt.value = m
      opt.textContent = m
      sel.appendChild(opt)
    })
    sel.value = months[0]

    const data = await fetch(`./monthly/${months[0]}.json`).then(r => r.json())
    report = data
    render()
  })
  .catch(() => {
    document.getElementById('meta').textContent = ''
    document.getElementById('view-snapshot').innerHTML =
      '<div class="notice">No monthly data yet — run: npx tsx src/monthly-history.ts --from YYYYMM</div>'
  })
```

- [ ] **Step 3: Add `change` event listener for the dropdown**

After the block above (still in the top-level script, outside any function), add:

```js
document.getElementById('month-select').addEventListener('change', function () {
  fetch(`./monthly/${this.value}.json`)
    .then(r => r.json())
    .then(data => {
      report = data
      render()
    })
    .catch(() => {
      document.getElementById('meta').textContent = 'Error loading ' + this.value
    })
})
```

- [ ] **Step 4: Verify in browser**

Open the dashboard. The Snapshot tab should show the dropdown populated with available months (newest selected by default), and the summary cards and package table should render with the newest month's data. Selecting a different month in the dropdown should update the table.

- [ ] **Step 5: Commit**

```bash
git add nx-quality/dashboard/index.html
git commit -m "feat: load snapshot from monthly dropdown instead of latest.json"
```

---

### Task 5: Update render() meta line

**Files:**
- Modify: `nx-quality/dashboard/index.html` (inside `render()`, around line 405–406)

- [ ] **Step 1: Replace the meta textContent line**

Inside `render()`, find:
```js
document.getElementById('meta').textContent =
  `commit ${report.commit} · ${report.branch} · ${new Date(report.timestamp).toLocaleString()} · ${s.packageCount} packages`
```

Replace with:
```js
document.getElementById('meta').textContent =
  `${document.getElementById('month-select').value} · ${s.packageCount} packages`
```

- [ ] **Step 2: Verify in browser**

Open the dashboard. The meta line below the title should show e.g. `2025-11 · 42 packages` instead of the commit/branch/timestamp string. Changing the dropdown month should update the meta line.

- [ ] **Step 3: Verify drilldown still works**

Click a package row. The drilldown should open and show that package's metrics from the selected month. Close and change month, click a row again — drilldown should reflect the newly selected month.

- [ ] **Step 4: Commit**

```bash
git add nx-quality/dashboard/index.html
git commit -m "feat: show selected month in snapshot meta line"
```
