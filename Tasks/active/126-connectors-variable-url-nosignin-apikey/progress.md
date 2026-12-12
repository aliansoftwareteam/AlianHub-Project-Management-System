# Progress: Connectors — URL per connection, no sign-in and API keys, plus 9 MCP apps

## Checklist
- [x] Core: URL variables per connection, with strict egress (`Modules/Connectors/endpoint.js`)
- [x] Core: no-sign-in providers (`auth: { none: true }`, `connection.connectOpen`)
- [x] Core: API-key providers (`auth: { personalToken: true }` with no sign-in address; checked by one tool listing)
- [x] URL variable apps: Zoho Mail, Zoho CRM, n8n (Cloud)
- [x] Azure DevOps and Datadog removed on the owner's word (2026-12-07)
- [ ] URL variable apps: Microsoft 365 — deferred, see Decisions
- [x] Fixed-URL apps that register themselves: Zapier, Make, Exa, Firecrawl
- [x] No-sign-in apps: Microsoft Learn, Context7
- [ ] API-key app: Razorpay — deferred, see Decisions
- [x] Logos, catalog, i18n, docs
- [x] Tests for the core paths and test lists; scoped tests pass
- [ ] One manual connection per app (see Live test): 8 of 9 done 2026-12-09; n8n not tested yet

## Last step
Core, 9 provider folders, connect dialog, tests and docs done; Azure DevOps and Datadog removed (2026-12-07); Zoho signs in through its server's own metadata (`auth.discover`). Live test at module level passed; on 2026-12-09 the dev server on 4000/8080 offered the 126 apps on the Connectors page (n8n under Automation platforms). 8 of 9 apps connected with real accounts the same day; n8n remains (see Blockers).

## Blockers
- A real n8n Cloud account is needed to test n8n.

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

### 2026-12-07 (connectors removed on the owner's word)
- Azure DevOps and Datadog removed from backend, frontend, i18n, env docs, docs and tests (with Figma, Gamma, PagerDuty and Outlook in 125). 9 provider folders ship.

### 2026-12-08 (review of PR 1877, first rounds)
- Slack signs in with PKCE (`pkce: 'S256'`): a Slack app with PKCE on treats a localhost redirect as a desktop one and refuses it without a challenge. The attempt records whether a challenge was sent, so an attempt begun before the change still completes.
- Your connectors: the tab shows the first few connections and **Show all** opens `YourConnectorsPage` (search, Built-in/Custom, Created by you, Needs attention first); each row has a ⋯ menu with Refresh tools list, Disconnect and, for a custom app, Remove.
- A provider's sign-in opens in a small window (`consentPopup.js`), handed back over a BroadcastChannel; a blocked window falls back to the whole page.
- Company OAuth apps: the client secret is write-only. Saving the same client id with no secret keeps the saved one; a new client id needs its secret.
- Migration `091-retire-outlook-connector`: retires Outlook tokens, closes Outlook connections, deletes the company Outlook app, audits each.
- The Client ID Metadata Document support (`clientMetadata.js`) was taken out of this PR with PagerDuty, its only user.

### 2026-12-09 (review of PR 1877, harmit001)
- An attempt at a pasted address (Zoho) retires the address it kept when it is cancelled at the provider, refused before the exchange, closed with the member, or disconnected while pending (`connection.js` `dropAttempt`, `close` parks it). `tests/connector-discovered-signin.test.js` covers each, a full sign-in, a reconnect to another account, shared-address reuse and a broken sibling, and a no-refresh grant that expires.
- Listing a shared address checks the sibling's stored address with `store.describe`, never decrypting it, and skips a sibling that is not connected.
- Your connectors page: guest and connectors-off messages as on the tab; heading focused on open; Escape in its menus and the end of a Disconnect/Remove give focus back; the notice is held by the parent so it survives the last row going. The menus are plain buttons (no `role="menu"`).
- The sign-in window waits a second for the opener to acknowledge; with no opener it keeps the answer and mounts the app to finish the sign-in itself.
- The "and N more" line uses `Intl.ListFormat` in the current locale and a plural key.
- Docs: user guide (Show all, ⋯ menu, popup, missing apps, write-only secret), admin guide (missing apps, Slack PKCE, Outlook upgrade note, write-only secret), Slack, Google (`prompt=consent`) and MCP apps pages.
- Branch and test names keep the old task numbers (122–124); the tasks were renumbered to 124–126 after the branch was cut.
- Not done here: real connections per app and a live Slack PKCE sign-in (owner, with real accounts).

### 2026-12-09 (real connections)
- The owner connected 8 of the 9 apps with real accounts on the local dev server (API 4000, web 8080): Microsoft Learn and Context7 (no sign-in), Zapier, Make, Exa, Firecrawl, and Zoho Mail and Zoho CRM (pasted address, then Zoho's sign-in). Your connectors lists each as a built-in connector, none needing attention.
- Not tested yet: n8n.

### 2026-12-09 (merged)
- PR 1877 merged into `staging` as build 11 (`15.0.0-beta.11`), merge commit `511263de2`. The task stays active until n8n is connected.
