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
| 2026-12-16 | 1.1 Role-based UI gating | Done | `pluginAccess.js` mirrors requireCompanyAdmin; controls hidden, admin-only notice |
| 2026-12-16 | 1.2 Live updates | Done | `socket/controller/pluginSocket.js` relays `pluginsChanged`; `usePluginsSync` in App.vue; shared `usePluginActions` |
| 2026-12-16 | 1.3 Uninstall confirmation | Done | `UninstallConfirm.vue` on ConfirmDelete; detail response carries `projectSettings` |
| 2026-12-16 | 1.4 States | Done | CardSkeleton, EmptyState retry/empty, PluginPage error boundary, toasts on failed writes |
| 2026-12-16 | 1.5 Bundled seeding | Done | `bundled/alianhub-pdf-tools.json`; hardcoded rail entry removed; nav prefs accept `app-<pluginId>` |
| 2026-12-16 | 1.6 Registry in MongoDB | Done | `Modules/Plugins/registry/catalog.js` on `plugin_registry` (global DB); moved out of `registry/`, which the Docker image never copied |
| 2026-12-16 | 1.7 Install counts | Done | `adjustInstallCount` on install/uninstall; shown on cards and detail |
| 2026-12-16 | 1.8 E2E | Done | `e2e/specs/marketplace.spec.js` (6 tests); not run locally (no Docker/Mongo), left to PR CI |
