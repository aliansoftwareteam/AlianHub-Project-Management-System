# Progress: Connectors — role-based connect permission set by the admin

## Checklist
- [x] PRD written in `task.md` (2026-11-30)
- [x] Open questions answered by the user (2026-11-30); go-ahead given
- [x] Storage and routes (`connector_role_policies`, `connector_connect_requests`): `Modules/Connectors/connectPolicy.js`, 7 admin/member routes
- [x] Server checks on connect (`start`, `setProducts`, `complete`, `saveToken`) and on every call (`findUsable` → `role_blocked` / `approval_needed`); a connection made while allowed is recorded as approved; migration `090-connector-connect-approvals`
- [x] Admin control (`ConnectPolicy.vue`, `ConnectPolicyPeople.vue`) on each custom app's row and in Security & Permissions: By role and By person, with approve/decline of waiting requests
- [x] Member screens: Request to connect / Request sent / Not allowed on the Connectors tab and the custom apps card; Inbox notices to admins and to the person
- [x] i18n keys (`Connectors.policy`, Inbox, audit words) backfilled; `i18n:check` and `style:check` pass
- [x] New `tests/connector-role-policy.test.js` (13 passing)
- [x] Old tests updated at the user's go-ahead: `connector-custom-servers` mocks the connect policy to allow (its own tests are in `connector-role-policy`); `connector-lifecycle` lists the 7 new routes and their agent guards. `CustomServers.vue` no longer needs a store to render (the screen spec mounts it without one)
- [x] Passing: role-policy 13, custom-servers 46, lifecycle 31, tool-permissions 21, live-tools 24, available 19, mcp 27, agent-ticks-mcp 3, ask-connectors 35, write-approvals 38, agent-connector-ticks-api 15; frontend connectorsScreen + aiInboxConnectorWrite 42

## Last step

Built and tested 2026-11-30. Not committed; not checked in a running app.

## Blockers

None.

## Log

### 2026-11-30
- Task created from task 2 of `CONNECTOR_MODULE_FEATURE.md`. The user asked to focus first on where the admin sets, per role, who may connect a custom MCP server.
- The user answered the 5 questions (Member and Guest only; custom apps default to Needs approval; approval kept for good; app connect only, no tool caps; both the Custom apps card and Security & Permissions).
- The user added a per-person setting: the admin sees every member and can set one person's own setting, which wins over the role's (decision 7).
- Changed (2026-11-30): only Admins are unlimited and only Admins change the settings; Owner gets a role column and is held to the setting (decisions 1 and 8).

- Found while building: a Guest has no connection seat today (`hasSeat` and `personOrRefuse` refuse guests), so the Guest column is stored and shown but changes nothing until guests may connect.

### 2026-11-30 — live test (dev app on localhost:8080, shared Atlas cluster)
- Owner (company …476e): the custom apps card shows no "Who can connect", as decision 8 says; the API answers `allowed` per app.
- Admin (company …558d): Security & Permissions shows **Who can connect apps** with By role (Owner / Member / Guest for the 6 built-in apps) and By person (9 people, admins locked, Owner and Members with the 4-way select). This company has no custom apps, so the custom app rows could not be tried here.
- Blocker: saving a setting fails with 500 (`MongoServerError`), and migration 090 fails at boot. The cluster holds 501 collections, over the Atlas free-tier limit of 500, so the two new collections (`connector_role_policies`, `connector_connect_requests`) cannot be created. Nothing was saved.
- Effect meanwhile: an Owner already connected to a custom app is refused (`approval_needed`) because migration 090 could not record their approval.
- Changed at the user's choice: policies and requests now live in one document (`name: connector_connect_policy`) of each company's existing `settings` collection, as entries of its `settings` array; the two new collections and their indexes are gone. Migration 090 writes there too. Tests: role-policy 14, custom-servers 46, lifecycle 31, tool-permissions 21 passing.
- Live retry: the same save run from a script against the `.env` database works (and was put back to Default), but the dev API of the other session still answers 500 with an empty `MongoServerError`, on the same Atlas cluster. Not explained yet; the old migration 090 also already ran there (07:38), so the new 090 will not run on that database.
- `connectorsController.failed` now logs a database error's `codeName` and code (no message).
- Cause of the live 500s found: the API on port 4000 was a stale process started 08:01 UTC; every nodemon reload after it crashed with `EADDRINUSE` (15 times in the log), so the app kept running the code from before the `settings` change. At the user's go-ahead the stale process was stopped; port 4000 now runs code from 08:54 UTC.
- Live, as Admin: saving Guest on Canva to Block works and survives a reload (put back to Default afterwards); By person saved Always allow for one member and put back to Use role setting. Not tried live: a member's request and its approval (needs a member sign-in and an app set to Needs approval), and a custom app (the admin's company has none).
- Live, as a Member (akku, company …558d) with Notion set to Needs approval for them: the Notion card shows **Request to connect** and no "Who can connect"; sending it turns the card to **Request sent**; the server holds the request as pending; `POST /connectors/notion/connect` straight to the API answers 403 `approval_needed`.
- Test settings to put back afterwards: Deepa Nair and akku, Notion, own setting Needs approval.
- Live: a member's request reached the admin, the admin approved it, and the member's Connect then passed the role check. Canva's connect still fails with 500 `AtlasError 8000`: Canva signs itself up, which writes `connector_registrations`, a collection this company does not have yet, and the cluster holds 501 collections (Atlas free tier: 500). Not a task 116 fault; it needs room on the cluster.
- Fixed while live testing: notices now carry `from` (the Inbox refused them without a sender), and the Inbox returns the connect notices' `changeData` (name and request id), so the admin's Inbox shows "<member> asks to connect <app>" with Approve / Decline.
- Added at the user's request: an **Add custom apps** entry in Who can connect apps (first in the list), set per role and per person by an admin: Always allow, Needs approval or Block. With no setting yet, the "Add custom apps" row of Security & Permissions decides as before; once set, the new setting decides. Needs approval: the new custom app is stored with `awaitingApproval`, offered to nobody, and the admins get an Inbox notice with Approve / Decline (`PUT /connectors/servers/:id/approval`, admin only); approved, it is offered; declined, it is removed; the adder is told either way. The custom app card shows "Waiting for an admin's approval" and the admin's Approve / Decline.
- Tests run for it: custom-servers 50, role-policy 16, lifecycle 34, inbox-rows-open-rule 19, frontend inbox notice spec 8. `frontend/tests/unit/connectorsScreen.spec.js` now has 27 tests (was 34) from a change not made in this session.
- The user stopped further testing for now (2026-11-30): they will say what to test next.

