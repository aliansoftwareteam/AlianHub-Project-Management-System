# App Marketplace — Full PRD

## Goal

Build a production-grade plugin marketplace for AlianHub where admins can discover,
install, configure, and manage first-party and (eventually) third-party plugins — and
where project owners can enable or disable them per project. The marketplace is a core
platform capability, not a side feature: it is how AlianHub ships optional functionality
without bloating the core product.

---

## Current state (Phase 0 — done, PR #1898)

What already exists on branch `fix/app-marketplace-hardening`:

| Area | What's built |
|------|-------------|
| **Plugin manifest** | JSON validation: id format, semver, permissions whitelist, categories, hooks, sidebar/settingsPanel/widgets shape. `minAppVersion` compatibility check. |
| **Lifecycle engine** | install → activate → deactivate → uninstall, with soft-delete for bundled plugins, cache invalidation, socket event emission. |
| **Plugin API** | Sandboxed read-only helpers (tasks, projects, users, comments, settings) with manifest permission checks. |
| **Backend routes** | 13 endpoints under `/api/v2/plugins/` and `/api/v2/registry/` — CRUD, project toggle, catalog browse. Admin guard on all writes. |
| **Registry catalog** | In-memory catalog seeded from `registry/seed.js`. One plugin: PDF Tools. Search by name/description/tags/category/featured. |
| **Marketplace UI** | Browse page (card grid, search, category filter), plugin detail page, installed-plugin app page (with iframe sandbox and first-party renderer), per-project toggle page. |
| **PDF Tools plugin** | 16 browser-side PDF tools (merge, split, rotate, watermark, sign, etc.) using pdf-lib + pdfjs-dist. 6 MCP tools for AI agents. Full sidebar integration with pin/unpin. |
| **Frontend state** | Vuex `plugins` module with getters for active/feature/app/sidebar/widget plugins. |
| **Sidebar integration** | Hardcoded PDF Tools nav entry + dynamic plugin entries in "More" overflow. Pin/unpin via localStorage. |
| **Database** | 3 collections: `plugins` (company-scoped), `pluginSettings` (per-project toggles + hook logs), `pluginRegistry` (unused — catalog is in-memory). |
| **Tests** | 6 unit test suites, 76+ tests. No e2e. |
| **i18n** | 31 keys under `Marketplace.*`, backfilled to all locales. |

---

## Phase 1 — Hardening & polish (done, PR #1906)

| # | Deliverable | Acceptance |
|---|-------------|------------|
| 1.1 | Role-based UI gating | Members see no install, uninstall, activate, deactivate, settings or project-toggle controls, and are told to contact an admin. |
| 1.2 | Live updates | `plugins:update` reaches other open tabs as `pluginsChanged`; views read the store instead of refetching after each write. |
| 1.3 | Uninstall confirmation | Every Uninstall asks first and names the projects that keep their own setting. |
| 1.4 | Loading, error and empty states | Skeletons while loading, retry on a failed read, empty states for no match, a fallback when a plugin's own code fails. |
| 1.5 | Bundled seeding | PDF Tools ships in `Modules/Plugins/bundled/`; the rail shows active app plugins from the store, with no hardcoded entry. |
| 1.6 | Registry in MongoDB | The catalog reads and writes `plugin_registry` in the global database, seeded on first read. |
| 1.7 | Install counts | Install and uninstall move `installCount` (floor 0); cards and the detail page show it. |
| 1.8 | E2E coverage | `e2e/specs/marketplace.spec.js` covers browse, install, plugin page, deactivate, per-project toggle, uninstall and the member view. |

---

## Phase 2 — Make Plugins Work End-to-End

**Goal**: Close the three gaps that prevent plugins from actually functioning: app-type plugins
can't communicate with AlianHub (no runtime bridge), there's no way to update an installed
plugin, and the settings tab shows raw config keys instead of a proper form. After Phase 2,
a third-party app plugin can run in its iframe, receive workspace context, call the Plugin API,
get updated when a new version lands, and be configured through a generated form.

### 2.1 App runtime bridge (postMessage SDK)

The iframe on `PluginPage.vue` currently shows "This app is not yet available" for any
plugin with an `appUrl`. It needs a bidirectional postMessage protocol so the iframe gets
workspace context and can call the Plugin API with its manifest permissions enforced server-side.

**Protocol** — versioned envelope: `{ type: 'alianhub:v1:<action>', payload }`.

**Host → iframe (outbound)**:
- `alianhub:v1:init` — sent once on iframe load. Payload:
  `{ companyId, projectId (if in project context), userId, locale, theme, pluginId, permissions[], appVersion }`.
- `alianhub:v1:context-changed` — sent when the user navigates to a different project or the
  theme changes. Same shape as init minus one-time fields.

