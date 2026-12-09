# Progress: Flag a task with a reason (Jira-style)

## Checklist

- [x] Schema fields + `updateFlag` action, permission, body spec, guard
- [x] Comment on flag with reason
- [x] Task menu items + reason dialog (List, Board)
- [x] Task detail header toggle
- [x] Red tint + mark in List, Board, Table
- [x] "Flagged" toolbar pill
- [x] Agents: read rows + `task.update` field
- [x] Tests, i18n, style checks
- [ ] Check in a running app (List, Board, Table, detail, filter, live update)

## Last step

Built and tested; PR open into staging. Not yet checked in a running app.

## Blockers

None.

## Log

### 2026-12-05
- Task created from issue #1849. Owner chose: reason on the task and as a comment; red tint + mark; toolbar pill and agent access in scope; bulk out of scope.

### 2026-12-05 (build)
- Owner confirmed the PRD. Built on `feat/task-flags` from `origin/staging`.
- Server: `updateFlag` task action (`Modules/Tasks/helpers/taskMongo/updateFlag.js`, fields from `taskFlag.js`), behind `task.task_status`; history key `task_flag`; socket update. Unflag sets empty values rather than `$unset`, so rows keep one shape.
- The reason comment is posted by the web app after the flag saves (existing comment route, so the comment right still applies); an agent's flag records the reason in history only.
- Agents: `task.update` MCP tool takes `flagged` + `flagReason` (executor `EDITS.flagged` runs `updateFlag`, undo restores the four fields); `task.get` / `tasks.search` rows carry `flagged` + `flagReason` when set; preview line "Flag".
- Web: shared `TaskFlagDialog` mounted in the shell; rows and cards only touch `taskFlagState.js`, so they need no store. Mark tooltip shows the reason; the detail banner also names who flagged.
- "Flagged" pill saved with the view (`flagged` added to view settings).
- Tests: `tests/task-flag.test.js`, `frontend/tests/unit/taskFlag.spec.js`; menu specs updated. Failing on this machine before and after: `boardTableTokens`, `dashboardTokens`, `listSearchPlainText` (Windows paths/CRLF), `process-guards`.

### 2026-12-05 — released
- Merged into `staging` in PR #1862 (build 14.47.0-beta.12) and released in v14.47.0. Issue #1849 is closed. Still open: the running-app check (List and Board were demoed on the PR; Table, detail, filter and live update were not).