### 2026-12-01
- The user changed decision 2: a custom app with no setting is now **Always allow**, so one approval (adding the app) is enough. An admin can still set Needs approval or Block for an app, per role or person. Not tested.

- 2026-12-01, the user's rule: someone blocked from **Add custom apps** (any non-admin) sees no Custom apps card, cannot connect or use a custom app, and their custom app connections are ended when an admin saves the block. The apps themselves stay. Not tested.

- 2026-12-01, the user's change: **Add custom apps** has three settings only, and with nothing set it is **Needs approval** for Owner, Member and Guest. The Security & Permissions "Add custom apps" row no longer decides it. Not tested.

### 2026-12-01 — test round (scoped tests and live, as Admin in company …558d)
- Tests: role-policy 16, custom-servers 51, lifecycle 34, inbox-rows-open-rule 19, tool-permissions 23, live-tools 24, write-approvals 38; frontend connectorsScreen 27, customServers 6, inboxConnectRequestNotice 9, aiInboxConnectorWrite 8. All pass.
- Fixed: `chatGrants.endFor` matched a grant with an array-path filter that the test store does not read; it now uses `$elemMatch`. 8 custom-servers tests still asked for the rules before the Add custom apps entry and the open tool list; they now ask for the current ones.
- Live: By role saved Member on Canva to Needs approval and it survived a reload (put back to Default). By person listed 10 people with admins locked; Block for akku on Add custom apps saved and survived a reload (put back to Use role setting). The custom app row's "Who can connect" opens the same settings for that app alone.
- Fixed: the saved message for the Add custom apps row used the server's English name, and a saved message stayed on screen after switching between By role and By person.
- Not tried live: a member's request with Approve or Decline, and adding a custom app as a member (both need a member sign-in).
- Member flow, live (akku signs in, the admin decides from another browser): a member's new custom app (Linear test) shows "Waiting for an admin's approval" with no Connect; approved, it offers Connect and akku's Inbox says it was approved; a second one (Sentry decline test) declined is removed from akku's list. Approving the same app twice is refused with 409.
- Fixed: the add dialog told a member "members can connect their accounts now" for an app still waiting; it now says an admin is asked to approve it. By person could show the last app's people under a newly picked app when the earlier answer came late; it now shows only the picked app's list.
- Not finished live: GitHub set to Needs approval for akku did not reach the server (an akku entry for Add custom apps was saved instead, likely picked before GitHub), so a connect request and its Inbox approval were not tried this round. Test entries to put back: akku's Add custom apps entry.

### 2026-12-05 — released
- Merged into `staging` in PR #1858 (build 14.47.0-beta.11) and released in v14.47.0. The flows listed above as not tried or not finished live are still untried.
