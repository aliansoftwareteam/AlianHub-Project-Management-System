# Progress: Connectors — 7 MCP apps that need a registered OAuth app

## Checklist
- [ ] Google Cloud project with Gmail, Docs, Sheets, Slides, Tasks MCP APIs enabled (install-side, documented)
- [x] Google: Gmail, Google Docs, Google Sheets, Google Slides, Google Tasks
- [x] Zoom removed on the owner's word (2026-12-09); `auth.tokenAuth: 'client_secret_basic'` stays in core as a generic option
- [x] Vercel registers itself; Figma, Gamma and PagerDuty removed on the owner's word (2026-12-07)
- [x] Render moved in from 124
- [x] Provider folders, catalog, i18n, logos
- [x] Setup pages and env docs
- [x] Test lists updated, scoped tests pass
- [x] One manual connection per app (2026-12-09, all 7)

## Last step
Seven providers shipped (Gmail, Google Docs, Sheets, Slides, Tasks, Vercel, Render) with logos; Zoom removed (2026-12-09). Slack's PKCE sign-in and a real connection to each of the 7 apps confirmed live (2026-12-09). Merged into `staging` in PR 1877 (build 11, 2026-12-09).

## Blockers
- Real sign-ins need real Google and Vercel accounts.

## Log

### 2026-12-05
- Task created from `Tasks/active/124-connectors-self-signin-mcp-apps/resources/connectors-list.md` (phase 2 of 3).

### 2026-12-05 (build)
- Moved to active. Work on branch `feat/task-122-124-new-mcp-connectors`, alongside 124's uncommitted work.
- Metadata read 2026-12-05:
  - Google: `https://{gmail,docs,sheets,slides,tasks}mcp.googleapis.com/mcp/v1`, authorization server `accounts.google.com`, no registration. Docs and the tools page say GA. Client must be Web application with "Use this client for an AI-powered agent".
  - Figma: `https://mcp.figma.com/mcp`, authorize `www.figma.com/oauth/mcp`, token `api.figma.com/v1/oauth/token` (basic or post), scope `mcp:connect`. Has a registration endpoint, but Figma admits only approved clients.
  - Vercel: `https://mcp.vercel.com/`, authorize `vercel.com/oauth/authorize`, token `api.vercel.com/login/oauth/token`, no registration endpoint, scopes `openid email offline_access`.
  - Zoom: `https://mcp.zoom.us/mcp/zoom/streamable`, authorize/token on `zoom.us`, token auth `client_secret_basic` only; no DCR or CIMD.
