# App Marketplace — Progress

## Phase 0 — Plugin Architecture + Basic UI (PR #1898)

| Date | Step | Status | Notes |
|------|------|--------|-------|
| 2026-12-03 | PRD | Done | `Tasks/app-marketplace/task.md` written |
| 2026-12-03 | A1 — Schema types + manifest | Done | SCHEMA_TYPE.PLUGINS/PLUGIN_REGISTRY, schema fields, createSchema indexes, mongoQueries wiring |
| 2026-12-03 | A2 — Lifecycle manager | Done | install/activate/deactivate/uninstall/config in `Modules/Plugins/helpers/lifecycle.js` |
| 2026-12-03 | A3 — Plugin API (sandbox) | Done | `Modules/Plugins/helpers/pluginApi.js` with permission checks |
| 2026-12-03 | A4 — Backend routes | Done | `Modules/Plugins/routes.js` + `controller/index.js` + `controller/registry.js` + `controller/projectToggle.js` |
| 2026-12-03 | B1 — Registry seed data | Done | `registry/seed.js` + `registry/pluginCatalog.js` with PDF Tools |
| 2026-12-03 | B2 — Marketplace UI | Done | `MarketplacePage.vue`, `PluginDetail.vue`, `PluginPage.vue`, `ProjectPluginToggle.vue`, router, navItems, i18n (31 keys, all locales backfilled) |
| 2026-12-03 | B3 — PDF Tools plugin | Done | 16 browser-side tools, 6 MCP tools, sidebar pin/unpin, `PluginIcon.vue` |
| 2026-12-03 | Checks | Done | `i18n:backfill` ✓, `i18n:check` ✓, `style:check` ✓ |
| 2026-12-10 | Backend tests | Done | 6 suites, 76 tests: plugin-manifest (17), plugin-lifecycle (14), plugin-api (8), plugin-controller (13), plugin-project-toggle (6), plugin-registry (12) |
| 2026-12-14 | Merged to staging | Done | PR 1898 became build 15.1.0-beta.2; beta log and API docs in the docs follow-up PR |

## Phase 1 — Hardening & Polish (PR #1906)

| Date | Step | Status | Notes |
|------|------|--------|-------|
| 2026-12-16 | 1.1 Role-based UI gating | Done | `pluginAccess.js` mirrors requireCompanyAdmin; controls hidden, admin-only notice |
| 2026-12-16 | 1.2 Live updates | Done | `socket/controller/pluginSocket.js` relays `pluginsChanged`; `usePluginsSync` in App.vue; shared `usePluginActions` |
| 2026-12-16 | 1.3 Uninstall confirmation | Done | `UninstallConfirm.vue` on ConfirmDelete; detail response carries `projectSettings` |
| 2026-12-16 | 1.4 States | Done | CardSkeleton, EmptyState retry/empty, PluginPage error boundary, toasts on failed writes |
| 2026-12-16 | 1.5 Bundled seeding | Done | `bundled/alianhub-pdf-tools.json`; hardcoded rail entry removed; nav prefs accept `app-<pluginId>` |
| 2026-12-16 | 1.6 Registry in MongoDB | Done | `Modules/Plugins/registry/catalog.js` on `plugin_registry` (global DB); moved out of `registry/`, which the Docker image never copied |
| 2026-12-16 | 1.7 Install counts | Done | `adjustInstallCount` on install/uninstall; shown on cards and detail |
| 2026-12-16 | 1.8 E2E | Done | `e2e/specs/marketplace.spec.js` (6 tests); not run locally (no Docker/Mongo), left to PR CI |
| 2026-12-16 | Extra: i18n + style token fixes | Done | Status/category labels translated, 13 undefined colour tokens replaced |

## Phase 2 — Make Plugins Work End-to-End

| Date | Step | Status | Notes |
|------|------|--------|-------|
| 2026-12-16 | 2.1 App runtime bridge | Done | `pluginBridge.js` (alianhub:v1 envelopes, origin + source check, permission precheck, in-app navigate, capped resize); `POST /api/v2/plugins/:pluginId/bridge` reads through `Mcp/visibility` scope with named-field filters and safe fields; appUrl must be https (http on localhost); `e2e/specs/marketplace-bridge.spec.js` |
| 2026-12-16 | 2.2 Plugin update mechanism | Done | `GET /api/v2/plugins` marks each plugin with `update` (registry `latestVersion`, minAppVersion, added permissions, changelog entries since the installed version); `POST /api/v2/plugins/:pluginId/update` refuses (409 `permissions_changed`) until added permissions are named in `acceptedPermissions`; config merged with settings defaults; card badge, detail Update button + dialog, rail counter for admins; `e2e/specs/marketplace-update.spec.js` |
| 2026-12-16 | 2.3 Typed settings form | Done | `PluginSettingsForm.vue` renders text/number/boolean/select/multiselect/color with inline errors; rules shared with the server via `@pluginSettings` (`helpers/settingsFields.js`); manifests' `settingsPanel.fields` validated on publish; `PUT …/config` refuses values that break a field (400 `invalid_config`, patterns form-only); PDF Tools 1.1.0 adds `MCP_TOOLS_PDF`, which now gates its agent tools per workspace; `e2e/specs/marketplace-settings.spec.js` |

