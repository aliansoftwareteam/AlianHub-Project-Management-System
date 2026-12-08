---
id: 124
title: Connectors — URL per connection, no sign-in and API keys, plus 13 MCP apps
status: active
priority: medium
depends_on: [122]
created: 2026-12-05
---

# 124 — Connectors — URL per connection, no sign-in and API keys, plus 13 MCP apps

Phase 3 of the connectors in `UPDATED_CONNECTORS_LIST.md`.

## Goal
Built-in connectors can reach MCP servers whose URL differs per company, region or instance, servers that need no sign-in, and servers that take an API key. Thirteen apps that need this become built-in connectors.

## Scope
- **URL per connection:** a provider can declare URL variables (organisation, tenant, region, instance). The value is set at connect time and stored on the connection. Touches `validate.js`, `registry.js`, `connection.js`, and every `definition.mcp.url` call site (`connectionTools.js`, `toolRunner.js`, `customReview.js`). Egress stays strict: the resolved host must match an allowed pattern.
  - Apps: Microsoft 365 (tenant), Azure DevOps (organisation), Datadog (region), Zoho Mail and Zoho CRM (Zoho MCP console URL and region), Zapier MCP (personal URL), Make, n8n (own instance)
- **No sign-in:** a provider may declare no auth; the connection holds no token and calls go without `Authorization`. Touches `validate.js`, `connection.js`, `registry.signIns`.
  - Apps: Microsoft Learn, Context7
- **API key:** a provider takes a pasted key sent as a Bearer token (`personalToken` with `checkToken`).
  - Apps: Exa, Firecrawl, Razorpay
- Logo, catalog category, tile, i18n keys, test lists and docs for each app, as in 122.

## Out of scope
- Custom auth headers other than `Authorization: Bearer` (only if an app here proves it needs one; then split out).
- Changes to custom MCP servers (task 096), beyond sharing code.

## Acceptance criteria
- [ ] A provider with a URL variable connects only to hosts that match its declared pattern; any other host is refused
- [ ] A no-sign-in provider connects without a token and lists its tools
- [ ] An API-key provider checks the key before saving and never logs it
- [ ] Existing providers and their tests are unchanged
- [ ] New tests cover the URL variable, no-sign-in and API-key paths
- [ ] Each of the 13 apps has a provider folder, logo, category, i18n keys and test-list entry; scoped tests pass
- [ ] One manual connection per app noted in progress, or the reason it could not be tested

## Constraints & notes
- Security: the URL variable must never let a user point a built-in connector at an arbitrary host.
- Microsoft 365 MCP servers are in preview and need a tenant id.
- Source list: `UPDATED_CONNECTORS_LIST.md`.

## Resources
- None yet.
