---
id: 124
title: Connectors — 19 MCP apps that sign in by themselves
status: active
priority: high
depends_on: [095]
created: 2026-12-05
---

# 124 — Connectors — 19 MCP apps that sign in by themselves

Phase 1 of the connectors in `Tasks/active/124-connectors-self-signin-mcp-apps/resources/connectors-list.md`. Follows the pattern of 095 (Supabase, Upwork, Wispr Flow, Canva).

## Goal
Nineteen more apps reach the AI as built-in connectors. Each has a fixed MCP URL and its own OAuth sign-in, so each is added by its provider folder alone, with no core code change.

## Scope
- One provider folder each in `Modules/Connectors/providers/<id>/index.js` (`transport: 'mcp'`, fixed `mcp.url`, OAuth with PKCE and dynamic registration, `egressHosts`, `readAccount`):
  - Communication and meetings: Granola, Fireflies.ai
  - Design and whiteboards: Miro, Lucid
  - Development and hosting: GitLab (gitlab.com), Railway, Cloudflare, Webflow, Neon, Postman, Hugging Face, Wix
  - Product analytics: PostHog, Mixpanel, Amplitude
  - Sales, marketing and forms: Attio, Klaviyo, Ahrefs, Jotform
- Before each definition, read the server's published sign-in metadata (RFC 9728 / RFC 8414) and note it in progress.
- Logo, catalog category and tile for each (`frontend/src/assets/images/connectors/`, `CREDITS.md`, `ConnectorTile.vue`, `connectorCatalog.js`).
- i18n keys in `frontend/src/locales/en.js` (`Connectors.conn.provider_<id>`, `Connectors.catalog.<id>_about`, `<id>_line`), then `npm run i18n:backfill`.
- Test lists: `tests/connector-mcp-apps.test.js` (`MCP_APPS`, `SELF_REGISTERING`) and `frontend/tests/unit/connectorTile.spec.js` (`CATALOG`).
- Docs: `docs/connectors/mcp-apps.md`, `docs-site/admin/connectors.md`, `docs-site/user-guide/connectors.md`.

## Out of scope
- Moved to 125 after reading their metadata: Gamma (registration admits only allowlisted redirect addresses), PagerDuty and Render (no registration endpoint). Gamma and PagerDuty were later dropped (see 125).
- Apps that need a registered OAuth app or vendor approval (task 125).
- Apps that need a URL per company, region or instance, no sign-in, or an API key (task 126).
- An app in this list whose metadata shows it does not register itself: it moves to 125 (needs an app) or 126 (API key), noted in progress.
- GitLab self-managed instances (task 126, URL variable).

## Acceptance criteria
- [x] Each app is added by its provider folder alone: no route, collection or core code change (Ahrefs also needed `auth.noRefresh`, built in 126)
- [x] Each definition passes `validate.js` and appears when named in `CONNECTORS`
- [x] Each app has a logo, a catalog category and i18n keys; `npm run i18n:check` and `npm run style:check` pass
- [x] `tests/connector-mcp-apps.test.js` and `frontend/tests/unit/connectorTile.spec.js` include every new id and pass
- [x] Writes reach the user as approvals, as for every MCP connector (task 115 levels apply)
- [ ] One manual connection per app noted in progress, or the reason it could not be tested

## Constraints & notes
- Every URL host in a definition must be in `egressHosts` (`validate.js`).
- Rule 3 (i18n) and Rule 5 (colour tokens) apply to every screen change.
- Source list: `Tasks/active/124-connectors-self-signin-mcp-apps/resources/connectors-list.md`.

## Resources
- None yet.
