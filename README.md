# C3G Salesforce Tools Library

Zero-dependency, 100% client-side Salesforce engineering tools built by **[Caffeinated Cloud Consulting Group (C3G)](https://caffeinatedcloudconsultinggroup.com)**. Use them directly on **[tools.caffeinatedcloudconsultinggroup.com](https://tools.caffeinatedcloudconsultinggroup.com/)**, or embed each self-contained IIFE bundle into a **Carrd Pro Plus Embed** (or any webpage) via jsDelivr — with zero network calls, zero cookies, zero storage, and WCAG 2.2 AA accessibility.

| Tool | Hosted URL | Mount Key | Bundle | Size Budget (Min / Gzip) | What It Does |
|---|---|---|---|---|---|
| **Salesforce Cron Expression Builder** | [`/salesforce-cron-expression/`](https://tools.caffeinatedcloudconsultinggroup.com/salesforce-cron-expression/) | `cron` | `dist/cron.min.js` | ≤ 45 KB / 18 KB | Build, validate, explain in plain English, preview DST-aware next runs, and generate `System.schedule` / Safe Reschedule / Sub-Hourly / `CronTrigger` snippets. |
| **Salesforce ID Converter (15 ↔ 18)** | [`/salesforce-id-converter/`](https://tools.caffeinatedcloudconsultinggroup.com/salesforce-id-converter/) | `id` | `dist/id.min.js` | ≤ 28 KB / 11 KB | Convert single or bulk (up to 1,000 lines) record IDs and Salesforce URLs with `Id.valueOf(str, true)` case restoration, CSV export, and a live 5-bit checksum inspector. |
| **SOQL Date Literal Explainer** | [`/soql-date-literals/`](https://tools.caffeinatedcloudconsultinggroup.com/soql-date-literals/) | `dates` | `dist/dates.min.js` | ≤ 34 KB / 13.5 KB | Calculate exact local and UTC (`Z`) boundaries and `WHERE` clauses for all **44 official SOQL date literals** across all **7 comparison operators** (`=`, `!=`, `<>`, `<`, `<=`, `>`, `>=`). |
| **Combined Bundle** *(optional)* | — | `all` | `dist/all.min.js` | ≤ 76 KB / 29 KB | All three tools sharing one copy of core for single-script hosts. |

---

## Quick Embed (Carrd or Any HTML Page)

Paste any tool snippet into a Carrd **Embed** element (`Type: Code`, `Style: Inline`). Pin an exact release tag (`@v1.0.0`) on jsDelivr.

```html
<div id="sf-cron" data-sfc-tool="cron"
     style="--sfc-accent:#3B5BDB;--sfc-accent-contrast:#FFFFFF;">
  <noscript>
    <p><strong>Salesforce cron format:</strong>
    <code>Seconds Minutes Hours Day_of_month Month Day_of_week [Year]</code>.
    Seconds and minutes take a single integer (0–59). Put <code>?</code> in either
    Day_of_month or Day_of_week. Day of week runs 1 = Sunday to 7 = Saturday.
    Example: <code>0 0 8 ? * MON-FRI</code> runs at 8:00 AM Monday through Friday.
    Enable JavaScript to use the interactive builder.</p>
  </noscript>
</div>
<script src="https://cdn.jsdelivr.net/gh/Caffeinated-Cloud-Consulting-Group/salesforce-tools@v1.0.0/dist/cron.min.js" defer></script>
```

For the **ID Converter** or **SOQL Date Literal Explainer**, swap `data-sfc-tool="id"` (`dist/id.min.js`) or `data-sfc-tool="dates"` (`dist/dates.min.js`).

---

## JavaScript Mount & Calculation API

Every bundle auto-mounts `[data-sfc-tool="<key>"]` elements on `DOMContentLoaded` and registers its programmatic API on `window.C3GTools`:

```js
// Manual mounting
const cron = C3GTools.cron.mount('#cron', {
  nextRuns: 5,
  timeZone: 'America/Chicago',
  showBuilder: true,
  showPresets: true,
  hour12: true,
  attribution: 'compact', // 'compact' | 'cta' | 'none'
});
cron.setExpression('0 0 8 ? * MON-FRI');
cron.getExpression();
cron.destroy();

const ids = C3GTools.id.mount('#ids', { mode: 'single' }); // 'single' | 'bulk'
const dates = C3GTools.dates.mount('#dates', {
  defaultLiteral: 'LAST_N_DAYS:30',
  operator: '=',
  weekStart: 0,        // 0 = Sunday .. 6 = Saturday
  fiscalStartMonth: 1, // 1 = January .. 12 = December
});

// Mount dynamically added DOM nodes
C3GTools.mountAll();

// Pure headless calculation APIs
C3GTools.id.convert('001Ab00000XyZ12');
C3GTools.id.convertBulk('001Ab00000XyZ12\n00300000003T2PG');

C3GTools.dates.explain('LAST_N_DAYS:30', {
  operator: '=',
  referenceDate: '2026-12-28',
  timeZone: 'America/Chicago',
  weekStart: 0,
  fiscalStartMonth: 2,
});

C3GTools.cron.parse('0 0 8 ? * MON-FRI');
C3GTools.cron.describe('0 0 8 ? * MON-FRI');
C3GTools.cron.nextRuns('0 0 8 ? * MON-FRI', { count: 5, timeZone: 'America/Chicago' });
C3GTools.cron.toApex('0 0 8 ? * MON-FRI', 'Weekday Sync', 'AccountSyncJob');
```

All mount options can also be passed via `data-*` attributes on the host element (`data-time-zone="America/Chicago"`, `data-mode="bulk"`, `data-default-literal="THIS_FISCAL_YEAR"`, `data-attribution="none"`).

---

## Theming with CSS Custom Properties

All styles are scoped strictly under `.sfc-root` with `sfc-` prefixed classes and adapt automatically to both light and dark Carrd backgrounds. Override any variable on the host element or a parent container:

| Variable | Purpose | Default |
|---|---|---|
| `--sfc-font` | UI font family | `inherit` |
| `--sfc-mono` | Code & ID monospace font stack | `ui-monospace, SFMono-Regular, Menlo, ...` |
| `--sfc-bg` | Widget outer background | `transparent` |
| `--sfc-surface` / `--sfc-surface-alt` | Card & input surfaces | `rgba(127,127,127,.06)` / `rgba(127,127,127,.11)` |
| `--sfc-text` / `--sfc-muted` | Primary & muted text | `inherit` / `76% currentColor` |
| `--sfc-accent` / `--sfc-accent-contrast` | Primary buttons, active pills, focus rings | `#3b5bdb` / `#ffffff` |
| `--sfc-border` | Hairline borders & dividers | `rgba(127,127,127,.28)` |
| `--sfc-error` / `--sfc-warn` / `--sfc-ok` | Semantic status hues | `#dc2626` / `#d97706` / `#16a34a` |
| `--sfc-radius` / `--sfc-gap` | Corner radius & base spacing unit | `12px` / `12px` |

---

## Tool Reference

### 1. Salesforce Cron Expression Builder (`cron`)
- **Syntax:** `Seconds Minutes Hours Day_of_month Month Day_of_week [Optional_year]` (6 or 7 fields).
- **Differences from Unix Crontab & Generic Quartz:**
  - Leading `Seconds` (`0–59`) and `Minutes` (`0–59`) accept **single integers only** (no `*`, `,`, `-`, or `/`). Pasting a 5-field Unix crontab offers a 1-click conversion to Salesforce syntax.
  - **The `?` Rule:** Exactly one of `Day_of_month` or `Day_of_week` must be `?`.
  - **Weekday Numbering:** `1 = SUN` through `7 = SAT` (unlike Unix `0 = Sun`, `1 = Mon`).
  - **Special Tokens:** `L`, `W`, `LW` in `Day_of_month`; bare `L` (every Saturday), `1L`–`7L` (last weekday `k` of month), and `1#1`–`7#5` / `SUN#1`–`SAT#5` (nth weekday of month) in `Day_of_week`.
- **Platform Limits:** Schedules run in the scheduling user's `TimeZoneSidKey`; max 100 scheduled Apex jobs per org; max 1 run/hour per cron expression (use the **Sub-Hourly** tab to generate staggered `:00/:15/:30/:45` jobs).

### 2. Salesforce ID Converter (`id`)
- **15 vs. 18 Characters:** 15-character IDs (reports, Classic URLs) are case-sensitive; 18-character IDs (`CASESAFEID`, APIs, Lightning) append 3 base-32 (`A–Z, 0–5`) characters encoding uppercase positions across three 5-character chunks.
- **Case Restoration:** If an 18-character ID was lowercased or uppercased by a spreadsheet tool, the converter restores canonical casing from the suffix (`Id.valueOf(str, true)`) and displays a warning.
- **Privacy:** Record IDs never enter URL parameters or leave the browser.

### 3. SOQL Date Literal Explainer (`dates`)
- Supports all **44 official SOQL relative date literals** and all **7 comparison operators** (`=`, `!=`, `<>`, `<`, `<=`, `>`, `>=`), including pasted conditions such as `WHERE CreatedDate >= LAST_N_MONTHS:3`.
- Displays a visual inclusion bar showing whether the reference day ("today") or current period is included (`LAST_N_DAYS:n` includes today; `NEXT_N_DAYS:n` and `LAST_N_WEEKS/MONTHS/QUARTERS/YEARS:n` exclude the current period).
- Outputs both user-timezone wall times and exact GMT/UTC (`Z`) instants for `DateTime` and `Date` fields.

---

## Adding a New Tool

1. Create `src/tools/<key>/` with pure calculation modules, `styles.css`, `ui.ts`, and `index.ts` calling `registerTool('<key>', toolApi)`. Tools may import from `src/core/`, never from sibling tools.
2. Export the new tool in `src/all.ts`, add its entry to `scripts/build.mjs`, and add its size budget to `scripts/check-size.mjs`.
3. Add a manifest entry in `site/pages.mjs` and its static HTML fragment in `site/pages/<key>.html` (`data-attribution="none"`), so `scripts/build-site.mjs` generates the hosted page, navigation, cards, JSON-LD, and `sitemap.xml` entry.
4. Add unit, DOM, and Playwright/axe tests under `test/`, and document the addition in `CHANGELOG.md` and `README.md`.

---

## Development & Release Workflow

```bash
npm install
npm run lint        # ESLint across src, test, scripts, and site
npm run typecheck   # TypeScript strict check
npm test            # Vitest unit, property, DOM, coexistence, and hygiene tests
npm run build       # Build dist/*.min.js, sourcemaps, and dist/*.css
npm run size        # Verify minified and gzipped byte budgets
npm run build:site  # Generate _site/ for tools.caffeinatedcloudconsultinggroup.com
npm run serve:site  # Serve _site/ locally at http://localhost:4174/
npm run test:e2e    # Playwright 1280px/375px/320px, keyboard, zero-network, and axe WCAG 2.2 AA scan
```

### Hosted Tools Site (`tools.caffeinatedcloudconsultinggroup.com`)
- Built into `_site/` via `npm run build:site` (`scripts/build-site.mjs`) and deployed to GitHub Pages on pushes to `main` via `.github/workflows/pages.yml`.
- Hosted pages load their own content-hashed bundle (`/assets/js/<tool>.<hash>.min.js`) from the same deployment with self-hosted WOFF2 fonts and zero third-party network requests.
- Repository **Settings → Pages → Source** uses **GitHub Actions** (restricted to `main`), with custom domain `tools.caffeinatedcloudconsultinggroup.com` managed by Caffeinated Cloud Consulting Group.

### Versioning & jsDelivr Pinning
- All tools share a single SemVer Git tag (`v1.0.0`, `v1.0.1`).
- **Exact tags are immutable on jsDelivr** (cached permanently). Always build and commit `dist/` **before** tagging (`npm run check` && `git diff --exit-code dist/`), and never move or reuse an existing Git tag. To ship a fix, publish a new patch tag and update the pinned `@vX.Y.Z` tag in Carrd embeds.

---

## License

[MIT](./LICENSE) &copy; [Caffeinated Cloud Consulting Group](https://caffeinatedcloudconsultinggroup.com)