**Iframe → host (inbound)**:
- `alianhub:v1:api` — Plugin API call. Payload: `{ requestId, method, args }`.
  Host forwards to `pluginApi.*`, scoped to the calling plugin's manifest permissions.
  Response: `alianhub:v1:api-response` with `{ requestId, result?, error? }`.
- `alianhub:v1:navigate` — Ask the host to navigate to an AlianHub route (e.g., open a task).
  Host validates the route is within the app before navigating.
- `alianhub:v1:resize` — Request iframe height change (for plugins that want auto-height
  instead of scrolling). Host caps at a configurable max.

**Security**:
- Origin check: `event.origin` must match the plugin's declared `appUrl` origin.
  Reject any message from a different origin.
- Keep the existing `sandbox="allow-scripts allow-forms allow-same-origin"` on the iframe.
  Do NOT add `allow-top-navigation`. Full origin isolation (serving from a subdomain) is
  Phase 4 / developer platform scope.
- Server-side: the host relays each call to `POST /api/v2/plugins/:pluginId/bridge`, which runs it
  through `pluginApi` (manifest permissions) and `Modules/Mcp/visibility` (what the signed-in person
  can open), with named-field filters only (no operators), safe fields and a capped limit. Settings
  are not readable over the bridge.
- `appUrl` must be `https` (`http` only on localhost): a `javascript:` or `data:` URL in the iframe
  would run as AlianHub itself.

**Files**:
- `frontend/src/views/Marketplace/PluginPage.vue` — replace "not available" with the
  postMessage host, add `window.addEventListener('message', handler)`.
- `frontend/src/views/Marketplace/pluginBridge.js` (new) — host-side message handler:
  validate origin, dispatch API calls, send responses.
- `Modules/Plugins/helpers/pluginApi.js` — no changes needed if the bridge calls the
  existing helpers. May need a thin HTTP proxy endpoint if the iframe needs to call the
  server directly (alternative: all API calls go through the host bridge via postMessage).

**Tests**: Unit tests for `pluginBridge.js` (message validation, origin check, permission
enforcement). Manual test: load a simple test plugin (a static HTML page with a script that
sends `alianhub:v1:api` messages) and verify it receives init context and can call the API.

### 2.2 Plugin update mechanism

No "Update available" badge exists, and no update action. The registry schema has
`latestVersion` but nothing compares it against the installed version.

**Version check**:
- On plugin list fetch (or a periodic background check every 30 minutes), compare each
  installed plugin's `version` against the registry's `latestVersion` using semver.
- If `latestVersion > installed version` AND `minAppVersion` is satisfied, mark it
  as `updateAvailable: true` on the Vuex plugin object.

**As built**: the list endpoint adds `update: { latestVersion, minAppVersion, compatible,
addedPermissions, changelog }` (or `null`) to each installed plugin, read from the registry on
every list rather than on a timer. The update route takes `acceptedPermissions` and refuses with
409 `permissions_changed` unless every added scope is named there, so an update republished after
the dialog opened cannot widen access unseen. `changelog` is `[{ version, date, changes }]`; the
dialog shows the entries newer than the installed version. The installed row keeps
`previousVersion` and `updatedAt`.

**Update flow** (admin only):
1. Admin clicks "Update" on the plugin detail or marketplace card.
2. Frontend fetches the new manifest from the registry.
3. **Permission diff**: if the new version requests more scopes than the current version,
   show a dialog: "This update requests additional permissions: [new scopes]. Continue?"
4. Re-validate the manifest (`helpers/manifest.js`).
5. Check `minAppVersion` against the running app version (`helpers/version.js`).
6. Update the installed plugin document: merge new manifest fields, preserve existing
   `config` values (new config keys get their defaults), update `version`.
7. Emit socket event so other tabs see the update.
8. Show changelog for the new version if available.

**UI**:
- "Update available" badge (dot) on the plugin card in MarketplacePage.
- "Update" button on PluginDetail page (replaces "Installed" indicator when update exists).
- Global indicator on the Marketplace nav item when any plugin has an update.
- After update, show a brief "Updated to vX.Y.Z" toast with a link to the changelog.

**Files**:
- `Modules/Plugins/helpers/lifecycle.js` — add `updatePlugin(companyId, pluginId)` function.
- `Modules/Plugins/controller/index.js` — add `update` handler.
- `Modules/Plugins/routes.js` — add `POST /api/v2/plugins/:pluginId/update`.
- `frontend/src/store/Plugins/index.js` — add `updateAvailable` computed per plugin,
  add `updatePlugin` action.
- `frontend/src/views/Marketplace/PluginDetail.vue` — update button, permission diff dialog,
  changelog display after update.
