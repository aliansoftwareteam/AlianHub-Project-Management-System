# Progress: Epics, Jira parity

## Checklist

- [x] PRD confirmed by Prinsa, decisions D-7 to D-13 answered (go-ahead on 2026-12-21; decisions taken as proposed)
- [x] PR 1 `feat(epics): epic in quick create` (R1–R4) (committed on `feat/epics`, not pushed)
  - [x] 1.1 `createEpic`: optional `description` (≤ 10,000) and `sortIndex` (finite number), checks in `epicRules.js`
  - [x] 1.2 `quickCreateTask.js`: `epicId` in the state and `openQuickCreate`, cleared on close; `epicFieldsFor`, `epicPayload`, session-only mode
  - [x] 1.3 `QuickCreateTask.vue`: Epic select (live epics of the project, read on project change, none in Epic mode or on the personal list); Task / Epic switch and Epic mode with name and summary; "Epic created" toast opens the epic
  - [x] 1.4 i18n keys (`QuickCreate`) and backfill; tests `epic-create-fields`, `quickCreateTask.spec.js` (epics block); lint, `i18n:check`, `style:check`
  - [x] 1.5 Checked in the running app
- [x] PR 2 `feat(epics): create and open epics on the timeline` (R5–R9) (committed on `feat/epics`, not pushed)
  - [x] 2.1 `EpicTimeline.vue`: "+ New epic" row, first-epic input on an empty timeline, "+" between rows in manual order, click or Enter opens, "+ Task" per row; `EpicsView.vue` passes `canCreate`, `canInsert` (its `movable`), handles `create`, `open`, `addTask`; the list's create field is List mode only
  - [x] 2.2 `newEpicDates` (D-9) and `sortIndexBetween` in `epicTimeline.js`
  - [x] 2.3 i18n keys and backfill; tests `epic-timeline-create`, `epicTimelineCreate.spec.js`; lint, `i18n:check`, `style:check`
  - [x] 2.4 Checked in the running app
- [x] PR 3 `feat(epics): epics panel in list and board` (R10–R13) (committed on `feat/epics`, not pushed)
  - [x] 3.1 `EpicsSidePanel.vue` (own lazy chunk `epics-panel`) reading `projectEpics.js`; "Epics" toggle in `ProjectFiltersToolbar.vue` for List and Board; open/closed in `localStorage` (`epics.panel.<user>.<project>`); a sheet at 767 px and under
  - [x] 3.2 Click to filter through `useProjectSearch.applyViewState`, replacing only the Epic row (`epicsPanel.js` `withEpicFilter`, `chosenEpic`)
  - [x] 3.3 Drop zones on every epic and "No epic": the dragged task is read from its `data-task-nav` on `dragstart`; one task → `/epics/assign`, ticked tasks → `/epics/assign-many`; viewers get no drop
  - [x] 3.4 "+ New epic" input and ⋯ menu (Create task in epic, Mark as done, Open epic, Edit → the epic page opens with its form, `?edit=1`)
  - [x] 3.5 i18n keys and backfill; tests `epic-panel`, `epicsSidePanel.spec.js`; lint, `i18n:check`, `style:check`
  - [x] 3.6 Checked in the running app; real pointer drags from List and Board in `e2e/specs/epics-panel.spec.js`
- [x] PR 4 `feat(epics): epic on board cards` (R14) (committed on `feat/epics`, not pushed)
  - [x] 4.1 `epic` in the Board catalogue of `viewColumns.js`, shown by default; the Board reads the epics only while it is shown
  - [x] 4.2 The card shows the Epic column chip (`TaskColumnCell.vue`): dot, name cut at the card width, archived epics marked; a click opens the epic
  - [x] 4.3 Tests `boardCardEpic.spec.js`, board field and column expectations updated; lint, `i18n:check`, `style:check`
  - [x] 4.4 Checked in the running app
