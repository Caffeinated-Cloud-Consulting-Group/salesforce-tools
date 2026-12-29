# Changelog

All notable changes to `@c3g/salesforce-tools` are documented in this file.
This library adheres to [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-29

### Core
- Scoped `.sfc-root` CSS design system (`--sfc-*` custom properties) with automatic light/dark Carrd background adaptation and Carrd CSS reset isolation.
- Accessible DOM, clipboard, polite live-region announcement, and error wiring helpers targeting WCAG 2.2 AA.
- Namespaced URL state manager (`?cron.*`, `?dates.*` with `#hash` fallback reader) preserving Carrd `#section` anchors and never storing record IDs.
- Pure-`Intl` timezone and calendar engine detecting DST spring-forward gaps and fall-back duplicate hours without external tzdata dependencies.
- Idempotent `window.C3GTools` mount registry with `mountAll()`, per-instance `destroy()`, version-mismatch warning, and configurable C3G attribution footer (`data-attribution="compact" | "cta" | "none"`).

### ID Converter (`dist/id.min.js`)
- 15-to-18 and 18-to-15 character record ID conversion with base-32 checksum validation and `Id.valueOf(str, true)` case restoration.
- Offline extraction from quoted strings, comma-separated SOQL lists, Lightning record/related URLs, Classic URLs, `?id=` parameters, and Setup `?address=` URLs.
- Single and Bulk (up to 1,000 nonblank lines) modes with tab-separated copy, format-specific copy, CSV export, and collapsible live 5-bit checksum inspector.

### Date Literals (`dist/dates.min.js`)
- Complete support for all 44 documented SOQL relative date literals across all 7 SOQL comparison operators (`=`, `!=`, `<>`, `<`, `<=`, `>`, `>=`), including inline expression parsing and `:0` semantics.
- DST-aware local and UTC (`Z`) boundaries, configurable locale week start (`Sun`–`Sat`), standard fiscal year start month (`Jan`–`Dec`), and Salesforce `1700`–`4000` (plus `1970` system audit field) date bounds checks.
- Visual range inclusion timeline (`TODAY` marker), literal and fixed-range `WHERE` clause generators (`DateTime` and `Date`), and SOQL Date Formats & `convertTimezone()` Date Functions quick reference.

### Cron (`dist/cron.min.js`)
- Full Salesforce `System.schedule` 6/7-field tokenizer, parser, and validator matching Apex `System.StringException` rules, compound comma lists/ranges/steps, `L`, `LW`, `nW`, bare `L` vs `kL`, and `k#n` / `DAY#n`.
- Smart 5-field Unix crontab auto-detection and 1-click conversionchips for common errors.
- Natural-language schedule describer (`12h` / `24h`), DST-aware next-run calculator (`5`, `10`, `20` runs), bidirectional 7-field visual builder, presets, and tabbed Apex snippets (`System.schedule`, Safe Reschedule, Sub-Hourly Multi-Job, `CronTrigger` SOQL).
