# C3G Salesforce Tools Library — Repository Specification

This repository (`Caffeinated-Cloud-Consulting-Group/salesforce-tools`) provides a collection of small, independent, zero-dependency client-side Salesforce engineering tools sharing a single lightweight core. Each tool ships as a self-contained IIFE bundle loaded from jsDelivr inside Carrd Pro Plus Embeds on [caffeinatedcloudconsultinggroup.com](https://caffeinatedcloudconsultinggroup.com) (or any HTML page).

---

## 1. Tools & Bundle Budgets

| Tool | Key | Bundle | Minified Budget | Gzipped Budget | Purpose |
|---|---|---|---|---|---|
| Salesforce ID Converter | `id` | `dist/id.min.js` | ≤ 28 KB | ≤ 11 KB | Convert record IDs between 15 and 18 characters (single & bulk up to 1,000 lines) with URL extraction, case restoration, CSV export, and 5-bit checksum inspection. |
| SOQL Date Literal Explainer | `dates` | `dist/dates.min.js` | ≤ 34 KB | ≤ 13.5 KB | Compute exact local & UTC (`Z`) boundaries and SOQL `WHERE` clauses for all 44 documented SOQL date literals across all 7 comparison operators (`=`, `!=`, `<>`, `<`, `<=`, `>`, `>=`). |
| Salesforce Cron Expression Builder | `cron` | `dist/cron.min.js` | ≤ 45 KB | ≤ 18 KB | Build, validate, explain, preview next runs, and generate Apex snippets for Salesforce `System.schedule` 6/7-field cron expressions. |
| Combined Bundle (optional) | `all` | `dist/all.min.js` | ≤ 76 KB | ≤ 29 KB | All three tools sharing one copy of core for local demos or single-script hosts. |

### Shared Guarantees
- **100% Client-Side & Zero Network:** No server, `fetch`, XHR, beacons, remote fonts, or remote images. Icons are inline SVGs; CSV export uses local `Blob` URLs.
- **Zero Storage / Tracking:** No cookies, `localStorage`, `sessionStorage`, or analytics inside widgets.
- **Record ID Privacy:** Record IDs never enter URL query parameters or hashes.
- **Carrd CSS Isolation:** All classes use `sfc-` prefixes scoped under `.sfc-root`, protecting against Carrd resets (`text-align: center`, dynamic root `font-size`) without leaking global styles.
- **Accessibility:** WCAG 2.2 AA contrast, visible `<label>` elements, keyboard-first navigation, `aria-invalid` / `aria-describedby` error binding, debounced `aria-live="polite"` announcements, `prefers-reduced-motion`, and zero horizontal overflow at `375px`.

---

## 2. Mount & JavaScript API

Auto-mounts elements with `data-sfc-tool="id" | "dates" | "cron"` on `DOMContentLoaded` (or immediately if ready). Manual API on `window.C3GTools`:

```js
const cron = C3GTools.cron.mount('#cron', { nextRuns: 5 });
const ids = C3GTools.id.mount('#ids', { mode: 'single' });
const dates = C3GTools.dates.mount('#dates', { defaultLiteral: 'LAST_N_DAYS:30' });

C3GTools.mountAll(root);
C3GTools.version;

// Pure calculation APIs
C3GTools.id.convert(input);
C3GTools.id.convertBulk(text);
C3GTools.dates.explain(input, { operator, referenceDate, timeZone, weekStart, fiscalStartMonth, field, fieldType });
C3GTools.cron.parse(expr);
C3GTools.cron.validate(expr);
C3GTools.cron.describe(expr, { hour12 });
C3GTools.cron.nextRuns(expr, { count, from, timeZone });
C3GTools.cron.toApex(expr, jobName, className);
```

### URL State
- `cron`: `cron.expr`, `cron.tz`
- `dates`: `dates.literal`, `dates.op`, `dates.ref`, `dates.tz`, `dates.week`, `dates.fiscal`, `dates.field`, `dates.type`
- `id`: None (privacy guarantee).
- Writes to `window.location.search` via `history.replaceState` by default so Carrd `#section` hashes remain untouched; reads from `location.search` first with `location.hash` parameter fallback.

---

## 3. Verified Platform Rules

### 3.1 Salesforce Cron (`System.schedule`)
- **Fields:** `Seconds (0–59) Minutes (0–59) Hours (0–23) Day_of_month (1–31) Month (1–12|JAN–DEC) Day_of_week (1–7|SUN–SAT, 1=SUN) [Optional_year (1970–2099)]`.
- **Seconds & Minutes:** Must be single integers `0–59` (`System.StringException: Seconds and minutes must be specified as integers`).
- **Day Exclusivity:** Exactly one of `Day_of_month` or `Day_of_week` must be `?`.
- **Special Tokens:** `,`, `-`, `*`, `/` across `Hours`, `Day_of_month`, `Month`, `Day_of_week`, `Year`; `L`, `W`, `LW` in `Day_of_month` (cannot combine with `,` or `-`); bare `L` (= `7`/`SAT`, every Saturday), `1L`–`7L` (last weekday `k` of month), and `1#1`–`7#5` / `SUN#1`–`SAT#5` (nth weekday of month; cannot combine multiple `#` with `,`) in `Day_of_week`.
- **Governor Limits:** User timezone basis (`TimeZoneSidKey`), max 100 concurrent scheduled Apex jobs, max 1 run/hour per cron job (use staggered jobs for sub-hourly schedules), 250,000 or `200 × user licenses` rolling 24-hour async Apex limit, not copied on sandbox refresh.

### 3.2 Salesforce Record IDs (`15 ↔ 18`)
- Three 5-character groups mapped to reversed 5-bit weights (`1, 2, 4, 8, 16` where uppercase `A–Z` = `1`) into `ABCDEFGHIJKLMNOPQRSTUVWXYZ012345`.
- 18 → 15 validates base-32 characters and digit/bit consistency, restoring mismatched letter casing per `Id.valueOf(str, true)`.

### 3.3 SOQL Date Literals
- All **44 documented relative date literals** (`YESTERDAY`, `TODAY`, `TOMORROW`, `LAST_WEEK`, `THIS_WEEK`, `NEXT_WEEK`, `LAST_MONTH`, `THIS_MONTH`, `NEXT_MONTH`, `LAST_90_DAYS`, `NEXT_90_DAYS`, `LAST_N_DAYS:n`, `NEXT_N_DAYS:n`, `N_DAYS_AGO:n`, `LAST_N_WEEKS:n`, `NEXT_N_WEEKS:n`, `N_WEEKS_AGO:n`, `LAST_N_MONTHS:n`, `NEXT_N_MONTHS:n`, `N_MONTHS_AGO:n`, `LAST_QUARTER`, `THIS_QUARTER`, `NEXT_QUARTER`, `LAST_N_QUARTERS:n`, `NEXT_N_QUARTERS:n`, `N_QUARTERS_AGO:n`, `LAST_YEAR`, `THIS_YEAR`, `NEXT_YEAR`, `LAST_N_YEARS:n`, `NEXT_N_YEARS:n`, `N_YEARS_AGO:n`, `LAST_FISCAL_QUARTER`, `THIS_FISCAL_QUARTER`, `NEXT_FISCAL_QUARTER`, `LAST_N_FISCAL_QUARTERS:n`, `NEXT_N_FISCAL_QUARTERS:n`, `N_FISCAL_QUARTERS_AGO:n`, `LAST_FISCAL_YEAR`, `THIS_FISCAL_YEAR`, `NEXT_FISCAL_YEAR`, `LAST_N_FISCAL_YEARS:n`, `NEXT_N_FISCAL_YEARS:n`, `N_FISCAL_YEARS_AGO:n`).
- Supports all **7 SOQL comparison operators** (`=`, `!=`, `<>`, `<`, `<=`, `>`, `>=`), `:0` runtime semantics, user timezone midnight boundaries, locale week starts, and standard fiscal year start months within Salesforce's `1700-01-01T00:00:00Z` to `4000-12-31T00:00:00Z` limits (`1970-01-01T00:00:00Z` for system audit fields).