- [x] PR 5 `feat(epics): epic report` (R15–R17) (committed on `feat/epics`, not pushed)
  - [x] 5.1 `Modules/Epics/report.js` (day maths in the caller's zone, 365-day cap, scope per D-11, done from the latest `Task_Status` while closed, 14-day rate, forecast) and `GET /api/v2/epics/:id/report` (`readsEpic`): one read of the tasks, one of their history lines
  - [x] 5.2 Lazy `EpicReport.vue` (chunk `epic-report`, ApexChart with token colours): remaining, scope, done, a dashed forecast line and the due date; the forecast in words and the late warning; Tasks / Points when any task has points
  - [x] 5.3 `EpicDetail.vue` Tasks | Report switch; a filter from the summary goes back to Tasks
  - [x] 5.4 Tests `epic-report.test.js` (12), `epicReport.spec.js` (9); agent route and convention suites pass; lint, `i18n:check`, `style:check`
  - [x] 5.5 Checked in the running app
  - [x] 5.6 Timed at 1,000 tasks (12.1): p95 233–380 ms over 40 calls, under 500 ms
- [x] PR 6 `feat(automations): epic status automation` (R18–R20) (committed on `feat/epics`, not pushed)
  - [x] 6.1 `engine/epicTrigger.js`: `task.epic_tasks_all_done` guarded by the epic's `tasksAllDone` (declared in the epics schema), claimed by a conditional write and cleared when a task of the epic is open; the bus snapshot now carries `epicId` and `deletedStatusKey`
  - [x] 6.2 `engine/actions/setEpicStatus.js` through `Epics/helpers/epicStatusChange.js` (live-epic write, same announce); skips a task with no epic, refuses an archived epic and an owner without `task.task_create`; audited as the rule
  - [x] 6.3 Registry trigger, action and `epicStatus` condition field; sentence phrases both ways; builder labels in `registryText.js`
  - [x] 6.4 `epics` category with `epic_all_done_close` and `epic_task_reopened`
  - [x] 6.5 Tests `automation-epic-trigger.test.js` (17); automation, sentence, workflow, epic and every bus/schema suite pass; automation frontend specs (297); lint, `i18n:check`, `style:check`
  - [x] 6.6 Checked in the running app (AC-6.1, AC-6.2)
- [x] Senior QA pass: review of the six PRs and a run of each in the app; fixes committed as `fix(epics): issues found in QA`
- [x] PRD gap pass: every requirement and AC checked against the code; the gaps closed in `fix(epics): close the gaps to the PRD`
  - [x] "No epic" count in the panel (R10), carried by the epics read the page already makes
  - [x] The report and the sprint burndown read task history through one helper (PR 5 step 1)
  - [x] `e2e/specs/epics-panel.spec.js`: AC-3.1, AC-3.2 (five ticked rows, a second person live, "No epic", viewers), AC-3.3 menu, AC-4.1, AC-2.2 reload, AC-1.3 guest
  - [x] Dark mode and 390 px audit (`narrow-and-dark.spec.js`) on the panel, the timeline and the report
  - [x] Panel timed at 200 epics (12.1): first paint 6.4 ms against 16 ms, no request on open
- [x] Last open items: dry run and backtest read `epicStatus`; the rule sentence says "the status was <status>"; Quick Create epic mode in the dark and 390 px audit; panel first paint under budget
- [x] Second QA pass (API, browser, screens): 12 bugs, a finger drag onto the panel, and the 11 older frontend tests the epics commits had broken
- [ ] Docs PR into `staging` after merges

## Last step

All six PRs, the PRD gap fixes and the fixes of both QA passes committed locally on `feat/epics`, not pushed. Left: the docs PR after merges. Nothing else open in the PRD.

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
- PR 3: the panel is mounted by `Projects.vue` beside the view, not inside `ListView.vue` / `BoardView.vue` as section 10 says: inside them it would vanish whenever a filter left the view empty, and the click that undoes the filter is in the panel. "No epic" had no count at first; it was added on 2026-12-22.
- PR 4: a saved Board view that never chose its card fields shows the epic too, as new and reset ones do (R14's default applies to any field a view has not set). `viewColumnsAndFields.spec.js` had not listed the Table's Epic column since 081; it does now.
- Full frontend suite after PR 1–4 (and PR 5 in the tree): 60 failures in 19 files, the same 60 on a clean `HEAD` (phone hit-area, token, i18n-production and first-paint specs on this Windows machine); none is an epics test. Corrected on 2026-12-22: that `HEAD` already held the epics commits. Against `6dcba8e35`, before them, 49 are old and 11 came from the epics work; those are fixed in the second QA pass.
- PR 5: the report also returns `today`, `due`, `remaining` and `hasPoints`, which the chart needs; days after today up to the due date carry `null`, as the sprint burndown leaves unreached days. A task without `createdAt` is dated from its id. The forecast line is drawn for the task count only: R16 forecasts from tasks closed, not points.
- PR 6: when the last open task leaves the epic or is deleted, the event goes out on a task still in the epic, not on the task that changed (R18 says the latter): the rule changes the epic of the task it runs on, and the task that left is no longer in it. Leaving is seen only when the bus saw the task before (its snapshot names the old epic), as with subtasks. `epicStatus` is read by the matcher, once per event and only when a rule on that trigger uses it; dry runs and backtests read stored tasks, which have no epic status, so they never match it. `tests/knowledge-file-ingest.test.js` crashes node (segfault, exit 139) on this machine before any test runs; it does not load any epics code.
- QA (review plus a run of every PR on the e2e harness, its own server and a throwaway mongod on 27118; the cloud `.env` untouched). Fixed, each with a test:
  - Report: an epic due more than a year away showed an empty report (the 365-day cap cut today off); start and due were a day early west of UTC (they are calendar days stored at UTC midnight, now read as such).
  - Quick Create: "+ Task" pressed before the epics list arrived dropped the epic silently; the pre-filled epic is now sent and the server checks it.
  - Quick Create: "Open" on a new epic changed the URL but not the tab when that project was already open; the route now switches to the Epics tab.
  - Timeline: the epic names scrolled away with the bars (a `position: relative` from PR 2 overrode `sticky`); with a filter matching nothing in Timeline mode there was no way to create an epic.
  - Panel on a phone: choosing an epic left the sheet over the filtered list; the sheet now closes on a choice.
  - Automations: `epicStatus` in a condition step always read empty (only rule conditions had it); the epic status options and sentences showed `in_progress` (now words, and both spellings still parse); the new audit keys had no words (`audit-event-labels` convention); the epic write permission is one constant, `EPIC_WRITE_PERMISSION`.
- Seen in QA and left as they are: a task moved out of the filtered epic stays in the List until it is read again, as with any edited row; the stored `completedCount` is not stepped on a status change, but every screen counts live (081); the sentence of a rule on "status changed from Done" leaves that clause out, for `reopened_priority` too; Remaining and Forecast share a legend colour. `boardTableTokens` and `dashboardTokens` fail at a clean `HEAD` as well (phone floor 24 against 40).

### 2026-12-22
- PRD gap pass. All 20 requirements were built; these were open and are now closed:
  - "No epic" count (R10): `GET /api/v2/epics?noEpic=1` adds `noEpic: { taskCount }` (deleted tasks and lists hidden from the caller left out, never on the archived list). `projectEpics.js` asks for it on the live read it already makes, so opening the panel sends no request; the other list readers do not ask and pay nothing.
  - `Modules/Tasks/helpers/taskHistoryLines.js` (`historyLinesOf`, `latestLineByTask`) is shared by the epic report and `Modules/Sprints/burndown.js`, as PR 5 step 1 asks.
  - `e2e/specs/epics-panel.spec.js` (4 tests, real pointer drags in Chrome): the panel stays open over a reload; five ticked rows dropped on an epic join it and a second person's panel shows it live; a drop on "No epic" takes a task out; "Mark as done" from the ⋯ menu; a Board card dropped on an epic, its chip hidden by Card fields and opening the epic; an epic inserted between two timeline rows keeps its place after a reload; a guest gets no Task / Epic switch and no drop, and can filter.
  - `narrow-and-dark.spec.js` gained the Epics panel, the Epics timeline and the Epic report; 53 pass (the existing "Add view menu" skip at 390 px). On a phone the panel opens from the Filters sheet, as the toolbar puts its controls there.
- 12.1 timings on the harness (Chrome, throwaway mongod on 27118):
  - Report, one epic of 1,000 tasks with 2,666 history lines: p50 about 200 ms, p95 233–380 ms over runs, under 500 ms. The last day read 666 done of 1,000, as the epic's progress.
  - Panel, 200 epics: first paint was 149 ms. A DropDown on every row was most of it; the row now draws a plain ⋯ button and gets its menu when pressed, the icon is one shared SVG symbol, drops are one handler on the list, and rows are drawn 10 first then 25 a frame. First paint is now 18 ms (the panel with no epics is 10 ms, the page laying out beside it), every row is in within about 180 ms without a long frame, and no request is sent. Left at 18 ms: the rest is `Projects.vue` layout, not the rows.
- The e2e run used Chrome through a scratch config: this machine has no Playwright browser download, and none was fetched.
- Last open items closed:
  - Dry runs and backtests now read the epic status: a dry run reads the task's epic, and a backtest turns an `epicStatus` condition into one on the `epicId`s of the live epics with that status (an archived epic, or none, reads as empty). The read lives in `Modules/Automations/helpers/epicStatus.js`, shared with the matcher.
  - A rule on "status changed from X" now says "if the status was X" in its sentence, and the sentence reads back; this covers the epic reopen template and `reopened_priority`.
  - `narrow-and-dark.spec.js` covers Quick Create in Epic mode; both checks pass. On a phone it opens from the tab bar's "New task", as `c` does nothing there.
  - Panel first paint at 200 epics: 18 ms → 6.4 ms (no epics: 10 → 3.6 ms). A CPU profile showed most of it was `place()` reading `offsetTop` on mount, which laid out the whole page on the click; the ResizeObserver now places the panel after the browser's own layout, before paint. Opening the panel also no longer re-renders the project page or the view: the `v-if` sits in `EpicsPanelHost.vue`, and the width rule keys on `:has(> aside.esp)` instead of a class on the view component. Click to the first painted frame is about 10 ms with no epics and about 46 ms p50 at 200, since that frame also draws the next 25 rows.
- Second QA pass (API script, browser scripts with pictures, the repo's suites; its own server and throwaway databases). Found and fixed, each with a test unless said:
  - A task dropped on an epic past another group also took that group's status, and the status change was saved: the drag library moves the row into every list it crosses and leaves it in the last one. The panel now puts the row back in its own place while it is over the panel (`homeOf`, `returnHome` in `epicsPanel.js`), so the library reports no move.
  - The same drag by a finger (a wide touch screen) sends no drag events, so the epic was never set and the status changed. The panel now follows the library's own `start` and `end` events and the finger.
  - Two or more ticked Board cards could not be dragged onto an epic (R11): the Board shut every drag from two ticked on. It now lets them go to the open panel only; the columns still take none.
  - The panel covered the toolbar when the page loaded slowly, as it only followed the page body's size; it now follows everything above the view.
  - The panel's ⋯ menu shut on the click that opened it; the panel's search stayed after a change of project, with no field to clear it.
  - The "+" between two timeline rows put the epic elsewhere when its neighbours had no `sortIndex` or the same one. It now goes through `placeNewAbove`, which numbers the neighbours first, as a drag does; `sortIndexBetween` is gone.
  - On a phone the timeline cut the names to a letter, as "+ Task" kept its room while unseen. The report's tooltip was white on white in dark mode. Quick Create's Epic mode had a blank block under the summary (no unit test for these three: checked on screen).
  - `PUT /epics/:id` had no limit on the description and stored an object as "[object Object]"; `POST` counted a name before trimming it, and made an epic in a project that does not exist or is in the trash (now 404). Create and edit share `nameFrom` and `descriptionFrom`.
  - The forecast was a day late for some whole numbers (17 closed in 14 days, 17 left: 15 days, not 14), from dividing twice.
  - At 1280 px the "Epics" button put the toolbar on two lines. The compact toolbar now starts at 1339 px instead of 1279. Between about 1200 and 1260 px the List's toolbar still takes two lines where it took one before the button.
  - The 11 older frontend tests: faint `--ink-3` text in the epics screens, the "Epic" bulk action missing from `KEEP_ORDER` (so it went behind More first), and expectations that had not learnt the Epics tab and the Epic group.
- Seen in that pass and left, none of it from the epics work: in the List a row dropped beside a task whose status was just changed elsewhere does not keep its place (`/api/v1/taskIndex` answers 400, "relevantIndex is required", as that task has no index yet); the grip of a List row cannot be used by a finger.
- `tests/author-is-the-signed-in-person.test.js` made its epic in a project its fake database did not hold, so the new 404 broke it; it now has the project.
- After the fixes: frontend suite 12,194 tests, 49 failing, all 49 from before the epics work (42 only on a CRLF checkout); conventions 492 of 492; the backend tests of the epics API pass.
- Demo recorded as a video (14 steps, 16 checks, all passing); the file is about 7 MB and is kept out of git.
- Merged `staging` (d2413480c) into `feat/epics`. The task is renumbered from 128 to 130: `staging` took 128 (MongoDB driver 7.8, Mongoose 9) and 129 first.
- Merged `staging` (48dd55cca) into `feat/epics`. The task is renumbered from 130 to 136: `staging` took 130 (previous-page cursor), and 131 to 135 are set aside for planned tasks.
