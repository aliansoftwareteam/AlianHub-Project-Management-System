# App Marketplace — Progress

| Date | Step | Status | Notes |
|------|------|--------|-------|
| 2026-12-03 | PRD | Done | `Tasks/app-marketplace/task.md` written |
| 2026-12-03 | A1 — Schema types + manifest | Done | SCHEMA_TYPE.PLUGINS/PLUGIN_REGISTRY, schema fields, createSchema indexes, mongoQueries wiring |
| 2026-12-03 | A2 — Lifecycle manager | Done | install/activate/deactivate/uninstall/config in `Modules/Plugins/helpers/lifecycle.js` |
| 2026-12-03 | A3 — Plugin API (sandbox) | Done | `Modules/Plugins/helpers/pluginApi.js` with permission checks |
| 2026-12-03 | A4 — Backend routes | Done | `Modules/Plugins/routes.js` + `controller/index.js` + `controller/registry.js` |
| 2026-12-03 | B1 — Registry seed data | Done | `registry/seed.js` + `registry/index.js` with 6 plugins |
| 2026-12-03 | B2 — Marketplace UI | Done | `MarketplacePage.vue`, `PluginDetail.vue`, router, navItems, i18n (31 keys, all locales backfilled) |
| 2026-12-03 | B3 — Time Tracking PoC plugin | Done | Bundled manifest `Modules/Plugins/bundled/time-tracking.json`, auto-seed on first list |
| 2026-12-03 | Checks | Done | `i18n:backfill` ✓, `i18n:check` 14432/14432 ✓, `style:check` 0 findings on new files ✓ |
| 2026-12-10 | Backend tests | Done | 6 suites, 76 tests: plugin-manifest (17), plugin-lifecycle (14), plugin-api (8), plugin-controller (13), plugin-project-toggle (6), plugin-registry (12) |
| 2026-12-14 | Merged to staging | Done | PR 1898 became build 15.1.0-beta.2; beta log and API docs in the docs follow-up PR |
