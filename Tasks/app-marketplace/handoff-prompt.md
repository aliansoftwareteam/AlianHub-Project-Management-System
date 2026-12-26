# App Marketplace — Phase 2 Handoff Prompt

Copy everything below the line into a new Claude Code session on the other machine.
Prerequisite: PR #1906 (Phase 1) must be merged into staging first. Then create branch
`feat/app-marketplace-phase-2` from staging.

---

You are building **Phase 2 of the AlianHub App Marketplace** — making plugins work end-to-end.
The branch is `feat/app-marketplace-phase-2`, forked from `staging` after PR #1906 merged.
Phase 0 (architecture + PDF Tools) and Phase 1 (hardening) are complete.

Read `Tasks/app-marketplace/task.md` for the full PRD (Phases 0–4) and
`Tasks/app-marketplace/progress.md` for what's done. Read `CLAUDE.md` for project rules
(i18n, style tokens, comments, conventional commits). Below is the full context.

## What exists after Phase 0 + Phase 1

### Backend (`Modules/Plugins/`)
- **routes.js** — 13 endpoints under `/api/v2/plugins/` and `/api/v2/registry/`. All writes guarded by `requireCompanyAdmin()`.
- **controller/index.js** — list (auto-seeds bundled on first call), detail, install, activate, deactivate, uninstall, updateConfig.
- **controller/registry.js** — browse, detail, publish. Wraps `Modules/Plugins/registry/catalog.js`.
- **controller/projectToggle.js** — getProjectToggle, setProjectToggle per project.
- **helpers/lifecycle.js** — install/activate/deactivate/uninstall/updateConfig/seedBundled. 300s cache per company. Socket events on every mutation. Install count tracking (increment/decrement on `pluginRegistry`).
- **helpers/manifest.js** — Validates: id format, semver, permissions whitelist, categories, hooks, sidebar/settingsPanel/widgets shape. `isCompatible()` for version gating.
- **helpers/pluginApi.js** — Sandboxed read-only API (tasks, projects, users, comments, settings) with manifest permission checks.
- **helpers/pluginHooks.js** — Listens on `domainEventBus` for domain events. Currently only LOGS to `pluginSettings` — no actual webhook delivery.
- **helpers/pdfOperations.js** — Server-side PDF ops via pdf-lib.
- **helpers/version.js** — Reads app version from package.json.
- **registry/catalog.js** — MongoDB-backed catalog querying `pluginRegistry` collection. `searchPlugins()`, `getPluginById()`, `publishPlugin()`. Seeds from `registry/seed.js` on first browse.
- **bundled/alianhub-pdf-tools.json** — PDF Tools manifest for auto-seeding.

### Database (3 collections, all active)
- **plugins** (SCHEMA_TYPE.PLUGINS, company-scoped) — installed plugins with status, config, sidebar, settingsPanel, widgets, hooks, appUrl.
- **pluginSettings** (SCHEMA_TYPE.PLUGIN_SETTINGS, company-scoped) — per-project toggles + hook event logs.
- **pluginRegistry** (SCHEMA_TYPE.PLUGIN_REGISTRY, instance-scoped) — catalog with installCount, latestVersion, featured flag. Seeded from `registry/seed.js`.

