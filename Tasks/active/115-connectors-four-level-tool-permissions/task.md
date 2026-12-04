---
id: 115
title: Connectors — 4-level tool permission and live tool list
status: active
priority: high
depends_on: []
created: 2026-11-28
---

# 115 — Connectors — 4-level tool permission and live tool list

Task 1 of `CONNECTOR_MODULE_FEATURE.md`.

## Goal

The owner of a connection decides, for every tool, how the AI may use it, at one of four levels. A built-in MCP app's tools come live from its server for that connection, so no maintainer has to pin a tool first.

## Decisions (2026-11-28)

1. Built on `staging` from scratch. Branch `feat/task-110-connector-tool-permissions` is a reference only: nothing is merged or cherry-picked from it. Its design (tasks 109, 110, 111 there) is reused where it fits.
2. Level names as in the feature doc: **Always allow**, **Allow for this chat**, **Needs approval**, **Blocked**. Stored as `allow`, `chat`, `approval`, `blocked`.
3. Default: reads **Always allow**, writes **Needs approval**. A live tool is a read when its server marks it `readOnlyHint: true`; with no hint it is a write.
4. The owner says yes on the existing approval card in Inbox. The Ask answer says the change or read is waiting there.
5. A "chat" is one Ask thread (`threadId`). An agent run and the person's own MCP client have no chat, so **Allow for this chat** acts as **Needs approval** there.

## Decisions (2026-11-30): a Blocked tool in AI chat

A live test on 2026-11-28 showed that a hidden Blocked tool makes the AI silently use another one (`notion-update-page` Blocked, so it filed `notion-create-suggested-edit`). This replaces "the model is never offered it" for Ask only:

6. Ask offers a Blocked tool to the model, marked blocked, and tells it not to get around a blocked tool with another one. A picked Blocked tool is never called: the chat says "<tool> of <app> is blocked" and shows the tool's 4-level control below it.
7. Choosing Always allow, Allow for this chat or Needs approval there saves the level and asks the same question again in the same chat.
8. **Allow for this chat** chosen in the chat counts as approval for that chat: the grant is stored for the thread at once, so the tool runs without a card. A new chat still asks first.

## Scope

### Live tool list (built-in MCP apps: Notion, GitHub, Canva, Dropbox, HubSpot, Supabase, Upwork, WisprFlow)
- A connection's tools are listed from its server with the connection's own token (`mcpClient.listTools`) when they are needed. No cache. Apps are listed in parallel, each with a timeout.
- The placeholder `providers/<id>/tools.js` of each MCP app goes. A provider keeps sign-in, scopes, egress hosts and default caps per kind.
- Each tool's state is stored per connection (new collection `connector_connection_tools`): server tool name, read or write, shape last looked at, changed, gone, permission.
- Tool keys stay stable: `<provider>.<server tool name>`.
- A tool whose shape differs from the one last looked at is marked **changed** and still works in Ask; agents skip it. The owner gets one notice per change and clears it with **Looked at**.
- A tool the server stopped listing is marked gone, not deleted.
- An unreachable server gives the status `unreachable`, never "no tools" or "not connected".
- Only apps the person has connected, and that are switched on for this instance (`CONNECTORS`), appear.
- The maintainer review of built-in MCP tools retires: `toolReviews.js`, the `/admin/tools` routes, `ConnectorToolReviews.vue`, `mcpTools.js`, `scripts/connector-tool-shapes.js` and `CONNECTOR_REVIEW_TOKEN`. Custom servers keep their own review (`customReview.js` takes what it used from `toolReviews.js`).

### One tool lookup for AI
- `Modules/Connectors/available.js`: `available({ companyId, userId, kind, provider, purpose })` returns each app's status and its usable tools after permissions.
- Ask (`Modules/AI/askConnectors.js`) and agents (`Modules/Agents/agentConnectors.js`) get their tools only from it.
- A **Blocked** tool is never in `tools`. For Ask, each app also returns its Blocked tools apart (`blocked`); agents get none.

