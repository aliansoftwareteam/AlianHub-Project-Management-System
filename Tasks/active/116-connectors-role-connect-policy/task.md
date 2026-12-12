---
id: 116
title: Connectors — role-based connect permission set by the admin (custom MCP servers first)
status: active
priority: high
depends_on: [115]
created: 2026-11-30
---

# 116 — Connectors — role-based connect permission set by the admin

Task 2 of `CONNECTOR_MODULE_FEATURE.md`.

## Goal

An admin decides, for each role other than Admin and each app, whether people with that role may connect it:
**Always allow**, **Needs approval** or **Block**. The first and main place is the workspace's **custom MCP servers**
(custom apps); built-in apps use the same setting.

## Decisions (2026-11-30, with the user)
1. **Roles**: the setting is for **Owner**, **Member** and **Guest**. Only **Admins** are never limited (changed
   2026-11-30: an Owner connects a custom MCP server only as the admin's setting allows).
2. **Default**: a custom app with no setting is **Needs approval**; a built-in app with no setting is **Always allow** (as today).
3. **Approval** is kept for good: once an admin approves a person for an app, they need no new approval later,
   whatever the setting becomes. Block still stops them while it is set.
4. **Tool levels**: the admin decides only who may connect an app. Task 115's per-tool levels stay the member's own.
5. **Where**: both places: the **Custom apps** card, and a new **Who can connect apps** section in **Security & Permissions**.
6. People already connected to a custom app when this ships keep working: a migration records an approval for each
   existing custom app connection, so the new Needs approval default does not cut them off.
7. **Per person** (user's addition, 2026-11-30): the admin sees every member of the workspace and can give one person
   their own setting for an app: **Use role setting** (default), Always allow, Needs approval or Block. A person's own
   setting wins over their role's. Admins are listed but locked, since nothing limits them; Owners can be set.
8. **Who sets it**: only **Admins** see and change these settings. An Owner cannot, so an Owner cannot lift their own
   limit. (The existing Security & Permissions rows keep their own rules.)

## What exists today (from the code)

- Security & Permissions has two on/off rows per role: **Connect apps for AI** (`artificial_intelligence.ai_connectors`,
  checked by `connectsApps` in `connectorsController.js`) and **Add custom apps** (`ai_custom_apps`, `customController.js`).
- Nothing is set per app: a member who may connect apps may connect every custom app the workspace added.
- Owners and admins hold every AI row (`Config/aiRights.js`). Roles are Owner (1), Admin (2), Member (3), Guest (0).

## Scope

### The setting
- Stored per company and per app in a new collection `connector_role_policies`, one row per role or per person:
  `{ companyId, provider, roleType | userId, setting: 'allow' | 'approval' | 'block', setBy, setAt }`.
  `provider` is a catalog id or a custom server's `custom_<id>`; `roleType` is Owner (1), Member (3) or Guest (0).
- The setting that applies to a person, in order: their own row (decision 7), else their role's row, else the default
  (decision 2). One function (`connectPolicy.settingFor`) answers it for every check and screen.
- Only admins set it (decision 8); an owner, a member, an agent or an API token is refused (`agentsRefused`). Every
  change is audited (`connector.role_policy_changed`) and a socket event is emitted.
- Admins are never limited by it. Owners are, like any other role (decision 1).

### Where the admin sets it (main focus)
- **Custom apps card** (`CustomServers.vue`, Workspace tab): each custom app gets a **Who can connect** control with a
  select for Owner, Member and Guest: Always allow, Needs approval, Block. Only an admin sees it.
- **Security & Permissions** (`SecurityPermissions.vue`): a new **Who can connect apps** section under the matrix. One
  row per app (custom apps first, then built-in apps), a column for Owner, Member and Guest, each the same select.
  Only an admin sees the section.
  It saves through the role-policy route, not the rules matrix, so the existing rows are untouched.
- **People** (decision 7), in both places: for a chosen app, a list of every workspace member with name, role, whether
  they are connected or have a request waiting, and a select: Use role setting, Always allow, Needs approval, Block.
  Search by name and a filter by role. On the Custom apps card it opens from each app; in Security & Permissions the
  section has two tabs, **By role** and **By person**.
- Both places show the same stored value; a change in one is seen in the other.
- Routes (admins only):
  - `GET /api/v2/connectors/role-policies`: every app's setting per role.
  - `PUT /api/v2/connectors/role-policies/:provider` with `{ roleType, setting }`.
  - `GET /api/v2/connectors/role-policies/:provider/people`: every member with their own setting, the one that applies,
    and their connection and request state.
  - `PUT /api/v2/connectors/role-policies/:provider/people/:userId` with `{ setting }`, or `{ setting: null }` for Use role setting.

### What each setting does
- **Always allow**: the person connects and uses the app straight away, as today.
- **Needs approval**: Connect becomes **Request to connect**. A request (new collection `connector_connect_requests`,
  `{ companyId, userId, provider, status: pending | approved | declined, decidedBy, decidedAt }`) reaches the admins
  in the Inbox. An admin approves or declines it. After approval the person can connect, now and later (decision 3);
  after a decline they are told and may ask again.
- Routes: `POST /api/v2/connectors/:provider/connect-request` (the person), `GET /api/v2/connectors/connect-requests`
  and `PUT /api/v2/connectors/connect-requests/:id` with `{ decision: 'approve' | 'decline' }` (admins).
- **Block**: the app shows **Not allowed for your role** and cannot be connected.

### Server checks, not only the screen
- Checked on connect (`start`, `complete`, `saveToken`, `setProducts` in `connection.js`) and on every tool call
  (`findUsable`, so `toolRunner`, the lookup `available.js`, Ask and agents all see it).
- Setting a role to **Block** stops that role's existing connections from being used (`role_blocked`). The
  connections are kept, so setting it back restores them.
- Moving a role from Needs approval to Always allow needs no new request; back to Needs approval keeps approved people.
- A Guest still needs the existing **Connect apps for AI** row; this setting only narrows what that row allows.
- Every request, approval and decline is audited.

### Screens for the member
- The Connectors tab and the custom apps list show **Request to connect**, **Request sent**, or **Not allowed for
  your role** instead of Connect, as the setting says.

## Out of scope
- Capping task 115's per-tool levels by role (decision 4).
- Custom roles beyond Owner, Member and Guest (decision 1).
- Approvals that expire (decision 3).
- Ask which app (task 3) and the connector tools page (task 4).
- Changing the existing Security & Permissions rows; they stay as the first gate.

## Acceptance criteria
- [ ] An admin sets Always allow / Needs approval / Block for Owner, Member and Guest on each custom app and built-in app, from the Custom apps card and from Security & Permissions; an owner, a member, an agent and a token cannot
- [ ] A custom app with no setting asks for approval; a built-in app with no setting is allowed; people connected before this keep working
- [ ] The admin sees every member for an app and can give one person their own setting, which wins over the role's; Use role setting removes it; admins are locked, owners can be set
- [ ] A blocked role cannot connect, also through the API, and its existing connections stop working
- [ ] A Needs-approval role sends a connect request that reaches the admins, who approve or decline it; an approval is kept for good
- [ ] Admins are never limited; an Owner is held to the setting like any role
- [ ] Every change, request and decision is audited
- [ ] `npm run i18n:check` and `npm run style:check` pass; tests cover the three settings, the API refusal and the request flow
