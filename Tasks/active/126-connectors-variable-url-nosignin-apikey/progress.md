# Progress: Connectors — URL per connection, no sign-in and API keys, plus 13 MCP apps

## Checklist
- [x] Core: URL variables per connection, with strict egress (`Modules/Connectors/endpoint.js`)
- [x] Core: no-sign-in providers (`auth: { none: true }`, `connection.connectOpen`)
- [x] Core: API-key providers (`auth: { personalToken: true }` with no sign-in address; checked by one tool listing)
- [x] URL variable apps: Azure DevOps, Datadog, Zoho Mail, Zoho CRM, n8n (Cloud)
- [ ] URL variable apps: Microsoft 365 — deferred, see Decisions
- [x] Fixed-URL apps that register themselves: Zapier, Make, Exa, Firecrawl
- [x] No-sign-in apps: Microsoft Learn, Context7
- [ ] API-key app: Razorpay — deferred, see Decisions
- [x] Logos, catalog, i18n, docs
- [x] Tests for the core paths and test lists; scoped tests pass
- [ ] One manual connection per app (see Live test)

## Last step
Core, 11 provider folders, connect dialog, tests and docs done. Live test at module level passed; a full UI test waits for the dev server (see Blockers).

## Blockers
- The dev server on 4000/8080 belongs to another session (task 125) working in the same folder; the new ids are not in `.env` `CONNECTORS` yet, so the UI does not offer them until `CONNECTORS` gets the 11 ids and the server restarts.
- Real accounts are needed for the signed-in connections (Datadog, n8n, Zoho, Azure DevOps, Zapier, Make, Exa, Firecrawl).

## Decisions
- Research (2026-12-05, official docs + published OAuth metadata) changed how several apps connect:
  - Zapier, Make, Exa, Firecrawl: fixed URL and dynamic client registration, so they are plain self-registering apps. Make no longer takes API keys. Exa and Firecrawl keys go in their own headers (`x-api-key`, `x-firecrawl-api-key`), which is out of scope, so they use OAuth.
  - Datadog: one server per site, and its OAuth differs per site, so site choice + pasted token (Bearer).
  - Zoho Mail / CRM: the console's server address carries its key, so the whole address is a secret variable on `*.zohomcp.com`, with no other sign-in. Only the .com data centre host is confirmed.
  - n8n: only n8n Cloud (`*.app.n8n.cloud`) so the connector never reaches a member-chosen host; self-hosted n8n uses a custom app (task 096).
  - Azure DevOps: organisation variable + Entra app (company or instance), since Entra has no dynamic registration.
  - Microsoft 365: deferred. The per-tenant Teams/OneDrive/SharePoint servers are preview, Microsoft says not to use them in new projects, each is a separate server (one connection = one URL), and the scopes are unconfirmed. Work IQ needs a Copilot licence. Candidate for task 125 or its own task.
  - Razorpay: deferred. `mcp.razorpay.com` did not resolve in DNS on 2026-12-05 and the server takes HTTP Basic, not Bearer.
- Zapier is kept because it is in the task and `Tasks/active/124-connectors-self-signin-mcp-apps/resources/connectors-list.md` as an MCP URL app, although an earlier note said not to list hosted platforms; flagged to the user.
- A connection with its own address reaches that host alone, not the other sites or sign-in hosts of its definition.
- The connect list and detail answer `vars` only for apps that have them, so every existing response is unchanged.

## Live test (2026-12-05, module level, real network)
- All 11 definitions validate.
- Microsoft Learn: listed 3 tools with no token. Context7: listed 2 tools with no token.
- Datadog (EU), Azure DevOps (contoso): the resolved address answers 401 without a valid credential, so the address is right.
- n8n: an unknown instance answers 404 at the resolved address.
- Zapier, Make, Exa, Firecrawl: AlianHub's client registration was accepted (Make with a secret) and the consent page opens. Four throwaway clients were registered at those services by this test.

## Log

### 2026-12-05
- Task created from `Tasks/active/124-connectors-self-signin-mcp-apps/resources/connectors-list.md` (phase 3 of 3).
- Moved to active. Researched all 13 servers; decisions above.
- Core: `endpoint.js` (variables, host patterns, secret addresses), `validate.js` (`mcp.vars`, `*.` hosts, `auth.none`, key-only), `registry.js` (`none` sign-in, `takesApp`), `connection.js` (`connectOpen`, `saveToken` with vars, `endpointFor`/`endpointOf`, open rows), call sites in `connectionTools.js` and `toolRunner.js` read the connection's address only for apps with variables.
- Bug found in review: the Company OAuth apps screen listed no-sign-in and key-only apps; now only apps that can use an app are listed and `setApp` refuses the others.
- Bug found by tests: the API client sent an empty `vars` on every connect; now sent only when there are values.
- Frontend: connect dialog asks for the address (choice, text or hidden secret) and connects no-sign-in apps; logos, categories, i18n (`npm run i18n:backfill`).
- Tests: `tests/connector-endpoint-vars.test.js` (13), `tests/connector-mcp-apps.test.js` lists, `frontend/tests/unit/connectorSignInAddress.spec.js` (4), `connectorTile.spec.js` list.

### 2026-12-07
- Zoho: the Zoho MCP console's servers are on `zohomcp.in` and `zohomcp.eu` as well as `zohomcp.com` (each redirects to zoho.com/mcp); all three are accepted.
- Zoho: a live server answered 401 and asked for OAuth through its own metadata, so the address alone could not connect. New `auth.discover`: `discovery.js` reads the server's protected-resource and authorization-server metadata at the pasted address, admits only endpoints on hosts the definition names (`mcp.zoho.com/.in/.eu`), and signs in with PKCE. The client is registered once per workspace per server (`registrationKey`), the address rides on the attempt as a secrets-store handle and becomes the connection's endpoint handle. Grants are kept without a refresh token when none is issued (`auth.noRefresh`, also used by Ahrefs, which issues none).
- Zoho Mail and Zoho CRM now sign in this way (`signIns` → oauth, no app to set).
