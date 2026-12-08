---
id: 124
title: Connectors — MCP apps that need a registered OAuth app or a key
status: active
priority: medium
depends_on: [123]
created: 2026-12-05
---

# 124 — Connectors — MCP apps that need a registered OAuth app or a key

Phase 2 of the connectors in `Tasks/active/123-connectors-self-signin-mcp-apps/resources/connectors-list.md`. Follows the HubSpot pattern of 095 (an app registered once).

## Goal
Apps with a fixed MCP URL that do not register themselves reach the AI as built-in connectors: an OAuth app is created once per install (or per company), or the member pastes a key.

Shipped: Gmail, Google Docs, Google Sheets, Google Slides, Google Tasks, Zoom (registered app), Vercel (its server turned out to register clients itself) and Render (API key).

## Scope
- One provider folder each (`transport: 'mcp'`, fixed `mcp.url`, OAuth with `CONNECTOR_<ID>_CLIENT_ID` / `_SECRET` or a company app):
  - Google Workspace: Gmail, Google Docs, Google Sheets, Google Slides, Google Tasks — one Google Cloud project with each product's MCP API enabled
  - Zoom — manual app registration in the Zoom App Marketplace
  - Vercel — registers clients itself, so no app is needed
  - Render — moved from 123: no registration and OAuth only for Render's own plugins, so each member pastes an API key
- A setup page per app in `docs/connectors/` (create the app, redirect `<APIURL>/api/v1/connector-oauth/<id>/callback`, configure AlianHub, a company's own app).
- Env docs: `.env.example`, `docs/ENV.md`, `scripts/env-doc.meta.json`.
- Logo, catalog category, tile, i18n keys and test lists, as in 123.

## Out of scope
- Dropped on the owner's word (2026-12-07): Figma (registration answers 403), Gamma (allowlisted redirects only), PagerDuty (client metadata documents only), and the Outlook connector. Outlook's existing connections are closed and their tokens retired by migration `091-retire-outlook-connector`.
- The existing `google` provider (Calendar, Meet, Drive over the REST API) keeps its products and scopes.
- Apps that need a URL per company, region or instance, no sign-in, or an API key (task 125).

## Acceptance criteria
- [ ] Each app is added by its provider folder alone, with its OAuth app read from env or a company app
- [ ] Each app is offered only when its OAuth app is configured
- [ ] Each has a setup page and documented env variables; env-doc tests pass
- [ ] Logos, categories, i18n keys and test lists as in 123; scoped tests pass
- [ ] Vendor approval status for Zoom noted in progress
- [ ] One manual connection per app noted in progress, or the reason it could not be tested

## Constraints & notes
- Changed here (2026-12-07): the `google` provider now asks `prompt=consent`, so Google always returns a refresh token on a reconnect; without it a second sign-in could not be kept. This is the only change to that provider.
- Changed here (2026-12-08), after Slack refused a localhost sign-in: Slack signs in with PKCE (`pkce: 'S256'`). A Slack app with PKCE on refuses a localhost redirect without a challenge. The token exchange still sends `client_secret`; confirm a live sign-in before merge.
- Google Workspace MCP servers became generally available in November 2026.
- Zoom approval can take time outside our control.
- Source list: `Tasks/active/123-connectors-self-signin-mcp-apps/resources/connectors-list.md`.

## Resources
- None yet.
