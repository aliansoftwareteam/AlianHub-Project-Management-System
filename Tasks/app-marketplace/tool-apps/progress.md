# Progress: Tool apps

- [x] Shared foundation (tool-app shell, PluginPage map, agent gate)
- [ ] Image Tools
- [ ] Developer Tools
- [ ] Text Tools
- [ ] Data Tools

## Log
- 2026-12-17: PRD written. Decided: one app per group, all four groups in wave 1,
  install from Marketplace, agent tools included. Waiting for confirmation to build.
- 2026-12-17: Delivery changed: foundation here, then one session per app in parallel.
- 2026-12-17: Foundation done. PDF Tools moved onto the shared `ToolAppShell` (search added);
  `PluginPage` picks first-party apps from `firstPartyApps.js`; catalog entries, icons,
  i18n namespaces, agent gate (`Modules/Mcp/toolApps`) and empty app pages for the four apps.
  Tests: `tests/plugin-tool-apps.test.js`, `frontend/tests/toolApps.spec.js`,
  `e2e/specs/marketplace-tool-apps.spec.js`.

## Last step
Foundation built on `feat/marketplace-tool-apps`; the four app sessions start from it.
