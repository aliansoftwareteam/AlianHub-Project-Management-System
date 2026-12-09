---
id: 126
title: Connectors — URL per connection, no sign-in and API keys, plus MCP apps
status: active
priority: medium
depends_on: [124]
created: 2026-12-05
---

# 126 — Connectors — URL per connection, no sign-in and API keys, plus MCP apps

Phase 3 of the connectors in `Tasks/active/124-connectors-self-signin-mcp-apps/resources/connectors-list.md`.

## Goal
Built-in connectors can reach MCP servers whose URL differs per company, region or instance, servers that need no sign-in, and servers that take an API key. Apps that need this become built-in connectors.

Shipped: Zoho Mail and Zoho CRM (address per connection), n8n (instance address plus a token), Microsoft Learn and Context7 (no sign-in), and Zapier, Make, Exa and Firecrawl, whose servers turned out to have a fixed URL and register clients themselves (OAuth, no key).

## Scope
- **URL per connection:** a provider can declare URL variables (organisation, tenant, region, instance). The value is set at connect time and stored on the connection. Touches `validate.js`, `registry.js`, `connection.js`, and every `definition.mcp.url` call site (`connectionTools.js`, `toolRunner.js`, `customReview.js`). Egress stays strict: the resolved host must match an allowed pattern.
  - Apps: Zoho Mail and Zoho CRM (Zoho MCP console URL and region), n8n (own instance)
- **No sign-in:** a provider may declare no auth; the connection holds no token and calls go without `Authorization`. Touches `validate.js`, `connection.js`, `registry.signIns`.
  - Apps: Microsoft Learn, Context7
- **API key:** a provider takes a pasted key sent as a Bearer token (`personalToken` with `checkToken`).
  - Apps: n8n and Render (125) use it; Exa and Firecrawl moved to OAuth
- Logo, catalog category, tile, i18n keys, test lists and docs for each app, as in 124.

## Out of scope
- Deferred: Microsoft 365 (its per-tenant servers are preview and Microsoft advises against new use) and Razorpay (no DNS for its server, and it takes HTTP Basic).
- Built and then removed on the owner's word (2026-12-07): Azure DevOps and Datadog.
- Custom auth headers other than `Authorization: Bearer` (only if an app here proves it needs one; then split out).
- Changes to custom MCP servers (task 096), beyond sharing code.

## Acceptance criteria
- [x] A provider with a URL variable connects only to hosts that match its declared pattern; any other host is refused
- [x] A no-sign-in provider connects without a token and lists its tools
- [x] An API-key provider checks the key before saving and never logs it
- [x] Existing providers and their tests are unchanged, except the decisions recorded in 125 (Google `prompt=consent`, Slack PKCE) and the Outlook connector the owner removed (migration 091)
- [x] New tests cover the URL variable, no-sign-in and API-key paths
- [x] Each shipped app has a provider folder, logo, category, i18n keys and test-list entry; scoped tests pass
- [ ] One manual connection per app noted in progress, or the reason it could not be tested

## Constraints & notes
- Security: the URL variable must never let a user point a built-in connector at an arbitrary host.
- Source list: `Tasks/active/124-connectors-self-signin-mcp-apps/resources/connectors-list.md`.

## Resources
- None yet.