- Decisions:
  - Ids `gmail`, `googledocs`, `googlesheets`, `googleslides`, `googletasks`, `figma`, `vercel` (no underscore, like `wisprflow`, `huggingface`). Env `CONNECTOR_<ID>_CLIENT_ID/_SECRET`.
  - The five Google definitions share `Modules/Connectors/providers/googleWorkspaceMcp.js` (a file, so the registry skips it). One client may serve all five: set the same values per app.
  - Google asks `access_type=offline` + `prompt=consent`, so every sign-in returns a refresh token even when the client is shared.
  - No `revokeUrl` on any of the seven: Google revokes a grant for the whole client (would end the member's other Workspace connections); Figma and Vercel revocation needs the client secret, which `providerApi.revoke` does not send. Setup pages say where members remove access.
  - Scopes kept narrow: Gmail `gmail.readonly` + `gmail.compose`; Docs `documents`; Sheets `spreadsheets`; Slides `presentations`; Tasks `tasks`.
  - Env names added to `INSTANCE_APP` in `Modules/Agents/connectors/flag.js` (the existing place the env doc reads them by name); the boot log also names an app turned on without a client.
  - One setup page for the five Google apps (`docs/connectors/google-workspace.md`), since one Cloud project serves them, plus `figma.md` and `vercel.md`.
  - Categories: Gmail communication; Docs docs; Sheets, Slides, Tasks productivity; Figma design; Vercel development. New product keys: documents, spreadsheets, tasks, designs.
- Not verified against the vendor UIs: the Figma and Vercel app-creation menu names in their setup pages.
- Tests: `tests/connector-mcp-apps.test.js` (TASK_123_APPS in MCP_APPS; not offered until an instance or company app; Google consent URL), `tests/env-doc.test.js`, `tests/connectors-flag.test.js`, `tests/connector-outlook-connection.test.js`, `frontend/tests/unit/connectorsScreen.spec.js`, `connectorTile.spec.js` — all pass. `npm run i18n:check` passes.
- `npm run env:doc:check` reports one problem not from this task: `SESSION_COOKIE_SECURE` (read in the uncommitted `Config/cookies.js` change) has no description; the regenerated `docs/ENV.md` carries it as "Not described yet".
- Manual connections: not tried — needs a Google Cloud client, and Figma/Vercel approval.

### 2026-12-05 (Zoom + live test)
- Owner approved the core change. `auth.tokenAuth` (`client_secret_post` default, or `client_secret_basic`) in `validate.js`; `providerApi.exchange/refresh` send the client as HTTP Basic (RFC 6749 2.3.1, id and secret url-encoded) and leave it out of the form; `agentFetch.callProvider` takes `basic`. Revoke unchanged. A client with no secret keeps the form.
- `providers/zoom`: `https://mcp.zoom.us/mcp/zoom/streamable`, `zoom.us` authorize/token, PKCE, no scope asked (Zoom grants the app's ticked scopes). Env, flag, catalog (communication), i18n, `docs/connectors/zoom.md`, docs tables.
- Tests: Zoom Basic header + no client in form (exchange and refresh), other apps keep the form, unknown `tokenAuth` refused. Scoped run: `connector-mcp-apps`, `connector-registry`, `connector-mcp-sign-in`, `connectors-flag`, `env-doc` 89 pass; egress/MCP/tools suites 412 pass; `conventions/agent-egress-callers` 116 pass.
- Another session is editing the same core files in this checkout (task 126: `auth.none`, token-only, URL vars in `validate.js`, `registry.js`, `providerApi.js`). Both sets of edits coexist; tests above ran on the combined tree.
- Live test (local, API on 4000 restarted with the 8 ids in `.env` `CONNECTORS`):
  - Boot log names all 8 as having no instance app.
  - Connectors tab: all 8 listed with category and line; without an app each shows "needs an app … Set up".
  - Workspace tab: set test company apps for zoom, gmail, googletasks, figma, vercel → each card turns to Connect; `POST /connect` builds the right authorize URL (Google: `access_type=offline`, `prompt=consent`, `openid email` + product scope; Figma `mcp:connect`; Vercel `openid email offline_access`; Zoom no scope; all PKCE S256, callback `<APIURL>/api/v1/connector-oauth/<id>/callback`). Gmail without an app answers `provider_off`. Test apps removed afterwards.
  - Unauthenticated MCP `initialize`: Google's five answer 200; Figma, Vercel, Zoom answer 401 with `WWW-Authenticate` naming their metadata — URLs are live.
  - Not done: a real sign-in and token exchange (needs a real Google client and Figma/Vercel approval / a Zoom app).
- Found:
  1. Workspace tab said "No app set — this connector cannot be used until one is" for apps that register themselves (Ahrefs, Amplitude, …), even connected ones: `CompanyApps.vue` `source()` ignored `auth.registration: 'dynamic'`. Fixed at the owner's request (below).
  2. Gmail asks only `gmail.readonly` + `gmail.compose`, so the server's label, filter, trash and spam tools will be listed but answer insufficient scope. Deliberate narrowing; widen to `gmail.modify` if those tools are wanted.
  3. Zoom and Vercel accounts are named by id-token or not at all (Zoom: `member`), so a reconnect to a different Zoom account cannot be told apart.
  4. `npm run env:doc:check` fails on `SESSION_COOKIE_SECURE` (uncommitted `Config/cookies.js`), not this task.

### 2026-12-05 (Gamma moved in from 124)
- Live test in 124 showed `auth.gamma.app/oauth/register` answers `invalid_redirect_uri` for `localhost`, `127.0.0.1` and any `https` host: Gamma signs up only clients it allowlisted. Owner chose to move Gamma here.
- `providers/gamma`: `registration` and `registrationUrl` removed; same URL, endpoints, PKCE and scopes (`generate`, `gamma:read`).
- `flag.js` `INSTANCE_APP`/`APP_NAME`: `gamma` → `CONNECTOR_GAMMA_CLIENT_ID/_SECRET`; `scripts/env-doc.meta.json` described; `.env.example` and `docs/ENV.md` regenerated.
- Docs: new `docs/connectors/gamma.md`; `docs/connectors/mcp-apps.md` and `docs-site/admin/connectors.md` move Gamma to the registered-app rows.
- `tests/connector-mcp-apps.test.js`: `gamma` moved from `TASK_122_APPS` to `TASK_123_APPS`.
- Not verified: whether Gamma has a self-serve way to get a client; `gamma.md` says to ask Gamma.

### 2026-12-05 (fix: self-registering apps on the Workspace tab)
- `Modules/Connectors/controller.js` `appCatalog` sends `selfRegisters` (`auth.registration === 'dynamic'`); `CompanyApps.vue` shows the new `Connectors.conn.source_self` ("No app needed — …") for those when no company or instance app is set. Backfilled.
- `frontend/tests/unit/companyApps.spec.js`: a self-registering app shows `source_self`, one that is not shows `source_none` — 8 pass. No backend unit test: `getApps` needs the permission guard and DB mocked; checked live instead.
- Live on port 4000 (restarted, now run from another session): catalog carries `selfRegisters` (ahrefs, canva, notion true; gmail, hubspot, zoom false); the Workspace tab shows "No app needed" for Ahrefs and Notion and "No app set" for Gmail and Zoom.
- Still not covered: a provider offered through the hosted sign-in service (`CONNECTOR_SIGNIN_PROVIDERS`) also shows "No app set" on this tab.

### 2026-12-07 (PagerDuty and Render moved in from 124)
- Check of the Customize screen against the plan found PagerDuty and Render built nowhere: 124 said "moved to 125" but this task never took them. Owner said to build them here.
- Metadata read 2026-12-07:
  - PagerDuty: `https://mcp.pagerduty.com/mcp`, authorization server `app.pagerduty.com/global/oauth/anonymous`, authorize/token `app.pagerduty.com/global/oauth/{authorize,token}`, PKCE S256, token auth post/basic/none, no registration endpoint. Docs: "PagerDuty does not currently support Dynamic Client Registration"; register an OAuth app, or CIMD for listed clients. EU server `mcp.eu.pagerduty.com` not covered.
  - Render: `https://mcp.render.com/mcp`, authorization server `api.render.com`, token auth `none` only, no registration endpoint. Docs give OAuth only to Render's own plugins and document `Authorization: Bearer <API key>` for other tools.
- `providers/pagerduty`: registered app (`CONNECTOR_PAGERDUTY_CLIENT_*` in `flag.js`, env doc), product `incidents` with Classic User OAuth `read` and `write`; no revokeUrl (confidential client).
- `providers/render`: `auth.personalToken` (task 126's token-only path), product `services`; `render_token_help` says where to make a key.
- Catalog: both development. i18n: provider names, `product_incidents`, `product_services`, `_about`, `_line`, `render_token_help`; backfilled. Logos `logos:pagerduty-icon` (CC0), `thesvg:render` (MIT).
- Docs: `docs/connectors/pagerduty.md`; rows in `mcp-apps.md`, admin and user guide.
- Tests: `pagerduty` in `TASK_123_APPS`; `TASK_123_KEY_ONLY = ['render']` signs in by token only; tile spec `CATALOG`.
- Not verified: PagerDuty's App Registration menu names and whether its MCP tools accept Classic `read`/`write` rather than scoped OAuth; a real Render key.

### 2026-12-07 (which app-needing connectors can sign up by themselves)
- Probed the sign-in metadata of every connector that needs a client id/secret (18; Datadog, n8n, Render take a key and are left out).
  - No registration, no CIMD: Google (REST) and the five Workspace MCP apps, Zoom, HubSpot, GitHub, Azure DevOps, Outlook, Slack (`mcp.slack.com` too).
  - Figma: registration endpoint answers 403 Forbidden.
  - Dropbox: a real public-client sign-up (localhost redirect) answered 403 `registration_not_supported` — "Only pre-registered MCP trusted partners are allowed". Stays an app.
  - Gamma: the other session saw its registration refuse redirect addresses Gamma has not allowlisted. Stays an app.
  - PagerDuty: CIMD only (`client_id_metadata_document_supported`), no registration. AlianHub's connector client does not do CIMD yet.
  - Vercel: a real public-client sign-up with `http://localhost:4000/api/v1/connector-oauth/vercel/callback` answered 201 (client `cl_Wbdt…`, left at Vercel). Its authorize page loads for that client. An https production redirect was not tried (a second sign-up was refused by the tool permission), nor a full sign-in.
- Owner asked to make the ones that can connect by URL do so without setup → Vercel only:
  - `providers/vercel`: `registration: 'dynamic'`, `registrationUrl: https://api.vercel.com/login/oauth/register`, public client + PKCE. An instance or company app still wins (`apps.resolveApp` order).
  - `flag.js`: no "has no instance app" boot note for a provider that registers itself.
  - Tests: vercel in `SELF_REGISTERING`; left out of the "not offered until an app" loop; new test that it registers as a public client at Vercel's endpoint. `connector-mcp-apps`, `connectors-flag`, `connector-registry`, `env-doc`: 77 pass.
  - Env descriptions (now optional), `docs/connectors/vercel.md`, `mcp-apps.md`, docs-site admin table updated; env docs regenerated.
- Not verified live: the API on port 4000 belongs to another chat's server and was not answering; the Connect click was not made, since it would register another client at Vercel.

### 2026-12-07 (CIMD: PagerDuty with no app)
- Owner approved adding Client ID Metadata Document support to the connector client.
- PagerDuty's CIMD authorization server is `https://app.pagerduty.com/global/oauth/anonymous` (metadata at `/.well-known/oauth-authorization-server/global/oauth/anonymous`); same authorize/token endpoints as the definition, `token_endpoint_auth_methods` include `none`.
- Core:
  - `callbacks.js`: `CLIENT_METADATA_PATH` (`/api/v1/connector-oauth/client-metadata.json`), `clientMetadataUrl()`, `clientMetadataUsable()` (APIURL on https).
  - `clientMetadata.js` (new): the document — `client_id` = its own address, `client_name` AlianHub, `client_uri`, `redirect_uris` = the callback of every provider with `registration: 'metadata_document'`, `authorization_code` + `refresh_token`, `token_endpoint_auth_method: none`. Served without a session, behind the callback limiter, `Cache-Control: public, max-age=3600`; 404 while APIURL is not https.
  - `validate.js`: `auth.registration` may be `metadata_document` (needs PKCE S256, takes no `registrationUrl` / `registrationAuth`).
  - `registry.js`: `signsUpItself(id)` — dynamic registration, or a document while APIURL is https; used by `signIns`, the Workspace catalog (`selfRegisters`) and the boot note in `flag.js`.
  - `apps.resolveApp`: after company, hosted and instance apps, a document provider gets `{ source: 'metadata_document', clientId: <document URL>, clientSecret: '' }`; on http it answers NOT_FOUND naming the https need. `connection.js` records it as `self_register`.
- `providers/pagerduty`: `registration: 'metadata_document'`; instance or company app still wins.
- Tests: `connector-mcp-apps` (offered only on https; document content; serve 404 on http / 200 JSON on https; token exchange sends the document URL as `client_id`, no secret, no Basic; a document sign-in with a registration address refused), `connector-mcp-sign-in` message updated. 13 connector/egress suites: 485 pass.
- Env descriptions (now optional), `docs/connectors/pagerduty.md`, `mcp-apps.md`, docs-site admin table updated; env docs regenerated.
- Checked: the routes mounted in a throwaway express app with APIURL https answer the document (200, `application/json`, cache header) and PagerDuty's sign-ins are `["oauth"]`.
- Not checked: PagerDuty fetching the document and a full sign-in — needs AlianHub on a public https address. The local API on 4000 (another chat's server) predates the edit and was not restarted.

### 2026-12-07 (connectors removed on the owner's word)
- Removed from backend, frontend, i18n (all locales and pending files), env docs, docs and tests: Figma, Gamma, PagerDuty, Azure DevOps, Datadog and the built Outlook connector (its tools, tests and `fakeMicrosoft` fixture too).
- The Client ID Metadata Document support stays in core with no provider using it; its tests now use a stand-in definition built from Vercel's.
- Not run: tests and checks (owner said not to). Database rows for the removed providers (a Figma company app, pending connections) left as they are.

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

### 2026-12-09 (Zoom removed)
- Removed on the owner's word: `providers/zoom`, its logo and credit, `flag.js` instance app, catalog category and the meetings group, the `provider_zoom`, `zoom_about` and `zoom_line` keys in every locale and pending file, `CONNECTOR_ZOOM_*` in `.env.example`, `docs/ENV.md` and `scripts/env-doc.meta.json`, `docs/connectors/zoom.md` and the docs rows. Zoom never reached staging, so no migration.
- `auth.tokenAuth: 'client_secret_basic'` stays: `connector-mcp-apps.test.js` now checks it on a test definition.

### 2026-12-09 (live Slack sign-in)
- The owner connected Slack with PKCE on the local dev server (API 4000, web 8080) to a real Slack workspace: the sign-in window, the token exchange (with `client_secret`) and the hand-back all worked, and Your connectors lists Slack as a built-in connector with the workspace name.
- The owner then connected all 7 apps with real accounts: Gmail, Google Docs, Google Sheets, Google Slides, Google Tasks, Vercel and Render. Your connectors lists each as a built-in connector, none needing attention.

### 2026-12-09 (merged)
- PR 1877 merged into `staging` as build 11 (`15.0.0-beta.11`), merge commit `511263de2`. All 7 apps and the live Slack PKCE sign-in are confirmed.
