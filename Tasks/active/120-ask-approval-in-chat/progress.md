# 120 — progress

## Checklist

- [x] Per-chat grant counts for a tool at Needs approval; Blocked still wins (`toolPermissions.decide`)
- [x] `chatDecision` on `POST /api/v2/agents/proposals/:id/approve`: `once`, `chat`, `always` (`Connectors/chatDecision.js`); owner only, signed-in person only, remembered only after the send succeeded
- [x] A plain approval in the chat grants nothing (`proposals.approve` `fromChat`)
- [x] Card names what an id acts on (`AI/askTargets.js`); stored as `targets` on the change
- [x] Turn keeps its proposal ids; `GET /api/v1/ai/ask/approvals/:id` returns the card's current state to its owner (`AI/askApprovals.js`)
- [x] Result link kept on the delivery; an MCP app's refusal keeps the API's own sentence
- [x] `AskApprovalCard.vue`: card, names, four buttons, result, socket refresh
- [x] Conversation kept when leaving Ask (`useAskConversation` `keepAs`)
- [x] Answer and empty text say "below" instead of "in the Inbox"
- [x] Tests: `tests/ask-approvals.test.js` (11), `frontend/tests/unit/askApprovalCard.spec.js` (9); related suites pass
- [ ] Live check: needs the API server restarted and OpenAI credits
- [x] Rule 4: the route was added, so `npm run api:doc` goes in the docs PR after merge

## Last step

2026-12-01: built and unit tested, not committed. No question was sent to Ask (the OpenAI limit was reached); the model is faked in every test.

## Log

### 2026-12-01
- The user chose: Allow for this chat keeps the saved level and grants only that chat, for that one tool.
- Reference commit `0fc55acb4` read only; its target naming, result link, MCP refusal text and kept conversation were rebuilt by hand.
- Backend: 20 related suites, 366 tests pass. Frontend: 10 Ask specs, 129 tests pass. `i18n:check`, `style:check` and lint pass.
- The two Ask page specs now clear the kept conversation before each test, since it would otherwise carry from one test to the next.
- The running API server answered `Cannot GET /api/v1/ai/ask/approvals/:id`: it was not restarted after the change.
- Bug from the user: going to the Inbox and back cleared Ask. Ask → Inbox → Ask through the rail kept the chat with the code above; a page reload still lost it. The open chat's id is now kept for the browser tab (`sessionStorage`, per workspace and person) and read back from the server when Ask opens empty (`resumeOpen`); a chat that no longer exists is forgotten without an error. Tests +2; checked in the browser.
- The user asked: a Blocked tool in the chat shows buttons, not a dropdown: Allow for this chat, Needs approval, Always allow, Decline. Decline saves nothing and says the tool stays blocked; a level saves and asks again (`AskConnectorNotes.vue`). Specs rewritten (4 → 6).
- The user decided: Allow for this chat on a Blocked tool allows that one chat only; the tool stays Blocked in every other chat. This replaces task 115 decision 8 (which saved the level as "chat"). `PUT …/tools/:key` with a `threadId` now grants the chat and leaves the saved level alone (`toolPermissions.allowInChat`, audited as `connector.tool_allowed_in_chat`). A chat grant now lets a Blocked tool run in that thread only: the tool list (`available`, per `threadId`), `decide`, and the connection check on reads and on writes filed or sent from that thread (`ownConnection`, `admitWrite`, `prepareChanges`, `writes.send` via `askThreadId`). Agents and MCP clients still meet Blocked. Tests: `connector-tool-permissions` updated, `ask-approvals` +1 (a Blocked write); 21 backend suites, 420 tests pass.

### 2026-12-05 — released
- Merged into `staging` in PR #1858 (build 14.47.0-beta.11) and released in v14.47.0. `api:doc` went in PR #1864. Still open: the live check.
