# App Marketplace

## Goal

Add a plugin/app marketplace to AlianHub so that admins can browse, install, configure
and uninstall plugins from a central registry — and project owners can enable/disable
them per project, the same way built-in apps (Priority, Time Tracking, AI, …) are
toggled today.

The first release is **team-published only**: the AlianHub team publishes plugins to the
registry; third-party publishing comes later.

---

## Scope

### Sub-phase A — Plugin Architecture

| # | Deliverable | Detail |
|---|-------------|--------|
| A1 | **Plugin manifest spec** (`plugin.json`) | JSON schema every plugin must satisfy: `id`, `name`, `version`, `minAppVersion`, `author`, `description`, `permissions[]`, `entryPoints` (backend / frontend / settings), `icon`, `category`, `projectToggle` flag. |
| A2 | **Plugins module** (`Modules/Plugins/`) | CRUD lifecycle: install → activate → deactivate → uninstall. Stores plugin metadata in a `plugins` collection (company-scoped). Validates manifest, extracts package to `plugins/<pluginId>/`, registers/unregisters routes under `/api/v2/plugins/:pluginId/`. |
| A3 | **Extension points** | Backend: route registration, middleware hooks, Socket.io listeners, cron jobs. Frontend: sidebar nav items, project-settings tabs, task-detail panels, dashboard widgets. Data: plugin-scoped collections `plugin_<pluginId>_<collection>` (always company-scoped). |
| A4 | **Plugin API** | Sandboxed helper that plugins call to access AlianHub data (tasks, projects, users, settings). Every call checks the caller's `permissions[]` from its manifest. |
| A5 | **Per-project toggle** | Same UX as `ProjectAppsList` — project settings show installed plugins with on/off toggle, stored in the project's `apps` array alongside built-in app keys. |

### Sub-phase B — Marketplace UI

| # | Deliverable | Detail |
|---|-------------|--------|
| B1 | **Registry endpoints** (`registry/`) | `GET /v1/plugins` (list/search), `GET /v1/plugins/:id` (detail + versions), `GET /v1/plugins/:id/download` (package tarball), `POST /v1/plugins` (admin publish). Initially a local Express sub-app sharing the same process; can be split to a separate service later. |
| B2 | **Marketplace admin page** | New route `/:cid/marketplace`. Card grid: icon, name, short description, install count, version badge. Search + category filter. Per-plugin detail modal with permissions, screenshots, install/uninstall/update actions. |
| B3 | **Plugin settings page** | Per-installed-plugin settings form, loaded from the plugin's `entryPoints.settings` component. Reachable from the marketplace card and from workspace settings. |
| B4 | **Time Tracking PoC plugin** | Convert the existing Time Tracking toggle into a **bundled default plugin** that uses the new manifest + lifecycle. It stays shipped with AlianHub (not downloaded from the registry), but proves the architecture works. |

### Out of scope

- Third-party plugin publishing / developer portal.
- Plugin sandboxing / VM isolation (plugins run in the same Node process).
- Plugin versioning migration framework.
- Billing / paid plugins.
- Plugin review / approval workflow.

---

## Acceptance criteria

1. `plugin.json` manifest schema is defined and validated on install.
2. Admin can browse the marketplace page, see available plugins, and install one.
3. Installed plugin's backend routes are reachable under `/api/v2/plugins/:pluginId/`.
4. Installed plugin's frontend extension points render (sidebar item, settings tab).
5. Admin can deactivate / uninstall a plugin; routes and UI disappear.
6. Project owner can toggle a `projectToggle: true` plugin on/off per project.
7. Time Tracking appears as a bundled plugin and continues to work for existing users.
8. All user-visible strings go through i18n (`en.js` keys under `Plugins.*` / `Marketplace.*`).
9. All colours use tokens; `style:check` passes.
10. `i18n:backfill` runs clean; `i18n:check` passes.
11. Backend unit tests cover manifest validation, lifecycle, plugin API permissions, controllers, project toggle and registry (64+ tests).

---

## Phase 1 — Hardening & polish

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

## Data model

### `plugins` collection (company-scoped)

```
{
  pluginId:       String,     // "alianhub-time-tracking"
  name:           String,     // "Time Tracking"
  version:        String,     // "1.0.0"
  description:    String,
  author:         String,
  icon:           String,     // relative path or data URI
  category:       String,     // "productivity" | "reporting" | "integrations" | …
  permissions:    [String],   // ["tasks:read", "projects:read"]
  entryPoints:    Object,     // { backend, frontend, settings }
  projectToggle:  Boolean,
  status:         String,     // "active" | "inactive" | "error"
  installedAt:    Date,
  updatedAt:      Date,
  installedBy:    ObjectId,   // userId
  config:         Object,     // plugin-specific settings (admin-editable)
  bundled:        Boolean,    // true for shipped-with plugins
  registryMeta:   Object      // cached registry metadata (installCount, latest version)
}
```

### `plugin_registry` collection (instance-level, not company-scoped)

Cached catalog from the registry. Refreshed on marketplace page load.

```
{
  pluginId:      String,
  name:          String,
  description:   String,
  author:        String,
  icon:          String,
  category:      String,
  latestVersion: String,
  minAppVersion: String,
  installCount:  Number,
  permissions:   [String],
  createdAt:     Date,
  updatedAt:     Date
}
```

### Project `apps` array extension

Existing: `["Priority", "TimeTracking", "AI"]`
Extended: also accepts plugin IDs like `"plugin:alianhub-time-tracking"`.
The `plugin:` prefix distinguishes marketplace plugins from built-in app keys.

---

## API endpoints

### Plugin management (Modules/Plugins)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v2/plugins` | List installed plugins for the company |
| GET | `/api/v2/plugins/:pluginId` | Plugin detail + config |
| POST | `/api/v2/plugins/install` | Install from registry |
| POST | `/api/v2/plugins/:pluginId/activate` | Activate |
| POST | `/api/v2/plugins/:pluginId/deactivate` | Deactivate |
| POST | `/api/v2/plugins/:pluginId/uninstall` | Uninstall |
| PUT | `/api/v2/plugins/:pluginId/config` | Update plugin settings |

### Registry (registry/)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v2/registry/plugins` | Browse / search catalog |
| GET | `/api/v2/registry/plugins/:id` | Plugin detail |
| GET | `/api/v2/registry/plugins/:id/download` | Download package |
| POST | `/api/v2/registry/plugins` | Publish (admin-only) |

---

## Frontend routes

| Path | Name | Component |
|------|------|-----------|
| `/:cid/marketplace` | `Marketplace` | `views/Marketplace/MarketplacePage.vue` |
| `/:cid/marketplace/:pluginId` | `PluginDetail` | `views/Marketplace/PluginDetail.vue` |

---

## Implementation order

1. Schema types + migration for `plugins` / `plugin_registry` collections.
2. Plugin manifest validation (`Modules/Plugins/helpers/manifest.js`).
3. Plugin lifecycle manager (`Modules/Plugins/helpers/lifecycle.js`).
4. Plugin API (sandboxed data access helper).
5. Backend extension point registration (route mounting, Socket.io hooks).
6. Plugins module routes + controllers.
7. Registry sub-app (`registry/`) with seed data.
8. Frontend: marketplace page + plugin detail + router.
9. Frontend: project-settings plugin toggle (extend `ProjectAppsList`).
10. Time Tracking PoC plugin (bundled manifest + adapter).
11. i18n keys + backfill.
12. Style tokens + style:check.
13. Backend unit tests (manifest validation, lifecycle, plugin API, controller, project toggle, registry).