- `frontend/src/views/Marketplace/MarketplacePage.vue` — update badge on cards.

**Tests**: Unit tests for version comparison logic, permission diff computation, config
merge (new keys get defaults, existing keys preserved). E2e: bump the seed registry entry's
`latestVersion`, verify badge appears and update flow completes.

### 2.3 Typed settings form

The plugin settings tab (`PluginPage.vue` Settings tab) currently lists raw config keys.
The manifest already supports `settingsPanel.fields` with typed field definitions, but
nothing renders a form from them.

**Form renderer**:
- Read `settingsPanel.fields` from the installed plugin document.
- Each field has: `key`, `type`, `label` (i18n key or plain text), `default`, `help`,
  `required`, `options` (for select/multiselect), `min`, `max`, `pattern`.
- Supported types: `text`, `number`, `boolean` (toggle), `select`, `multiselect`, `color`.
- Render a form using AlianHub's existing form components (find them in `frontend/src/components/`).
- On save, PUT to `/api/v2/plugins/:pluginId/config` with the form values.
- Validation: required fields, min/max for numbers, pattern for text. Show inline errors.

**As built**: the field rules live in `Modules/Plugins/helpers/settingsFields.js`, which has no
requires so the form imports it as `@pluginSettings` (like `@formLogic`). A manifest's fields are
validated on publish (key, type, label, options, min/max, pattern, a default that fits). The config
route refuses a value that breaks its field with 400 `invalid_config` and `data.errors` by key;
`pattern` is checked only in the form, because a publisher's regular expression must not run on
the server's shared thread. Keys the fields do not name are kept. PDF Tools ships 1.1.0 with an
`MCP_TOOLS_PDF` boolean (default on); its agent tools refuse in a workspace that turned it off or
deactivated the plugin, and existing workspaces get the field through the 2.2 update.

**Fallback**: If a plugin has no `settingsPanel.fields` but has `config` keys, show the
current raw key-value editor as a fallback (don't remove it).

**Files**:
- `frontend/src/views/Marketplace/PluginSettingsForm.vue` (new) — generic form renderer.
- `frontend/src/views/Marketplace/PluginPage.vue` — replace raw config display with
  `PluginSettingsForm` when `settingsPanel.fields` exists.
- Update PDF Tools seed manifest to include `settingsPanel.fields` for its `MCP_TOOLS_PDF`
  toggle (a simple boolean field as a proof of concept).

**Tests**: Unit test for form rendering with each field type. E2e: open PDF Tools settings,
toggle the boolean field, save, reload, verify it persisted.

### Acceptance criteria (Phase 2)
1. An app plugin with an `appUrl` loads in the iframe and receives `alianhub:v1:init` with
   workspace context (companyId, projectId, userId, locale, theme).
2. The iframe can call Plugin API methods via postMessage and receives responses, scoped
   to its manifest permissions. Messages from non-matching origins are rejected.
3. Outdated plugins show an "Update available" badge on marketplace cards and detail page.
4. Update flow validates `minAppVersion`, shows a permission diff for new scopes, preserves
   existing config, and emits a socket event.
5. Plugin settings render as a typed form from `settingsPanel.fields`, with validation.
6. Plugins without `settingsPanel.fields` still show the raw config editor.

---

## Phase 3 — Ecosystem & Marketplace Polish

**Goal**: Make plugins reactive (webhooks) and renderable (dashboard widgets), and polish the
marketplace UX (categories, screenshots, search).

### 3.1 Webhook delivery
- Complete `pluginHooks.js` to deliver signed webhooks, not just log events.
- Plugin manifest declares `hooks.events` (e.g., `task.created`, `task.statusChanged`,
  `comment.created`) and `hooks.webhookUrl`.
- On domain event match, POST a signed payload (HMAC-SHA256 with per-installation secret)
  to the webhook URL.
- Retry with exponential backoff (3 attempts, 1s/5s/30s).
- Hook delivery log viewable in plugin settings ("Webhook History" tab).
- Secret management: generate a webhook secret per plugin installation, stored encrypted.

**As built**: `Modules/Plugins/helpers/pluginHooks.js` listens on the domain event bus and posts to
`hooks.webhookUrl` (https, http only on localhost; a bare `hooks` list is still accepted and never
delivered). Each body is signed like company webhooks (`X-AlianHub-Signature: sha256=<HMAC of the
body>`) and carries `X-AlianHub-Delivery`, which stays the same across retries. Delivery goes
through `safeFetch` with the webhook private-host allowlist and no redirects. A 5xx, 429 or network
failure is retried after 1s, 5s and 30s (four attempts in all); other 4xx are not. A plugin receives
an event only when it holds the read scope for it (`tasks:read` for task events, `comments:read` for
comments, `projects:read` for projects and pages), and never for a task in a personal list or a
conversation. 100 deliveries a minute per plugin per workspace; the rest are dropped with one warning.
The secret is made on first use, sealed with `utils/secretField`, kept out of every plugin read, shown
to admins through `GET …/hooks/secret`, and cleared on uninstall. Attempts go to `plugin_hook_logs`
(30-day TTL, deleted on uninstall). The Webhooks tab on the plugin page shows the URL, events, secret,
a test button and the last 50 attempts.

### 3.2 Dashboard widgets
- Plugins with `widgets` manifest entries can render on the company dashboard.
- Widget types: `iframe` (URL), `counter` (number + label), `chart` (data + chart type).
- Dashboard "Add Widget" menu includes installed plugin widgets.
- Widgets receive the same `alianhub:v1:init` postMessage as app iframes (from 2.1).

**As built**: a manifest's `widgets` are `{ key, label, type, description?, size?: { w, h } }` plus
`url` for `iframe` or `dataUrl` (and an optional `chartType`) for `counter` and `chart`; both URLs
follow the appUrl rule, and the rules live in `Modules/Plugins/helpers/widgets.js` (at most 10,
keys unique, size on the 12-column grid). Counter and chart data come from
`GET /api/v2/plugins/:pluginId/widgets/:key/data`, open to any workspace member: the server POSTs a
body signed with the plugin's webhook secret to `dataUrl` (safeFetch, private-host allowlist, no
redirects, 5s, 64 KB), checks the answer (`{ value, label?, unit?, trend? }`, or `{ chartType?,
labels, series: [{ name, values }] }` with one number per label, at most 50 labels and 5 series) and
caches it for 60 seconds per workspace. The dashboard's Add card picker lists active plugins'
widgets under "From your plugins" as `plugin:<pluginId>:<key>` cards; `PluginWidgetCard.vue` draws
a counter, an ApexCharts chart in the theme's colours, or a sandboxed iframe that gets the app init
envelope with `widgetKey` added. A card whose plugin is deactivated or removed is hidden.

