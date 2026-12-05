# Progress: Connectors — 4-level tool permission and live tool list

## Checklist
- [x] PRD written in `task.md` (2026-11-28) and confirmed by the user ("Yes, start building")
- [x] Live tool list: `connectionTools.js`, collection `connector_connection_tools`; the `tools.js` of the 8 MCP apps removed; `mcpClient` lists with `readOnlyHint` and checks a live tool against the listing on every call
- [x] Maintainer review retired: `toolReviews.js`, `/admin/tools` and `/:provider/tools` routes, `ConnectorToolReviews.vue`, `mcpTools.js`, `scripts/connector-tool-shapes.js`, `CONNECTOR_REVIEW_TOKEN`; `customReview.js` keeps custom servers' review
- [x] Lookup `available.js`; Ask and agents use it; a Blocked tool is never in its result
- [x] Permissions (`toolPermissions.js`): `allow`, `chat`, `approval`, `blocked`; REST tools on the connection (`toolPermissions`), MCP tools on their row; owner only; audited; socket event; `decide()` is the one place a level becomes run / approval / blocked
- [x] Enforcement: `toolRunner.js` (Blocked → `tool_blocked`, ask-first → `needs_approval`), `writes.js` (reads that ask first get a card; live writes admitted)
- [x] Chat grant (`chatGrants.js`): kept on the Ask thread as `connectorGrants`; proposals carry `askThreadId`; approval grants it (`writes.grantChat`); ended by a level change, a new connection, or the thread going
- [x] Ask: Always allow / granted writes are filed and approved at once (`sent`); ask-first reads become cards (`read`); a new chat is saved when a card is filed so the grant has a thread
- [x] Migration `089-connector-tool-permissions`: `toolsOff` → Blocked, old MCP keys renamed to server tool names
- [x] Screen: drawer groups Read / Write / No longer offered, a 4-level select per tool, changed + Looked at, unreachable + Try again; Ask notes say sent / waiting; Inbox card shows an approved read to its owner only
- [x] i18n keys in `en.js`, backfilled; `i18n:check` and `style:check` pass
- [x] Docs: `docs/connectors/mcp-apps.md`, `docs-site/admin/connectors.md`, env docs (token removed)
- [x] Tests (2026-11-30), only the files this task touches, all passing:
  - new: `connector-tool-permissions` (20), `connector-live-tools` (24), `connector-available` (19)
  - updated: `connector-mcp` (27), `connector-custom-servers` (46), `connector-agent-ticks-mcp` (3), `connector-mcp-apps` (9), `connector-lifecycle` (31), `ask-connectors` (24), `agent-connector-ticks-api` (15); `connector-write-approvals` (38) unchanged
  - removed with what they tested: `connector-mcp-review`, `connector-tools-off`
  - fixture `notesmcp/tools.js` keeps its own pinned `mcpTool`; live fixtures `connectors-live/notesmcp` and `slowmcp` added; the chat GitHub fixture takes `method` like GitHub's MCP tool
- [x] Blocked tool in AI chat (decisions 6–8, 2026-11-30): `available.js` `blocked`, `askConnectors.js` blocked entry, `askStream.js` keeps the chat, route `threadId` grant, chat row with 4-level select and re-ask, i18n, tests, live test with Notion

## Left for later
- The person's own MCP client gets a `needs_approval` refusal for a read that asks first; it is not filed as a card from there.
- Agent settings do not show a gone ticked tool as missing (out of scope); a run refuses it with `tool_missing`.
- Rule 4: done in PR #1864 (`api:doc`, `version:log`).
- Not checked in a running app.

## Last step

Code, docs and i18n done 2026-11-28; tests updated and passing 2026-11-30. Not committed; not checked in a running app.

## Blockers

None.

## Log

### 2026-11-28
- Read task 1 of `CONNECTOR_MODULE_FEATURE.md` and branch `feat/task-110-connector-tool-permissions` (3-level permission, live lists, workspace switch, lookup).
- The user said the branch is a reference only: nothing is merged from it. Its code was adapted by hand onto `staging`; the workspace switch and the owner's read/write override were left out.
- The user did not pick level names, the live read default or where to approve; the feature doc's choices are used (decisions 2–4 in `task.md`).
- The user approved deleting the MCP apps' `tools.js`, including the locally edited `notion/tools.js`; the earlier local diff is kept in the session scratchpad.

### 2026-11-30
- Fixed by the user's go-ahead: the old tests that still asked for the listing cache (`mcpClient.forget`), pinned MCP tools and the old routes. A real bug was found by the new tests and fixed: changing a level did not end "Allow for this chat" grants (`chatGrants.endFor` filtered on an array path).
- Live test of 2026-11-28 (Notion, running app): reads and writes under all four levels worked. A Blocked tool made the AI use another tool silently, so the user asked for the blocked tool to be said in chat with its control; decisions 6–8 added to `task.md`.

### 2026-12-05 — released
- Merged into `staging` in PR #1858 (build 14.47.0-beta.11) and released in v14.47.0. The blocked-tool-in-chat work is in that merge (`available.js`, `askConnectors.js`, `askStream.js`, `chatGrants.js`); no live test with Notion is recorded.