## Phase 3 — Ecosystem & Marketplace Polish

| Date | Step | Status | Notes |
|------|------|--------|-------|
| 2026-12-16 | 3.1 Webhook delivery | Done | `helpers/pluginHooks.js` delivers domain events to `hooks.webhookUrl`, HMAC-signed with a per-installation secret sealed by `utils/secretField`; retries after 1s/5s/30s on 5xx, 429 and network errors; read scope required per event family; personal lists and conversations never sent; 100/min per plugin; `plugin_hook_logs` (30-day TTL); history, test and secret routes (admin); Webhooks tab on the plugin page; `e2e/specs/marketplace-webhooks.spec.js` |
| 2026-12-16 | 3.2 Dashboard widgets | Done | `helpers/widgets.js` validates `iframe`/`counter`/`chart` widgets and fetches signed, shape-checked data from `dataUrl` (60s cache); `GET …/widgets/:key/data`; "From your plugins" group in the Add card picker; `PluginWidgetCard.vue` (counter, ApexCharts chart, sandboxed iframe with the app init + `widgetKey`); cards of inactive plugins hidden; `e2e/specs/marketplace-widgets.spec.js` |
| 2026-12-21 | 3.3 Time Tracking as bundled plugin | Dropped | Time Tracking is a core feature and stays always on; the bundled plugin built on 2026-12-16 was reverted |
| 2026-12-23 | 3.4 Marketplace UX polish | Done | Built on `feat/marketplace-tool-apps`. Shared `helpers/catalogQuery.js` (categories, ranking, sorts, New) used by the API and the screen; manifest `screenshots`, `releasedAt`, text `tags`; category rail with icons and counts, category pages, phone menu, sort menu, Featured and New rows, search and sort in the address; card screenshots, app page slideshow, "What's New" and tag links; real screenshots of the five built-in apps; PDF Tools Merge, PDF to Images and viewer fixed for pdf.js 6 |
| 2026-12-23 | 3.5 Plugin data storage | Done | Built on `feat/marketplace-tool-apps`. `helpers/pluginData.js`: a company area and a personal area per app, `data:read`/`data:write` permissions, keys of 1–200 safe characters, values stored as JSON text up to 1 MB, 1000 keys per area (both env-configurable); bridge methods and `GET/PUT/DELETE /api/v2/plugins/:id/data[/:key]`; data kept on deactivate, deleted on uninstall with a count in the dialog; company changes reach open app iframes as `alianhub:v1:data-changed` |
| 2026-12-23 | 3.6 Task detail panel extension | Done | Built on `feat/marketplace-tool-apps`. `entryPoints.taskPanel { label, url?, icon? }`; an app tab after the built-in task tabs, hidden in projects where the app is switched off; the sandboxed iframe gets `entryPoint: 'taskPanel'` and `taskId`, and `context-changed` when another task opens; first-party panels can register in `firstPartyApps.js`; `e2e/specs/marketplace-task-panel.spec.js` covers both 3.5 and 3.6 |

## Phase 4 — Developer Platform

4.1–4.5 are in `Tasks/app-marketplace/developer-platform/`: the store in `alianhub-cloud`, the rest here.

| Date | Step | Status | Notes |
|------|------|--------|-------|
| 2026-12-29 | 4.1 Developer portal | Done, in review | `account.alianhub.com/developer`: profile, apps, drafts, status tracker, keys |
| 2026-12-29 | 4.2 Review and approval workflow | Done, in review | Four automatic checks, staff queue with the difference from the live version, kill switch |
| 2026-12-29 | 4.3 Plugin SDK + CLI | Done, in review | `packages/plugin-sdk`, `packages/create-alianhub-plugin`, `docs-site/developer/apps/`; not on npm yet |
| 2026-12-29 | 4.4 Ratings and reviews | Done, in review | Stars, text and developer reply, shared between servers without names |
| 2026-12-29 | 4.5 Plugin analytics | Done, in review | Daily counts and top errors from every server that takes part |
| — | 4.6 Paid plugins | Pending | Pricing, licensing, Chargebee integration |