### 3.3 Time Tracking as bundled plugin — dropped
Time Tracking is a core feature, not a Marketplace app: it stays always on, with no catalog
entry and no way to turn it off. The bundled plugin built for this step was removed.

### 3.4 Marketplace UX polish
- **Categories**: `PLUGIN_CATEGORIES` constant with key, label (i18n), icon, description.
  Marketplace sidebar shows category list with counts. Category page route.
- **Screenshots**: `screenshots: [{ url, caption }]` on registry entries. Carousel on
  detail page, hero image on cards.
- **Search**: Full-text across name/description/tags/author. Sort by relevance/newest/
  most installed/alphabetical. "Featured" and "New" sections on marketplace home.
- **Changelogs**: "What's New" section on plugin detail from `changelog` array.

**Design** (2026-12-23):
- One shared module, `Modules/Plugins/helpers/catalogQuery.js`, used by the API and by the web
  app (through the `@pluginCatalog` alias), holds `PLUGIN_CATEGORIES` (key and icon; the name and
  description are `Marketplace.cat_<key>` and `Marketplace.cat_<key>_desc`), the sort keys and the
  search ranking, so the server and the screen never disagree about what matches or in which order.
- Search: every word must appear in the name, description, a tag or the author. "Recommended"
  ranks a name match above a tag, a tag above the author, the author above the description; with
  no search it keeps featured first, then A to Z. Other sorts: newest, most installed, A to Z.
  `GET /api/v2/registry/plugins` takes `sort` beside `search`, `category` and `featured`.
- New: an entry may carry `releasedAt` (YYYY-MM-DD); otherwise the date it entered the catalog.
  "New" means released in the last 60 days.
- Screenshots: `screenshots: [{ url, caption? }]`, at most 8; the URL is https (http only on
  localhost) or a path on this server. Images load lazily with no referrer.
- Marketplace home (no search, all categories): a "Featured" row, a "New" row (newest first),
  then every app with the sort menu. The rail lists the categories that have apps, each with its
  icon and count; a category opens `/:cid/marketplace/category/:category`, which shows its name,
  description and apps. On a phone the rail becomes a category menu. The search and sort stay in
  the address, so coming back from an app keeps them.
- Cards show the first screenshot above the name. The app page shows the screenshots as a
  slideshow (buttons, thumbnails, arrow keys), the tags, and a "What's New" list of every
  changelog entry, newest first (five, then "Show all").
- The bundled apps ship real screenshots under `frontend/public/marketplace/screenshots/`.

