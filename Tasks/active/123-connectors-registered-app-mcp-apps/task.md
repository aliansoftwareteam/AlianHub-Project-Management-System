---
id: 123
title: Connectors — 11 MCP apps that need a registered OAuth app
status: active
priority: medium
depends_on: [122]
created: 2026-12-05
---

# 123 — Connectors — 8 MCP apps that need a registered OAuth app

Phase 2 of the connectors in `UPDATED_CONNECTORS_LIST.md`. Follows the HubSpot pattern of 095 (an app registered once).

## Goal
Eleven apps with a fixed MCP URL reach the AI as built-in connectors. They do not register themselves, so an OAuth app is created once per install (or per company) and, where the vendor requires it, approved.

## Scope
- One provider folder each (`transport: 'mcp'`, fixed `mcp.url`, OAuth with `CONNECTOR_<ID>_CLIENT_ID` / `_SECRET` or a company app):
  - Google Workspace: Gmail, Google Docs, Google Sheets, Google Slides, Google Tasks — one Google Cloud project with each product's MCP API enabled
  - Zoom — manual app registration in the Zoom App Marketplace
  - Figma, Vercel — the vendor admits only approved clients
  - PagerDuty — moved from 122: no registration endpoint, so an OAuth app made in PagerDuty
  - Render — moved from 122: no registration and OAuth only for Render's own plugins, so each member pastes an API key
  - Gamma — moved from 122: its registration admits only redirect addresses Gamma allowlisted
- A setup page per app in `docs/connectors/` (create the app, redirect `<APIURL>/api/v1/connector-oauth/<id>/callback`, configure AlianHub, a company's own app).
- Env docs: `.env.example`, `docs/ENV.md`, `scripts/env-doc.meta.json`.
- Logo, catalog category, tile, i18n keys and test lists, as in 122.

## Out of scope
- The existing `google` provider (Calendar, Meet, Drive over the REST API) stays as it is.
- Apps that need a URL per company, region or instance, no sign-in, or an API key (task 124).

## Acceptance criteria
- [ ] Each app is added by its provider folder alone, with its OAuth app read from env or a company app
- [ ] Each app is offered only when its OAuth app is configured
- [ ] Each has a setup page and documented env variables; env-doc tests pass
- [ ] Logos, categories, i18n keys and test lists as in 122; scoped tests pass
- [ ] Vendor approval status for Figma, Vercel and Zoom noted in progress
- [ ] One manual connection per app noted in progress, or the reason it could not be tested

## Constraints & notes
- Google Workspace MCP servers became generally available in November 2026.
- Figma, Vercel and Zoom approval can take time outside our control.
- Source list: `UPDATED_CONNECTORS_LIST.md`.

## Resources
- None yet.
