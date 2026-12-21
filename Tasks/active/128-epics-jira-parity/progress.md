# Progress: Epics, Jira parity

## Checklist

- [x] PRD confirmed by Prinsa, decisions D-7 to D-13 answered (go-ahead on 2026-12-21; decisions taken as proposed)
- [x] PR 1 `feat(epics): epic in quick create` (R1–R4) (committed on `feat/epics`, not pushed)
  - [x] 1.1 `createEpic`: optional `description` (≤ 10,000) and `sortIndex` (finite number), checks in `epicRules.js`
  - [x] 1.2 `quickCreateTask.js`: `epicId` in the state and `openQuickCreate`, cleared on close; `epicFieldsFor`, `epicPayload`, session-only mode
  - [x] 1.3 `QuickCreateTask.vue`: Epic select (live epics of the project, read on project change, none in Epic mode or on the personal list); Task / Epic switch and Epic mode with name and summary; "Epic created" toast opens the epic
  - [x] 1.4 i18n keys (`QuickCreate`) and backfill; tests `epic-create-fields`, `quickCreateTask.spec.js` (epics block); lint, `i18n:check`, `style:check`
  - [ ] 1.5 Checked in the running app (needs a local database; `.env` points at the cloud one)
- [ ] PR 2 `feat(epics): create and open epics on the timeline` (R5–R9)
- [ ] PR 3 `feat(epics): epics panel in list and board` (R10–R13)
- [ ] PR 4 `feat(epics): epic on board cards` (R14)
- [ ] PR 5 `feat(epics): epic report` (R15–R17)
- [ ] PR 6 `feat(automations): epic status automation` (R18–R20)
- [ ] Docs PR into `staging` after merges

## Last step

PR 1 committed locally on `feat/epics`. Next: PR 2 (timeline create, open, "+ Task").

## Blockers

None.

## Decisions

Taken as proposed on 2026-12-21; the full text is in `task.md` section 5.

| ID | Decision | Confirmed |
|---|---|---|
| D-7 | Epics panel at the right of List and Board (no Backlog view) | 2026-12-21 |
| D-8 | No summary field: name is the label, description the summary | 2026-12-21 |
| D-9 | An epic made on the timeline gets today → today + 13 days | 2026-12-21 |
| D-10 | Task in an epic is made through Quick Create with project and epic filled | 2026-12-21 |
| D-11 | Report scope is the epic's tasks now; `Task_Epic` history has no ids | 2026-12-21 |
| D-12 | `task.epic_tasks_all_done` event and `set_epic_status` action | 2026-12-21 |
| D-13 | Quick Create Task / Epic switch, apart from the "Epic" task type | 2026-12-21 |

## Log

### 2026-12-21
- Task created from the Jira epics tutorial (https://www.atlassian.com/agile/tutorials/epics): its 17 epic features compared with `feat/epics` at `049e80c70`; 16 missing, timeline status covered by the detail page.
- Checked in the code: Quick Create (`QuickCreateTask.vue`) has no epic field, but task create already keeps a live `epicId` of the same project (`taskMongo/create.js`); timeline bar click does nothing; Board card fields come from `viewColumns.js` without `epic`; `Task_Epic` history lines name epics in `Message` only (D-11); `subtaskTrigger.js` is the model for the epic event; `Modules/Sprints/burndown.js` the model for the report.
- Prinsa: "implementation chalu kar" — PRD and D-7 to D-13 taken as proposed; task moved to `active`.
- PR 1: Epic mode is not offered on the personal list (it has no Epics tab). The Epic select reads `GET /api/v2/epics?projectId=` once per project while the form is open in Task mode, as 12.1 allows.