**As built** (2026-12-23): `Modules/Plugins/helpers/catalogQuery.js` holds the categories, sorts,
ranking (`matchScore`, `queryCatalog`), `isNew` and `categoryCounts`; `searchPlugins` reads the whole
catalogue and ranks it in memory, and `VALID_CATEGORIES` is `CATEGORY_KEYS`. The manifest check adds
`screenshots` (at most 8; https, http on localhost, or a `/path` on this server, never `//host`;
captions up to 200 characters), `releasedAt` and `tags` as text. Publishing stores the changelog
newest first. `MarketplaceCard.vue` shows the first screenshot zoomed to its top-left corner, the
badges on their own line and a "New" badge; `MarketplacePage.vue` adds the rail with icons and
counts, `/:cid/marketplace/category/:category`, the phone category menu, the sort menu, the Featured
and New rows (a row that would hold every app is left out) and `q`/`sort` in the address;
`PluginScreenshots.vue` is the slideshow; the app page adds "What's New" and tag links back to a
search, and its Back returns to the Marketplace page it came from. Only PDF Tools and Image Tools are
featured now. While taking the screenshots, three PDF tools turned out broken under pdf.js 6 (Merge,
PDF to Images and the viewer read `.promise` off an async loader and called `destroy()` on the
document): `PdfTools/pdfjs.js` now has `openPdf` and `closePdf`, and Merge's page count updates.
Tests: `tests/plugin-catalog-query.test.js`, `frontend/tests/marketplacePage.spec.js`,
`frontend/tests/pdfToolsLoader.spec.js`, and the 3.4 flow in `e2e/specs/marketplace.spec.js`.

### 3.5 Plugin data storage
- Key-value store via Plugin API: `pluginApi.getData(key)`, `setData(key, value)`,
  `deleteData(key)`.
- `pluginData` collection: `{companyId, pluginId, key, value}`, compound unique index.
- Quota: configurable (default 1000 keys, 1 MB per key).
- Data deleted on uninstall (confirmation dialog warns about this).

**Design** (2026-12-23, choices confirmed by the user):
- Two areas per app: `company` (shared by everyone who can open the app; any of them may read
  and write) and `user` (private to one person, reached only through that app). `scope` defaults
  to `company`.
- New manifest permissions `data:read` (get, list) and `data:write` (set, delete); an app without
  them is refused with `permission_denied`. They show on the app page and in the update dialog
  like the other permissions.
- Calls: `getData({ key, scope })`, `setData({ key, value, scope })`, `deleteData({ key, scope })`
  and `listData({ scope, prefix })` (keys and dates, no values), on the iframe bridge and on
  `pluginApi`. A key is 1–200 characters of letters, digits and `. _ : -`; a value is any JSON,
  stored as its JSON text (so no value can carry a MongoDB operator or field name), at most 1 MB.
- `plugin_data` lives in the company database (which is the company scope):
  `{ pluginId, scope, userId ('' for company), key, json, size }`, unique on
  `{ pluginId, scope, userId, key }`. Quota per area: 1000 keys (`PLUGIN_DATA_MAX_KEYS`), 1 MB per
  value (`PLUGIN_DATA_MAX_VALUE_BYTES`); over it the call fails with `quota_exceeded` (413).
- Only an active app reaches its data; deactivating keeps it, uninstalling deletes both areas,
  and the uninstall dialog says how many saved items go with it.
- A change to company data emits `data_changed` (`pluginId`, `key`) on the plugins channel; an
  open app iframe hears it as `alianhub:v1:data-changed`. Personal changes are not broadcast.
- The REST routes take the signed-in person, as the bridge does. Keys for servers outside
  AlianHub come with Phase 4.

**As built** (2026-12-23): `helpers/pluginData.js` (areas, key and value checks, quotas from
`PLUGIN_DATA_MAX_KEYS` / `PLUGIN_DATA_MAX_VALUE_BYTES`, upsert with one retry on a racing first
write, `countAll`, `removeAll`); `pluginApi` gains `getData`/`listData`/`setData`/`deleteData`
behind `data:read`/`data:write` and takes the caller's `uid`; the bridge answers the four methods
without reading project visibility; `controller/data.js` serves the four routes; uninstall deletes
the app's data and the plugin detail returns `dataItems`, which `UninstallConfirm.vue` turns into
"N items it saved will be deleted too". The socket relay (`socket/controller/pluginSocket.js`)
carries the key of a `data_changed`; the store keeps it as `dataChange`, and the app page, widget
cards and task tabs pass it to their iframe. Both limits are described in
`scripts/env-doc.meta.json`. Tests: `tests/plugin-data.test.js`, the uninstall, detail and relay
cases, `frontend/tests/pluginTaskPanels.spec.js`, and `e2e/specs/marketplace-task-panel.spec.js`
with the `e2e/fixtures/task-panel-plugin.html` notes app.