### A Blocked tool in AI chat (decisions 6–8)
- `askConnectors.js`: the picker sees Blocked tools marked `"blocked": true`; a picked one becomes a `blocked` entry of the step (`provider`, `app`, `tool`, `label`, `kind`, `connectionId`), never a call. The answer is told it is Blocked and nothing was done with it.
- `askStream.js`: an answer whose only connector result is a blocked tool keeps its chat, like a waiting card; empty code `connector_blocked`.
- `PUT /connections/:id/tools/:key` takes an optional `threadId` with `permission: "chat"` and stores the grant for that thread, only when the thread is the caller's own.
- `AskConnectorNotes.vue`: a blocked row with the 4-level select under it; a non-Blocked choice saves and asks the turn's question again in the same chat (`AskPage.vue`). An old turn opened from history shows no control.

### 4-level permission
- REST apps (Google, Slack, Outlook) keep each choice on the connection as `toolPermissions: [{ key, permission }]`; a tool with no entry has the default. MCP tools keep it on their `connector_connection_tools` row.
- Only the connection's owner changes it. Another member gets 404, an API token 403, an agent is refused (`agentsRefused`). The change is audited and a socket event is emitted.
- Enforced in `toolRunner.js`, which every call passes:
  - **Blocked**: every call is refused (`tool_blocked`).
  - **Needs approval**: a direct call is refused with `needs_approval`, so it is filed as a proposal and runs once its owner approves the card. Holds for reads too (a generic card when the tool has none).
  - **Allow for this chat**: the first call in an Ask thread is filed as a proposal that carries the `threadId`. When the owner approves it, a grant `{ connectionId, tool, threadId }` is stored and later calls of that tool in the same thread run directly. Changing the tool's level, disconnecting, or deleting the thread ends the grant.
  - **Always allow**: a direct call runs, from Ask and from the person's own MCP client.
- An agent run files every write for approval, whatever the level.
- Writes of live MCP tools are filed from Ask as proposals and sent after approval (`writes.js` admits them like catalog writes).
- `toolsOff` retires: its route and field go. A migration turns every stored `toolsOff` key into **Blocked** and removes the field.
- The check that picks the level is one function, so the admin's upper limit (task 2 of the feature doc) can cap it later.

### Routes
- `GET /api/v2/connectors/connections/:id/tools`: the connection's tools and status, for its owner.
- `PUT /api/v2/connectors/connections/:id/tools/:key` with `{ permission?, lookedAt? }`: owner only.
- Removed: `PUT /connections/:id/tools` (`toolsOff`), `GET /:provider/tools`, `GET` and `PUT /admin/tools/...`.

### Screen
- The connection drawer (`ConnectorDetail.vue`) lists its tools grouped **Read** and **Write**, each row with a 4-level control.
- A changed tool shows a warning with **Looked at**; gone tools are listed apart under "No longer offered".
- An unreachable app says **unreachable** and offers to try again.
- Strings through i18n (Rule 3); colours from tokens (Rule 5).

## Out of scope
- Admin role limits per role and app (task 2 of the feature doc).
- Ask which app (task 3) and the full connector tools page with search and filters (task 4).
- A workspace on/off switch per app (on the reference branch, not asked for here).
- The owner changing a live tool between read and write.
- An in-chat approval card (decision 4).
- Agent settings showing a ticked tool that is gone as missing; a run refuses it with `tool_missing`.
- Custom servers per connection, Slack over MCP, AlianHub's own MCP server tool list (`Modules/Mcp`).
- Caching tool lists.

## Acceptance criteria
- [ ] Each tool has a 4-level control, and the choice stays after a reload
- [ ] A call to a Blocked tool is refused; an agent is never offered one
- [ ] In AI chat, a question that needs a Blocked tool shows "<tool> is blocked" with its 4-level select, and no other tool is used in its place
- [ ] Choosing a level there re-asks in the same chat: Always allow runs, Needs approval files a card, Allow for this chat runs without a card in this chat only; a `threadId` that is not the caller's is refused
- [ ] Needs approval files a card every time; Allow for this chat asks once per Ask thread, then runs; Always allow runs without asking
- [ ] An agent run's write always waits for approval; Allow for this chat acts as Needs approval for agents and MCP clients
- [ ] Only the connection's owner can change a level; another member, an API token and an agent are refused
- [ ] A new tool on the app's server appears without a code change; no built-in MCP app has a `tools.js`
- [ ] A changed tool is marked changed until the owner clicks Looked at; a gone tool is listed apart
- [ ] An unreachable app shows "unreachable", and does not delay the other apps
- [ ] Stored `toolsOff` settings carry over as Blocked
- [ ] `npm run i18n:check` and `npm run style:check` pass; tests cover the levels, the chat grant, the live listing and the migration
