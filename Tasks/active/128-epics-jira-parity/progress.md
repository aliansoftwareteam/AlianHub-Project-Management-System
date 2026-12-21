# Progress: Epics, Jira parity

## Checklist

- [x] PRD confirmed by Prinsa, decisions D-7 to D-13 answered (go-ahead on 2026-12-21; decisions taken as proposed)
- [x] PR 1 `feat(epics): epic in quick create` (R1–R4) (committed on `feat/epics`, not pushed)
  - [x] 1.1 `createEpic`: optional `description` (≤ 10,000) and `sortIndex` (finite number), checks in `epicRules.js`
  - [x] 1.2 `quickCreateTask.js`: `epicId` in the state and `openQuickCreate`, cleared on close; `epicFieldsFor`, `epicPayload`, session-only mode
  - [x] 1.3 `QuickCreateTask.vue`: Epic select (live epics of the project, read on project change, none in Epic mode or on the personal list); Task / Epic switch and Epic mode with name and summary; "Epic created" toast opens the epic
  - [x] 1.4 i18n keys (`QuickCreate`) and backfill; tests `epic-create-fields`, `quickCreateTask.spec.js` (epics block); lint, `i18n:check`, `style:check`
  - [ ] 1.5 Checked in the running app (needs a local database; `.env` points at the cloud one)
- [x] PR 2 `feat(epics): create and open epics on the timeline` (R5–R9) (committed on `feat/epics`, not pushed)
  - [x] 2.1 `EpicTimeline.vue`: "+ New epic" row, first-epic input on an empty timeline, "+" between rows in manual order, click or Enter opens, "+ Task" per row; `EpicsView.vue` passes `canCreate`, `canInsert` (its `movable`), handles `create`, `open`, `addTask`; the list's create field is List mode only
  - [x] 2.2 `newEpicDates` (D-9) and `sortIndexBetween` in `epicTimeline.js`
  - [x] 2.3 i18n keys and backfill; tests `epic-timeline-create`, `epicTimelineCreate.spec.js`; lint, `i18n:check`, `style:check`
  - [ ] 2.4 Checked in the running app
- [x] PR 3 `feat(epics): epics panel in list and board` (R10–R13) (committed on `feat/epics`, not pushed)
  - [x] 3.1 `EpicsSidePanel.vue` (own lazy chunk `epics-panel`) reading `projectEpics.js`; "Epics" toggle in `ProjectFiltersToolbar.vue` for List and Board; open/closed in `localStorage` (`epics.panel.<user>.<project>`); a sheet at 767 px and under
  - [x] 3.2 Click to filter through `useProjectSearch.applyViewState`, replacing only the Epic row (`epicsPanel.js` `withEpicFilter`, `chosenEpic`)
  - [x] 3.3 Drop zones on every epic and "No epic": the dragged task is read from its `data-task-nav` on `dragstart`; one task → `/epics/assign`, ticked tasks → `/epics/assign-many`; viewers get no drop
  - [x] 3.4 "+ New epic" input and ⋯ menu (Create task in epic, Mark as done, Open epic, Edit → the epic page opens with its form, `?edit=1`)
  - [x] 3.5 i18n keys and backfill; tests `epic-panel`, `epicsSidePanel.spec.js`; lint, `i18n:check`, `style:check`
  - [ ] 3.6 Checked in the running app (List and Board drag onto the panel needs a browser)
- [x] PR 4 `feat(epics): epic on board cards` (R14) (committed on `feat/epics`, not pushed)
  - [x] 4.1 `epic` in the Board catalogue of `viewColumns.js`, shown by default; the Board reads the epics only while it is shown
  - [x] 4.2 The card shows the Epic column chip (`TaskColumnCell.vue`): dot, name cut at the card width, archived epics marked; a click opens the epic
  - [x] 4.3 Tests `boardCardEpic.spec.js`, board field and column expectations updated; lint, `i18n:check`, `style:check`
  - [ ] 4.4 Checked in the running app
- [ ] PR 5 `feat(epics): epic report` (R15–R17)
- [ ] PR 6 `feat(automations): epic status automation` (R18–R20)
- [ ] Docs PR into `staging` after merges

## Last step

PR 4 committed locally on `feat/epics`. Next: PR 5 (epic report).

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
- PR 2: a click on a bar is a pointer release before the bar moved a whole day; a drag back to its place neither saves nor opens. A new epic is added to the list at once and its bar scrolled into view, then the list is read again.
- PR 3: the panel is mounted by `Projects.vue` beside the view, not inside `ListView.vue` / `BoardView.vue` as section 10 says: inside them it would vanish whenever a filter left the view empty, and the click that undoes the filter is in the panel. "No epic" shows no count: `projectEpics.js` has none, and 12.1 allows no new request (a count would need the server to return it with the epics).
- PR 4: a saved Board view that never chose its card fields shows the epic too, as new and reset ones do (R14's default applies to any field a view has not set). `viewColumnsAndFields.spec.js` had not listed the Table's Epic column since 081; it does now.
- Full frontend suite after PR 1–4 (and PR 5 in the tree): 60 failures in 19 files, the same 60 on a clean `HEAD` (phone hit-area, token, i18n-production and first-paint specs on this Windows machine); none is an epics test.