### 3.6 Task detail panel extension
- Plugins declare `entryPoints.taskPanel` in their manifest.
- An extra tab on the task detail view for active plugins with a task panel.
- Panel content: iframe or first-party component, receives task context via postMessage.

**Design** (2026-12-23):
- Manifest: `entryPoints.taskPanel: { label, url?, icon? }`; `label` is 1–40 characters, `url` an
  app URL (https, http only on localhost). Without `url` the tab shows only for a first-party app
  that registers a panel component.
- The tab (`plugin:<pluginId>`) follows the built-in tabs on every task while the app is active,
  except in projects where an admin switched the app off (read from the project setting, refreshed
  on `project_toggled`).
- The iframe loads only when its tab is open, with the app page's sandbox, and gets
  `alianhub:v1:init` with `entryPoint: 'taskPanel'`, `taskId` and `projectId`; opening another
  task sends `context-changed` with the new `taskId`. It reads through the same bridge, so it sees
  only what the person can see, and may resize (capped) and navigate.

**As built** (2026-12-23): the manifest check validates `entryPoints.taskPanel`; the store's
`taskPanels` getter lists active apps that declare one; `views/Marketplace/taskPanels.js`
(`useTaskPanelTabs`) drops apps switched off in the task's project (an unreadable setting hides the
tab) and apps with nothing to draw; `PluginTaskPanel.vue` frames the panel (320–2400 px, Reload
after an app error) or draws a first-party component registered in `firstPartyApps.js`
(`FIRST_PARTY_TASK_PANELS`, empty for now); `TaskDetailPanel.vue` appends the tabs after the
built-in ones and falls back to Description when the open app tab goes away. Tests:
`frontend/tests/pluginTaskPanels.spec.js`, two cases in `frontend/tests/TaskDetailPanel.spec.js`,
and the e2e spec above.

### Acceptance criteria (Phase 3)
1. Webhook payloads are signed and delivered with retry on failure.
2. Webhook history is viewable in plugin settings.
3. Dashboard widgets from plugins render alongside built-in cards.
4. Categories, screenshots, and search work on the marketplace.
5. Plugins can store/retrieve namespaced data via Plugin API.
6. Task detail shows plugin panels as extra tabs.

---

## Phase 4 — Developer Platform

**Goal**: Open the marketplace to third-party developers. Publishing workflow, review, and developer tools.

### 4.1 Developer portal
- `/marketplace/developer` section in the UI.
- API key management: generate, revoke, view usage.
- Plugin submission form: upload manifest + package, description, screenshots.
- Submission status tracker: draft → submitted → in review → published / rejected.

### 4.2 Review and approval workflow
- Admin review queue for submitted plugins.
- Automated checks: manifest validation, permission audit, security scan (no eval, no raw DB access).
- Manual review notes and approve/reject with reason.
- Notification to developer on status change.

### 4.3 Plugin SDK and documentation
- npm package `@alianhub/plugin-sdk` with:
  - TypeScript types for manifest, Plugin API, hook events, postMessage protocol.
  - CLI scaffolding: `npx create-alianhub-plugin`.
  - Local development server with hot-reload and mock AlianHub context.
- Developer documentation site section on docs.alianhub.com.

### 4.4 Ratings and reviews
- Users can rate (1-5 stars) and review installed plugins.
- Schema: `pluginReviews` collection with `{companyId, pluginId, userId, rating, text, createdAt}`.
- Aggregate rating shown on marketplace cards and detail pages.
- Author can reply to reviews.

### 4.5 Plugin analytics
- Developer dashboard showing install count, active installs, uninstall rate.
- Usage metrics: hook deliveries, API calls, error rate.
- Crash reporting: errors from plugin iframes are captured and aggregated.

### 4.6 Paid plugins and licensing (future)
- Pricing model per plugin: free, one-time, subscription (monthly/yearly).
- License key validation on install.
- Trial periods with auto-deactivation.
- Revenue sharing model for developers.
- Integration with AlianHub billing (Chargebee).

### Acceptance criteria (Phase 4)
1. Developer can submit a plugin via the portal with API key auth.
2. Admin can review, test, and approve/reject submissions.
3. SDK scaffolds a working plugin with one command.
4. Users can rate and review installed plugins.
5. Developer dashboard shows install and usage analytics.

---

## Out of scope (all phases)

