# Progress: Tool apps

- [x] Shared foundation (tool-app shell, PluginPage map, agent gate)
- [x] Image Tools (20 tools, 8 agent tools)
- [x] Developer Tools (19 tools, 9 agent tools)
- [x] Text Tools (12 tools, 6 agent tools)
- [x] Data Tools (11 tools, 4 agent tools)
- [ ] Owner review, then a PR into staging (the owner decides when)

## Log
- 2026-12-17: PRD written. Decided: one app per group, all four groups in wave 1,
  install from Marketplace, agent tools included. Waiting for confirmation to build.
- 2026-12-17: Delivery changed: foundation here, then one session per app in parallel.
- 2026-12-17: Foundation done. PDF Tools moved onto the shared `ToolAppShell` (search added);
  `PluginPage` picks first-party apps from `firstPartyApps.js`; catalog entries, icons,
  i18n namespaces, agent gate (`Modules/Mcp/toolApps`) and empty app pages for the four apps.
  Tests: `tests/plugin-tool-apps.test.js`, `frontend/tests/toolApps.spec.js`,
  `e2e/specs/marketplace-tool-apps.spec.js`.
- 2026-12-18: The four app branches merged into `feat/marketplace-tool-apps`. Locale conflicts
  kept both sides. Tests that pin the MCP tool list turn the new flags off in
  `tests/fixtures/mcpFlagsOff.js`. Developer Tools shares its logic with the server through
  the `@devToolsLogic` alias, which the Dockerfile copies.
- 2026-12-18: Hostile input could stop the server through the agent tools; fixed with tests:
  regex replace crashed the process, nested YAML aliases froze it, and text extract, title and
  sentence case and Markdown links took minutes on 1 MB.
- 2026-12-18: All five e2e specs pass, and a throwaway check opened all 62 tools in the built
  app with no page errors. `docker build` itself was not run.

## Last step
All four apps are on `feat/marketplace-tool-apps`, pushed, no PR. Waiting for the owner's review.
