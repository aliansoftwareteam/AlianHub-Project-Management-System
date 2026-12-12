# Progress: Connectors — Ask asks which app when more than one connected app fits

## Checklist

- [x] Plan written in `task.md` (2026-11-30) from task 3 of the feature doc and reference commit `65f9d3ed2`
- [x] User approves the plan
- [x] `askConnectors.js` and `askStream.js`: no-chip lookup, choice, second check
- [x] Agents: `agentConnectors.js` and `proposals.js` two-app refusal
- [x] Frontend: choice buttons, `chooseApp`, `connector_choice`
- [x] i18n keys, backfill, `i18n:check`, `style:check`
- [x] Tests ported and passing: `ask-connectors` + `agent-app-choice` + `connector-write-approvals` + `ai-ask-threads` (101), agent proposal and connector tick suites (225), frontend Ask specs (63)
- [x] Live test in the running app (2026-11-30, after a restart): the choice buttons show in chat, Use Google re-asks with only the Google chip and the buttons lock; a named app asks nothing
- [x] Fix (user's go-ahead): a question that needs no app got a choice. A `choose` with no change picked now stands only when the change-tools check (`appsThatCould`) also names two apps; both prompts say a find/list/read question gets no choice. Tests +2 (`ask-connectors` 28). Live: "Which of my tasks are overdue?" answers from AlianHub with no choice; the reminder still gets Google / Notion

## Last step

Built and live tested 2026-11-30; the no-app choice bug fixed. Not committed.

## Blockers

None. Once, in chat, the reminder asked as a follow-up got no choice; run again as a follow-up from a script it got the choice twice, so it reads as the model varying or an app listing timing out.

## Log

### 2026-11-30
- Read task 3 of `CONNECTOR_MODULE_FEATURE.md` and reference commit `65f9d3ed2` on `feat/task-112-connectors-ask-which-app` (read only).
- Number 117: 116 is taken by the role connect policy.

### 2026-12-05 — released
- Merged into `staging` in PR #1858 (build 14.47.0-beta.11) and released in v14.47.0.