- Server-side plugin code execution sandbox (VM isolation) — plugins are either first-party or iframe-based.
- Cross-company plugin sharing (company A's plugin visible to company B) — registry is global.
- Plugin dependency resolution (plugin A requires plugin B).
- Plugin marketplace on the mobile app (web only for now).
- Offline plugin installation from file upload.

---

## Data model

### `plugins` collection (company-scoped)
```
pluginId        String required
name            String required
version         String required
description     String
author          String
icon            String
category        String, default 'other'
pluginType      String, enum ['feature', 'app'], default 'feature'
permissions     [String]
entryPoints     Mixed
projectToggle   Boolean
status          String, enum ['active', 'inactive', 'error', 'uninstalled'], default 'inactive'
installedAt     Date
installedBy     String (userId)
config          Mixed
bundled         Boolean
registryMeta    Mixed
minAppVersion   String
sidebar         Mixed    { icon, label }
settingsPanel   Mixed    { fields: [{ key, type, label, default, ... }] }
widgets         [Mixed]  [{ id, label, type, url, ... }]
hooks           [String] event names this plugin subscribes to
appUrl          String   URL for iframe-based app plugins
screenshots     [Mixed]  [{ url, caption }]
changelog       [Mixed]  [{ version, date, changes }]
```

### `pluginSettings` collection (company-scoped)
```
pluginId        String required
projectId       String required
enabled         Boolean required, default true
config          Mixed
```

### `pluginRegistry` collection (instance-scoped)
```
pluginId        String required, unique
name            String required
description     String
author          String
icon            String
category        String
pluginType      String
latestVersion   String
minAppVersion   String
installCount    Number, default 0
permissions     [String]
entryPoints     Mixed
projectToggle   Boolean
featured        Boolean
tags            [String]
hooks           [String]
appUrl          String
screenshots     [Mixed]  [{ url, caption }]
releasedAt      String   YYYY-MM-DD; "New" and "Newest" fall back to createdAt
changelog       [Mixed]  newest first
sidebar         Mixed
settingsPanel   Mixed
widgets         [Mixed]
createdAt       Date
updatedAt       Date
```

### `pluginReviews` collection (Phase 4, company-scoped)
```
pluginId        String required
userId          String required
rating          Number, 1-5
text            String
reply           String (author response)
repliedAt       Date
createdAt       Date
```

### `pluginData` collection (Phase 3, company-scoped)
```
pluginId        String required
scope           String required  company | user
userId          String           '' for company data
key             String required
json            String required  the value as JSON text
size            Number           bytes of json
createdAt/updatedAt Date
```
Unique index: `{pluginId, scope, userId, key}` (the database is the company's).

---

## API endpoints

### Existing (Phase 0)

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/v2/plugins` | User | List installed plugins |
| GET | `/api/v2/plugins/:pluginId` | User | Plugin detail + config |
| POST | `/api/v2/plugins/install` | Admin | Install from registry |
| POST | `/api/v2/plugins/:pluginId/activate` | Admin | Activate |
| POST | `/api/v2/plugins/:pluginId/deactivate` | Admin | Deactivate |
| POST | `/api/v2/plugins/:pluginId/uninstall` | Admin | Uninstall |
| PUT | `/api/v2/plugins/:pluginId/config` | Admin | Update config |
| GET | `/api/v2/plugins/:pluginId/projects/:projectId` | User | Project toggle state |
| PUT | `/api/v2/plugins/:pluginId/projects/:projectId` | Admin | Set project toggle |
| GET | `/api/v2/registry/plugins` | User | Browse catalog (`search`, `category`, `featured`, `sort`: relevance, newest, installs, name) |
| GET | `/api/v2/registry/plugins/:id` | User | Catalog detail |
| POST | `/api/v2/registry/plugins` | Admin | Publish to catalog |

### Phase 2 additions

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/api/v2/plugins/:pluginId/update` | Admin | Update to latest version |
| POST | `/api/v2/plugins/:pluginId/bridge` | Member | An app plugin's Plugin API call, relayed by the host bridge; scoped to what the caller can open and to the manifest |

### Phase 3 additions

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/v2/plugins/:pluginId/hooks/history` | Admin | Webhook delivery log |
| POST | `/api/v2/plugins/:pluginId/hooks/test` | Admin | Test webhook delivery |
| GET | `/api/v2/plugins/:pluginId/hooks/secret` | Admin | Reveal the installation's signing secret |
| GET | `/api/v2/plugins/:pluginId/data` | User (app's `data:read`) | List data keys (`scope`, `prefix`) |
| GET | `/api/v2/plugins/:pluginId/data/:key` | User (app's `data:read`) | Get value (`scope`) |
| PUT | `/api/v2/plugins/:pluginId/data/:key` | User (app's `data:write`) | Set value: body `{ value, scope }` |
| DELETE | `/api/v2/plugins/:pluginId/data/:key` | User (app's `data:write`) | Delete value (`scope`) |
| GET | `/api/v2/plugins/:pluginId/widgets/:key/data` | User | A counter or chart widget's data, from the plugin |
| GET | `/api/v2/registry/categories` | User | List categories with counts |
| GET | `/api/v2/registry/featured` | User | Featured plugins |

### Phase 4 additions

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/api/v2/registry/plugins/:id/submit` | Developer | Submit for review |
| POST | `/api/v2/registry/plugins/:id/review` | Admin | Approve/reject |
| GET | `/api/v2/plugins/:pluginId/reviews` | User | List reviews |
| POST | `/api/v2/plugins/:pluginId/reviews` | User | Submit review |
| POST | `/api/v2/plugins/:pluginId/reviews/:id/reply` | Author | Reply to review |
| GET | `/api/v2/developer/plugins` | Developer | My submitted plugins |
| GET | `/api/v2/developer/analytics` | Developer | Install/usage stats |

---

## Frontend routes

| Path | Name | Phase | Component |
|------|------|-------|-----------|
| `/:cid/marketplace` | `Marketplace` | 0 | `MarketplacePage.vue` |
| `/:cid/marketplace/:pluginId` | `PluginDetail` | 0 | `PluginDetail.vue` |
| `/:cid/app/:pluginId` | `PluginPage` | 0 | `PluginPage.vue` |
| `/:cid/project/:projectId/plugins` | `ProjectPlugins` | 0 | `ProjectPluginToggle.vue` |
| `/:cid/marketplace/category/:category` | `MarketplaceCategory` | 3 | `MarketplaceCategoryPage.vue` |
| `/:cid/marketplace/developer` | `DeveloperPortal` | 4 | `DeveloperPortal.vue` |
| `/:cid/marketplace/developer/:pluginId` | `DeveloperPluginDetail` | 4 | `DeveloperPluginDetail.vue` |

---

## Implementation order

### Phase 1 (hardening) — done
1. Role-based UI gating on action buttons.
2. Socket.io wiring for real-time plugin updates.
3. Uninstall confirmation dialog.
4. Loading skeletons + error states + empty states.
5. Bundled plugin seeding from `Modules/Plugins/bundled/`.
6. Remove hardcoded PDF Tools nav entry — use dynamic system.
7. Move catalog to `pluginRegistry` MongoDB collection.
8. Install count tracking.
9. E2E tests (Playwright).

### Phase 2 (make plugins work) — target: sprint after Phase 1
1. App runtime bridge (postMessage SDK + origin checking).
2. Plugin update mechanism (version check, permission diff, config merge).
3. Typed settings form renderer from manifest definition.

### Phase 3 (ecosystem + polish) — target: 2-3 sprints after Phase 2
1. Webhook delivery engine with retry + signing.
2. Dashboard widget rendering.
3. Categories, screenshots, search, changelogs (marketplace UX).
4. Plugin data storage (key-value).
5. Task detail panel extensions.

### Phase 4 (developer platform) — target: separate initiative
1. Developer portal UI.
2. API key management.
3. Submission and review workflow.
4. Plugin SDK + CLI.
5. Ratings and reviews.
6. Developer analytics.
7. Paid plugins (requires billing integration).

---

## Risk register

| Risk | Impact | Mitigation |
|------|--------|------------|
| Iframe plugin crashes take down the shell | High | Error boundary + `sandbox` attribute + crash monitoring |
| postMessage origin spoofing | High | Strict origin check against plugin's declared `appUrl`; reject all mismatches |
| Webhook storms from chatty plugins | Medium | Rate limit per plugin (100 deliveries/min), circuit breaker |
| Plugin API permission escalation | High | Whitelist-only permissions, server-side validation, no raw DB access |
| Plugin update breaks config | Medium | Config merge preserves existing values; new keys get defaults; permission diff shown |
| Registry data grows unbounded | Low | Pagination, index on `category` + `featured`, TTL on delivery logs |
| Bundled plugin seeding races on multi-instance | Medium | Upsert with `pluginId` unique index, idempotent seed |
| Third-party plugin code injection via iframe | High | `sandbox` attribute, CSP header, no `allow-top-navigation`, postMessage origin check |

---

## Dependencies

- **Phase 1**: No external dependencies. All within existing AlianHub codebase.
- **Phase 2**: No external dependencies. postMessage SDK is frontend-only; update mechanism uses existing lifecycle helpers.
- **Phase 3**: Webhook delivery needs outbound HTTP client (axios already in deps). Screenshots may need image storage (Wasabi S3 or local — existing infra).
- **Phase 4**: Developer portal needs email notifications (existing SES setup). Paid plugins need Chargebee integration (task 084).