### Frontend
- **views/Marketplace/MarketplacePage.vue** — Browse page with card grid, search, category filter, loading skeletons, empty state. Install/uninstall buttons hidden for non-admins.
- **views/Marketplace/PluginDetail.vue** — Detail page with admin-only actions, uninstall confirmation dialog, error states.
- **views/Marketplace/PluginPage.vue** — Installed plugin page: 3 tabs (App/About/Settings). iframe sandbox for external plugins, first-party renderer for PDF Tools. Pin/unpin. Crash fallback with "Deactivate" option. **The App tab currently shows "This app is not yet available" for plugins with an appUrl — this is what 2.1 fixes.**
- **views/Marketplace/ProjectPluginToggle.vue** — Per-project enable/disable with loading states.
- **views/Marketplace/PdfTools/** — 16 tool components.
- **store/Plugins/index.js** — Vuex module with socket wiring (`pluginsChanged` event auto-dispatches `handlePluginEvent`). Getters: allPlugins, activePlugins, pluginById, featurePlugins, appPlugins, sidebarItems, widgetPlugins, settingsPlugins.
- **components/organisms/Shell/shellState.js** — Plugin pin state in localStorage.
- **components/organisms/Shell/navItems.js** — Dynamic plugin sidebar entries from installed apps (no hardcoded entries). `marketplace` entry in "Work" group.
- **router/marketplace/index.js** — Routes for Marketplace, PluginDetail, PluginPage, ProjectPlugins.

### MCP/Agent integration
- 6 MCP tools (pdf.*) under `MCP_TOOLS_PDF` feature flag.
- Agent registry entries, all LOW risk, docs:read scope.

### Tests
- 6 backend unit test suites (76+ tests), convention tests all passing.
- `e2e/specs/marketplace.spec.js` — Playwright lifecycle tests.

---

## Phase 2 — What to build (3 tasks)

### 2.1 App runtime bridge (postMessage SDK)

**Problem**: The iframe on PluginPage.vue shows "This app is not yet available" for any plugin with an `appUrl`. Plugins can't communicate with AlianHub.

**Build a bidirectional postMessage protocol** with versioned envelopes: `{ type: 'alianhub:v1:<action>', payload }`.

**Host → iframe**:
- `alianhub:v1:init` — on iframe load: `{ companyId, projectId, userId, locale, theme, pluginId, permissions[], appVersion }`.
- `alianhub:v1:context-changed` — when user navigates to a different project or theme changes.

**Iframe → host**:
- `alianhub:v1:api` — Plugin API call: `{ requestId, method, args }`. Host forwards to `pluginApi.*`, scoped to manifest permissions. Response: `alianhub:v1:api-response` with `{ requestId, result?, error? }`.
- `alianhub:v1:navigate` — Ask host to navigate to an AlianHub route. Host validates the route.
- `alianhub:v1:resize` — Request iframe height change (capped at a configurable max).

**Security**:
- `event.origin` must match the plugin's declared `appUrl` origin. Reject mismatches.
- Keep existing `sandbox="allow-scripts allow-forms allow-same-origin"`. Do NOT add `allow-top-navigation`.
- API calls go through the same `pluginApi` with manifest permission checks.

**Files to create/edit**:
- `frontend/src/views/Marketplace/pluginBridge.js` (new) — host-side message handler: validate origin, dispatch API calls, send responses.
- `frontend/src/views/Marketplace/PluginPage.vue` — replace "not available" with the postMessage host, add `window.addEventListener('message', handler)`.
- `Modules/Plugins/helpers/pluginApi.js` — may need a thin HTTP proxy endpoint if the iframe calls the server directly (alternative: all API calls go through the host bridge via postMessage).

**Tests**: Unit tests for `pluginBridge.js` (message validation, origin check, permission enforcement). Manual test: create a simple static HTML test plugin that sends `alianhub:v1:api` messages.

### 2.2 Plugin update mechanism

**Problem**: No "Update available" badge, no update action. Registry has `latestVersion` but nothing compares it.

**Version check**:
- On plugin list fetch, compare each installed plugin's `version` against registry `latestVersion` using semver.
- If `latestVersion > installed version` AND `minAppVersion` is satisfied → `updateAvailable: true`.

**Update flow** (admin only):
1. Admin clicks "Update" on plugin detail or marketplace card.
2. Fetch new manifest from registry.
3. **Permission diff**: if new version requests more scopes, show dialog: "This update requests additional permissions: [new scopes]. Continue?"
4. Re-validate manifest via `helpers/manifest.js`.
5. Check `minAppVersion` against running app version.
6. Update plugin document: merge new manifest fields, preserve existing config (new keys get defaults), update version.
7. Emit socket event.
8. Show changelog for the new version if available.

**UI**:
- "Update available" badge (dot) on plugin cards in MarketplacePage.
- "Update" button on PluginDetail (replaces "Installed" indicator when update exists).
- Global indicator on Marketplace nav item when any plugin has an update.
- After update: "Updated to vX.Y.Z" toast with changelog link.

**Files to create/edit**:
- `Modules/Plugins/helpers/lifecycle.js` — add `updatePlugin(companyId, pluginId)`.
- `Modules/Plugins/controller/index.js` — add `update` handler.
- `Modules/Plugins/routes.js` — add `POST /api/v2/plugins/:pluginId/update`.
- `frontend/src/store/Plugins/index.js` — `updateAvailable` computed, `updatePlugin` action.
- `frontend/src/views/Marketplace/PluginDetail.vue` — update button, permission diff dialog.
- `frontend/src/views/Marketplace/MarketplacePage.vue` — update badge on cards.

**Tests**: Unit tests for version comparison, permission diff, config merge. E2e: bump seed registry `latestVersion`, verify badge and update flow.

### 2.3 Typed settings form

**Problem**: Plugin settings tab shows raw config keys. Manifest supports `settingsPanel.fields` but nothing renders a form.

**Form renderer**:
- Read `settingsPanel.fields` from installed plugin document.
- Each field: `key`, `type`, `label`, `default`, `help`, `required`, `options` (select/multiselect), `min`, `max`, `pattern`.
- Supported types: `text`, `number`, `boolean` (toggle), `select`, `multiselect`, `color`.
- Render using AlianHub's existing form components (find them in `frontend/src/components/`).
- On save: PUT to `/api/v2/plugins/:pluginId/config`.
- Validation: required, min/max for numbers, pattern for text. Inline errors.
- Fallback: plugins without `settingsPanel.fields` keep the raw key-value editor.

**Files to create/edit**:
- `frontend/src/views/Marketplace/PluginSettingsForm.vue` (new) — generic form renderer.
- `frontend/src/views/Marketplace/PluginPage.vue` — use `PluginSettingsForm` when `settingsPanel.fields` exists.
- Update PDF Tools seed manifest to include a `settingsPanel.fields` entry for `MCP_TOOLS_PDF` toggle.

**Tests**: Unit test for each field type. E2e: open PDF Tools settings, toggle field, save, reload, verify persistence.

---

## Project rules
1. **i18n**: Every user-visible string uses `$t('Marketplace.key')`. After adding keys to `frontend/src/locales/en.js`, run `npm run i18n:backfill`.
2. **Style tokens**: No hardcoded colors — use `var(--surface)`, `var(--ink)`, `var(--brand)`, etc.
3. **Comments**: Minimal or none. Only when the WHY is non-obvious.
4. **Commits**: Conventional Commits. `feat(plugins):` prefix for new features.
5. **companyId**: Always scope DB queries to companyId (except pluginRegistry which is instance-scoped).
6. **Socket events**: Emit after mutations.
7. **Cache**: Call `removeCache()` after mutations.

## Commands
```bash
npm run nodemon              # Dev server
npm test                     # Backend tests
npm run i18n:check           # Verify i18n coverage
npm run i18n:backfill        # Fill missing locale keys
npm run style:check          # Verify style tokens
npm run style:baseline       # Update style baselines
cd frontend && npm run build # Frontend build (for e2e)
npm run e2e                  # Run e2e tests
```

Start with 2.1 (app runtime bridge) — it's the foundation the other two build on.
Each task should be a separate commit. When done, push and open a PR targeting staging.
