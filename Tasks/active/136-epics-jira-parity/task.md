---
id: 136
title: Epics, Jira parity — create from the timeline, Quick Create and an Epics panel; epic on cards; epic report; epic automation
status: active
priority: medium
depends_on: [081]
created: 2026-12-21
---

# Epics: the Jira features AlianHub lacks (full PRD)

## The feature

Task 081 gave every project an Epics tab (list, timeline, detail page, archive), and group, filter, column and bulk set by epic. An epic can still be **created in one place only**: the field at the top of the Epics list. Jira's epics tutorial (https://www.atlassian.com/agile/tutorials/epics) creates and fills epics from three places (the **timeline**, the **backlog's Epics panel** and the **global Create button**), shows the epic on board cards, has an **Epic Report**, and offers an automation that keeps an epic and its work in step. This PRD closes those gaps, and only those listed in the tutorial.

| Screen | What the user does there after this task |
|---|---|
| **Epics tab: timeline** | Creates an epic ("+ New epic", typing into an empty timeline, the "+" between two rows); clicks a bar to open the epic; adds a task to an epic from its row |
| **Quick Create** (global "+" / `C`) | Creates a task **in an epic**, or switches to **Epic** and creates an epic |
| **Epics panel** (List and Board) | Sees the project's epics beside the tasks; clicks one to show only its tasks; drops a task on an epic, or on "No epic" to take it out; creates an epic, creates a task in an epic, marks an epic done |
| **Board cards** | See the task's epic as a coloured label |
| **Epic detail: Report** | Sees remaining work over time and a forecast finish date |
| **Automations** | Uses two ready templates: close the epic when its last task is done; reopen it when one of its tasks reopens |

## Jira tutorial → requirement

| # | In the tutorial | Today in AlianHub | Requirement |
|---|---|---|---|
| 1 | Timeline "+ Create epic" | Not there | R5 |
| 2 | Empty timeline: start typing | Empty timeline is a line of text | R6 |
| 3 | Hover between epics on the timeline to create | Not there | R7 |
| 4 | Global Create, work type "Epic" | Quick Create makes tasks only | R3 |
| 5 | Backlog Epics panel, "Create Epic" | No backlog, no panel | R10, R12 |
| 6 | Epic name (label on work items) and Epic summary | Name and description | D-8: no new field |
| 7 | Create screen: Epic Link field | Server takes `epicId` on create; Quick Create has no field | R1, R2 |
| 8 | Epics panel "Create work in epic" | Not there | R13 |
| 9 | Timeline: hover an epic, "+ Create work item" | Not there | R9 |
| 10 | Backlog: drag a task to "Work without epics" | Only between epic groups when grouped by epic | R11 |
| 11 | Epics panel: list and manage epics | Epics tab only | R10, R13 |
| 12 | Timeline: click an epic to see its details | Bar click does nothing | R8 |
| 13 | Epic name shown on board cards | Not on Board cards | R14 |
| 14 | Epic Report | Summary counts only, nothing over time | R15–R17 |
| 15 | Epics panel dropdown "Mark as Done" | Not there | R13 |
| 16 | Timeline: click epic, set status Done | Not there | Covered by R8 (the detail page has the status control) |
| 17 | Automation template to sync epics and stories | No epic trigger or action | R18–R20 |

## Already built? What to update

**Not built**, but almost everything sits on 081's pieces. Of this PRD's 20 requirements: **0 complete, 2 partly there (R2: the server side; R11: drag between epic groups), 18 new**.

| Part | Today | Update needed |
|---|---|---|
| Epic create API | **Built** `POST /api/v2/epics` | Optional `sortIndex` and `description` on create (R7, R3) |
| Task create with an epic | **Built** on the server (`taskMongo/create.js`: keeps a live epic of the same project, counts it) | A field in Quick Create (R1) |
| Epic names for a project | **Built** `components/molecules/Epics/projectEpics.js` (live + archived, reload on `epicsChanged`) | Reused by the panel, the card label and Quick Create |
| Epic filter, assign, assign-many | **Built** (081 R11, `/epics/assign`, `/epics/assign-many`) | Reused by the panel |
| Timeline | **Built** read and drag (`EpicTimeline.vue`) | Create, open, add a task |
| Burndown | **Built** for sprints (`Modules/Sprints/burndown.js`, `BurndownChart.vue`) | Same approach for an epic (R15) |
| Automation "all subtasks done" | **Built** (`Modules/Automations/engine/subtaskTrigger.js`) | Same shape for an epic (R18) |

---

## 0. Agent brief

**Status:** confirmed by Prinsa on 2026-12-21 (go-ahead to build; decisions D-7 to D-13 taken as proposed). Six PRs.

**Read in this order:** this section → section 5 (decisions) → section 7 (requirements of your PR) → sections 8 and 9 (contracts) → section 10 (UI) → 12.1 (load) → section 13 (steps) → `progress.md`. Task 081's `task.md` holds the rules every epic change already follows (sections 4, 12, 13); they still hold.

**Source of truth:** this file for *what to build*; the code for *how it works today*. Line numbers are as of 2026-12-21 (`feat/epics` at `049e80c70`); search by the named function if they moved.

**Hard rules** (from `CLAUDE.md` and the owner):
1. `companyId` on every query; collections only through `SCHEMA_TYPE`.
2. After every write: a socket event and `removeCache` of what changed. Epic writes go through the existing controller, so they already emit `module: 'epics'`.
3. Every user-visible string in `frontend/src/locales/en.js` (namespaces `Epics`, `QuickCreate`, `AutomationTemplates`), then `npm run i18n:backfill`.
4. Every colour from `tokens.css` and `ah-` classes. An epic's own colour is data: inline `style` binding, as in 081.
5. Comments only for a non-obvious *why*.
6. Conventional Commits (`feat(epics): …`).
7. **Never merge and never push.** Local commits on `feat/epics`, as for 081; Prinsa merges and pushes.
8. No edits to `package.json` version, `CHANGELOG.md`, `docs/API.md`, `docs/api/openapi.json` in a feature PR.
9. Agents keep 081's limits; nothing here gives them delete.
10. Build only the current PR's steps.

**Definition of done for every PR:** as 081 section 0 (tests, lint, `i18n:check`, `style:check`, each AC covered by a test or checked in the running app on a throwaway database, budgets in 12.1 kept, `progress.md` updated, a local commit).

## 1. Summary

Epics can be created from the Epics timeline, from Quick Create and from a new **Epics panel** beside List and Board, and a task can be created straight into an epic from all three. The panel is AlianHub's stand-in for Jira's backlog panel: click an epic to filter, drop tasks on it to add them, drop on "No epic" to take them out. Board cards show the epic. The epic page gains a **Report** with remaining work over time and a forecast. Two automation templates keep an epic's status in step with its tasks.

## 2. Code map: what exists today

| Area | Where | Today |
|---|---|---|
| Epic create (UI) | `frontend/src/views/Projects/EpicsView/EpicsView.vue` `createEpic()` (~:287) | `POST /api/v2/epics { name, projectId, priority: 'medium', ownerUserId: me }`; the create field is shown in both List and Timeline mode, above the switch's content |
| Epic create (API) | `Modules/Epics/controller.js` `createEpic` | New epic takes `sortIndex` = project minimum − 1,000 |
| Timeline | `EpicsView/EpicTimeline.vue` (288 lines), `epicTimeline.js` | Rows follow the list's filters and sort; bar drag and resize emit `dates`; empty state is `Epics.timeline_empty`; "No dates" tray emits `setDates` |
| Open an epic | `EpicsView.vue` `openEpic(epic)` (~:270) | `router.push({ query: { …, epic: id } })` |
| Quick Create | `components/organisms/QuickCreateTask/QuickCreateTask.vue` (549 lines), `quickCreateTask.js` | Mounted once in `App.vue:22`; project and list selects; task type taken from the project's `taskTypeCounts` (first one, or the template's); saves through `taskClass.create({ data: taskPayload(…) })` |
| Open Quick Create | `quickCreateTask.js` `openQuickCreate({ projectId, sprintId, name })` | Callers: `CommandPalette.vue`, `KeyboardShortcuts.vue` |
| Task create with epic | `Modules/Tasks/helpers/taskMongo/create.js:47-69` | Keeps `epicId` only for a live epic of the same project; `epicLinks.epicJoined` counts it and announces the epic |
| Epic picker | `components/molecules/Epics/EpicPicker.vue` | Task detail only; reads the project's live epics |
| Project epics | `components/molecules/Epics/projectEpics.js` | Provided by `Projects.vue`; live + archived names and colours; reloads on `epicsChanged` |
| Epic filter | `views/Projects/composables/epicFilter.js` | Builds the `epicId` query for "is" / "No epic" |
| Group by epic | `views/Projects/composables/epicGroups.js`, `ListGroup.vue`, `KanbanBoard.vue` | Drag between epic groups calls `/epics/assign` |
| Board card fields | `views/Projects/Kanban/BoardView.vue:140` `useViewColumns(…, 'board', cardCatalogue)`; `views/Projects/composables/viewColumns.js` | "Epic" exists for `list` and `table` only |
| Burndown | `Modules/Sprints/burndown.js`; `views/Projects/Reports/BurndownChart.vue` (`ApexChart`) | Done date = latest `Task_Status` history line (else `updatedAt`); counts tasks, points, estimate |
| Epic history | `Modules/Epics/helpers/epicHistory.js` | `Key: 'Task_Epic'` lines carry **names in `Message`, not ids**, so they cannot rebuild who was in an epic when (D-11) |
| Automation templates | `Modules/Automations/templates.js` | `recipe(id, category, trigger, conditions, steps)`; categories `status, assignment, dates, priority, subtasks, forms`; `tests/automation-templates.test.js` holds each to the registry |
| Automation precedent | `Modules/Automations/engine/subtaskTrigger.js` | Publishes `task.subtasks_all_done` once, guarded by a flag claimed with a conditional write |
| Automation actions | `Modules/Automations/engine/actions/` | `addComment, assignTask, createSubtask, notify, runAgent, setPriority, setStatus`; listed in `engine/registry.js` |
| Not related | The **"Epic" task type** (`migrations/lib/taskTypeIcons.js`, a project's `taskTypeCounts`) | Must never be confused with an epic (D-13) |

## 3. Goals and non-goals

**Goals**
- G1. An epic can be made wherever a lead plans: the timeline, Quick Create, beside the task list.
- G2. A task can be made inside an epic without a second step.
- G3. Tasks can be put in and taken out of epics by drag, beside the list, without grouping by epic.
- G4. "When will this epic be done?" is answered by a chart, not a guess.
- G5. An epic's status can follow its tasks without anyone changing it by hand.

**Non-goals (do not build)**
- A Backlog view. The panel lives beside List and Board (D-7).
- A second "summary" field on epics (D-8).
- An epic as a task type, comments or attachments on an epic, cross-project epics (Jira features not in the tutorial; a separate decision).
- Story points as a new field. The report reads `points` where tasks have them (R16), nothing more.
- Automation on epic fields other than status; epic triggers other than R18.
- Swimlanes, timeline date drag, detail page: already built in 081.

## 4. Glossary

| Term | Meaning |
|---|---|
| Epics panel | The side panel beside List and Board (R10) |
| Epic chip | Colour dot + epic name, as in the Epic column (081 R12) |
| Remaining | Tasks of the epic not `isClosedTask`, on a given day |
| Forecast | The day remaining reaches 0 at the close rate of the last 14 days (R16) |
| No epic | `epicId: null`, label `Epics.no_epic` (as 081) |

## 5. Decisions (taken as proposed, 2026-12-21)

| ID | Question | Proposal | Why |
|---|---|---|---|
| D-7 | AlianHub has no backlog: where does the Epics panel live? | A panel at the right of **List** and **Board**, opened from an "Epics" button in the project toolbar; open/closed remembered per person per project in `localStorage` | Those are the views where tasks are planned and dragged; a new Backlog view is a task of its own |
| D-8 | Jira has Epic name and Epic summary | No new field. The **name** is the label (on cards, chips); the **description** is the summary. Quick Create's Epic mode asks for a name and an optional description | Two names for one thing would confuse; the label in Jira exists because its summary is long |
| D-9 | An epic made on the timeline has no dates, so it would land in the "No dates" tray, not on the chart | It gets **start = today, due = today + 13 days** (two weeks), so it appears as a bar the user drags into place. Made from the list or Quick Create, it stays undated as today | Typing on a timeline and seeing nothing appear reads as a failure |
| D-10 | A task needs a list; Jira's "Create work item" on the timeline does not ask | "+ Task" on a timeline row, and "Create task in epic" in the panel, **open Quick Create** with the project and the epic already filled; the user picks the list there (Quick Create already suggests one) | One create form, one set of rules; no second inline task form to keep in step |
| D-11 | `Task_Epic` history has names, not ids, so past membership cannot be rebuilt | The report's scope is the **tasks in the epic now**. A task counts in scope from the later of its creation and its latest `Task_Epic` line; done from its latest `Task_Status` line while it is closed (as the sprint burndown). Tasks that left the epic are not drawn | Exact scope history would need a new event log; the forecast only needs today's scope |
| D-12 | Automations act on tasks; an epic is not a task | New event `task.epic_tasks_all_done`, published **on the task whose close emptied the epic**; new action `set_epic_status` that changes the epic of the rule's task. Two templates in a new `epics` category | Same shape as `task.subtasks_all_done`; no new kind of entity in the engine |
| D-13 | Projects can have a task type called "Epic" | Quick Create gets a separate **Task / Epic** switch above the form; the task type select is untouched and an "Epic" task type stays a task | Mixing them would make two different things share one name in one form |

## 6. User stories

1. As a lead, on the timeline I type a name and an epic appears as a bar I can drag.
2. As a lead, I press `C` anywhere, switch to Epic, and make an epic for the project I am in.
3. As a member, I make a task from Quick Create and put it in an epic in the same form.
4. As a lead, on an epic's timeline row I click "+ Task" and the task is created in that epic.
5. As a lead, in List I open the Epics panel, drag ten tasks onto "Checkout redesign", and drag one wrong task onto "No epic".
6. As anyone, I click an epic in the panel and see only its tasks; I click it again and see all.
7. As anyone, I see on each Board card which epic it belongs to.
8. As a lead, I open an epic's Report and see when it should finish at the current pace.
9. As a lead, I switch on "Close the epic when its last task is done" and stop doing it by hand.

## 7. Requirements

**MUST** unless marked SHOULD.

### PR 1 — Quick Create: epic field and Epic mode
- **R1 Epic field.** Quick Create shows an "Epic" select under the list select when the chosen project has at least one live epic: "No epic" (default) and the project's live epics in manual order with their colour dot. It reloads when the project changes. The saved task carries `epicId`; the server already keeps only a live epic of that project (`taskMongo/create.js`). The choice is not remembered between opens, unless the form was opened with an epic (R2). → AC-1.1
- **R2 Open with an epic.** `openQuickCreate({ projectId, sprintId, name, epicId })` fills the epic; the Epic select shows it chosen. Used by R9 and R13. → AC-1.2
- **R3 Epic mode.** A "Task / Epic" switch at the top of Quick Create (D-13), shown only when the person has `task.task_create` on the chosen project. Epic mode shows project, name (≤ 120) and an optional description, hides list, assignee, due date, template and task type, and saves with `POST /api/v2/epics { name, description, projectId, priority: 'medium', ownerUserId: me }` (D-8). On success a toast "Epic created" with "Open" (goes to `?tab=EpicsView&epic=<id>` of that project). Enter creates; "Create another" keeps the form open, as for tasks. The switch is remembered for the session only. → AC-1.3
- **R4 Server.** `createEpic` accepts an optional `description` (≤ 10,000 characters, stored as given, escaped where shown, like `PUT description`). → AC-1.3

### PR 2 — Timeline: create, open, add a task
- **R5 "+ New epic" on the timeline.** In Timeline mode, the create field of `EpicsView.vue` is replaced by a "+ New epic" row at the top of the chart (people with `task.task_create`, not in Archived). Clicking it turns the row into a name input; Enter creates with D-9 dates and keeps the input open for the next; Escape closes it. The new epic's bar is scrolled into view. → AC-2.1
- **R6 Empty timeline.** With no epics at all (not "no match"), the timeline shows the same input focused, with the placeholder "Name your first epic". → AC-2.1
- **R7 Insert between rows.** In **manual** sort with no filter or search (the same rule as 081's drag order), hovering the gap between two rows shows a "+"; clicking it opens the input there, and the new epic is created with `sortIndex` halfway between its neighbours. `POST /api/v2/epics` accepts an optional numeric `sortIndex`. Other sorts show no "+". → AC-2.2
- **R8 Open from the timeline.** A click (not a drag: `snappedBack` already tells the two apart) on a bar, or on a row's name, opens the epic's detail page (`openEpic`). Enter on a focused bar does the same; the arrow keys still move it. Read-only people can open too. → AC-2.3
- **R9 "+ Task" on a row.** Hovering or focusing a row shows "+ Task" beside its name (people with `task.task_create`; not for archived epics). It opens Quick Create with the project and the epic (R2, D-10). → AC-2.4

### PR 3 — Epics panel in List and Board
- **R10 Panel.** An "Epics" toggle in the project toolbar of List and Board opens a panel at the right (D-7), 280 px wide, below the toolbar, closed by default; open/closed kept in `localStorage` under `epics.panel.<user>.<project>`. At under 768 px it opens as a sheet over the view. Contents, all from `projectEpics.js` (no new request): "All tasks", every live epic in manual order (colour dot, name, status, a thin progress bar with `done/total`), then "No epic" with its count. A search box filters the names when there are more than 8 epics. → AC-3.1
- **R11 Filter by click; drop to assign.** Clicking an epic, or "No epic", applies 081's Epic filter (R11 of 081) with that one value, replacing an existing Epic filter row and keeping the other filter rows; the entry shows as selected; clicking it again, or "All tasks", removes the Epic row. Dropping one task, or the ticked tasks, from the List or Board onto an epic calls `/epics/assign` (one) or `/epics/assign-many` (several); onto "No epic" with `epicId: null`. The epic highlights while a task is dragged over it. A drop is refused with the server's message (archived, other project). Read-only people can filter, not drop. → AC-3.2
- **R12 Create from the panel.** A "+ New epic" input at the top of the panel's list (people with `task.task_create`), same call as the Epics list. → AC-3.3
- **R13 Row menu.** A ⋯ on each epic: "Create task in epic" (Quick Create with project and epic, R2), "Mark as done" (`PUT status: 'done'`; shown when the status is not `done`), "Open epic" (`?tab=EpicsView&epic=<id>`), "Edit" (opens the epic in the Epics tab with its form). Read-only people see "Open epic" only. → AC-3.3

### PR 4 — Epic on Board cards
- **R14 Card label.** "Epic" joins the Board's card fields (`viewColumns.js` catalogue for `board`), **shown by default** for new and reset card settings, so it can be hidden like any field. The card shows the epic chip (colour dot + name, cut with an ellipsis at the card width; archived epics too, as the Epic column does); a click opens the epic. No chip when the task has no epic. → AC-4.1

### PR 5 — Epic report
- **R15 API.** `GET /api/v2/epics/:id/report` (READ; same visibility as the summary: tasks in lists hidden from the caller are left out, someone who may not list tasks gets `days: []`). Returns `{ from, to, days: [{ day, scope, done, remaining, scopePoints, donePoints }], rate, forecast }`. Range: from the epic's `startDate`, else the earliest in-scope day of its tasks, else its creation day; to today, or the due date if later; at most **365 days** (older days are cut at the start). Days are in the caller's time zone (081's rule for overdue). Built per D-11 from one read of the epic's tasks and one read of their `Task_Status` and `Task_Epic` history lines. → AC-5.1
- **R16 Rate and forecast.** `rate` = tasks closed per day over the last 14 days (in-scope tasks whose done day falls in that window ÷ 14). `forecast` = today + `ceil(remaining / rate)` days, or `null` when `rate` is 0 or nothing remains (then the UI says "No forecast: nothing closed in the last 14 days" or "All tasks done"). Points are summed from `task.points` where set (SHOULD: a Tasks / Points switch on the chart, shown only when any task has points). → AC-5.1
- **R17 Report on the detail page.** The epic page gets a "Tasks | Report" switch above its task table. Report shows a line chart (remaining, scope, done) with a dashed line from today to the forecast date and a marker on the due date, the forecast date in words ("At this pace: Feb 14"), and "Due date is 9 days before the forecast" when the forecast passes the due date. The chart loads lazily, in its own chunk, only when Report is opened. → AC-5.2

### PR 6 — Epic automation (SHOULD)
- **R18 Event.** `task.epic_tasks_all_done`: published once when a status change, a task leaving the epic, or a delete leaves the epic with at least one task and none open; published on the task of that change (D-12). Guarded like `subtaskTrigger.js`: the epic holds `tasksAllDone: true` while it has fired, claimed by a conditional write; cleared when one of its tasks is open again or a task joins it open. Listed in `engine/registry.js` with its sentence words. → AC-6.1
- **R19 Action.** `set_epic_status { status: open | in_progress | done | cancelled }` changes the epic of the rule's task through the epic update path (same 409 on an archived epic, same socket event, audit as the rule's actor). Skipped, with a run log line, when the task has no epic. Allowed only for rules whose owner has `task.task_create` on the project. → AC-6.1
- **R20 Templates.** New category `epics` in `templates.js` with two recipes: `epic_all_done_close` (trigger `task.epic_tasks_all_done` → `set_epic_status done`) and `epic_task_reopened` (trigger `task.status_changed`, condition changed from a closed status and the task's epic is `done` → `set_epic_status in_progress`). The condition "the task's epic status is" is a new condition field `epicStatus`. → AC-6.2

## 8. Data contract

`epics` gains one field (no migration; missing reads as `false`):

```js
tasksAllDone: { type: Boolean, required: false },
```

`POST /api/v2/epics` gains optional `description` (R4) and `sortIndex` (R7, a finite number). No new index: the report reads by `{ ProjectID, epicId }` (081's index) and history by `TaskId`.

## 9. API contract

| PR | Route | Guard / agent action | Body / query | `data` |
|---|---|---|---|---|
| 1, 2 | `POST /api/v2/epics` | as today, `epic.create` | adds `description?`, `sortIndex?` | `Epic` |
| 5 | `GET /api/v2/epics/:id/report` | READ (`ofEpic`) | — | `{ from, to, days: [{ day: 'YYYY-MM-DD', scope, done, remaining, scopePoints, donePoints }], rate, forecast: 'YYYY-MM-DD' \| null }` |

Errors as 081 section 10; new: `sortIndex` not a finite number → 400 "sortIndex must be a number."; description over the limit → 400.

## 10. UI changes

Every string under `Epics` (or `QuickCreate`, `AutomationTemplates`); tokens and `ah-` classes; dark mode and 390 px; keyboard reachable.

### New screens

| # | Screen | Where | PR |
|---|---|---|---|
| N1 | Quick Create: Task / Epic switch, Epic mode | `QuickCreateTask.vue` | 1 |
| N2 | Timeline create row, insert "+", row "+ Task" | `EpicTimeline.vue` | 2 |
| N3 | Epics panel | New `components/molecules/Epics/EpicsSidePanel.vue`; mounted by `ListView.vue` and `BoardView.vue` | 3 |
| N4 | Epic report | New `EpicsView/EpicReport.vue` (lazy), `Modules/Epics/report.js` | 5 |
| N5 | Automation template cards (category Epics) | Template gallery, from `templates.js` | 6 |

### Existing screens that change

| # | Screen | Today | After | PR |
|---|---|---|---|---|
| C1 | Quick Create | No epic | Epic select (R1) | 1 |
| C2 | Epics tab create field | Shown in List and Timeline | List only; Timeline uses its own row (R5) | 2 |
| C3 | Timeline bar click | Nothing | Opens the epic (R8) | 2 |
| C4 | Project toolbar (List, Board) | No panel | "Epics" toggle (R10) | 3 |
| C5 | Board card | No epic | Epic chip (R14) | 4 |
| C6 | Epic detail | Tasks only | Tasks / Report switch (R17) | 5 |

## 11. Permissions

| Action | Viewer | Member (`task.task_create`) | Agent |
|---|---|---|---|
| Panel: see, filter by click; open epic; report | yes | yes | read |
| Create epic (timeline, Quick Create, panel) | — | yes | `epic.create` |
| Drop tasks on epics, "Mark as done" | — | yes | `epic.assign` / `epic.update` |
| Automation `set_epic_status` | — | rule owner needs it | — |

## 12. Non-functional requirements

- Multi-tenant and privacy as 081: `companyId` on every read; the report leaves out tasks in lists hidden from the caller.
- Every new write goes through an existing epic write path, so 081's socket events, audit and archive rules apply unchanged.

### 12.1 Load this feature adds

Sizing as 081: 200 epics, 20,000 tasks, 5,000 in epics; one epic of 1,000 tasks.

| Where | Extra load | Budget |
|---|---|---|
| Quick Create epic select | One `GET /api/v2/epics?projectId=` per project change while the form is open | Only when the project has epics in the cached list or the form opens; no request in Epic mode |
| Epics panel | None: `projectEpics.js` is already loaded | Panel render < 16 ms at 200 epics; no per-epic request |
| Board card chip | None: names from `projectEpics.js` | No change to Board's request count |
| Report | 1 task read (indexed) + 1 history read by `TaskId` | p95 < 500 ms at 1,000 tasks in one epic; one call per Report open |
| Automation event | One extra count of open tasks in the epic on a status change of a task that has an epic | Only for tasks with `epicId`; no work for tasks without |
| Bundle | Report chart in its own lazy chunk | `project-epics` chunk stays < 40 KB gzipped |

## 13. Implementation plan

Order: PR 1 first (PR 2 and PR 3 use R2). PR 4–6 in any order after.

### PR 1 — `feat(epics): epic in quick create` (R1–R4)
1. `createEpic`: optional `description` (and `sortIndex`, used by PR 2) with checks in `epicRules.js`.
2. `quickCreateTask.js`: `epicId` in the state and `openQuickCreate`; cleared on close.
3. `QuickCreateTask.vue`: Epic select (project's live epics), `epicId` in `taskPayload`; Task / Epic switch and Epic mode.
4. i18n, tests. Done when: AC-1.1–1.3.

### PR 2 — `feat(epics): create and open epics on the timeline` (R5–R9)
1. `EpicTimeline.vue`: create row, empty-state input, insert "+" in manual order, click to open, row "+ Task"; `EpicsView.vue` passes `canCreate`, `manualOrder`, handles `create`, `open`, `addTask`.
2. D-9 dates in a helper in `epicTimeline.js` (unit-tested); `sortIndex` between neighbours.
3. i18n, tests. Done when: AC-2.1–2.4.

### PR 3 — `feat(epics): epics panel in list and board` (R10–R13)
1. `EpicsSidePanel.vue` reading `projectEpics.js`; toolbar toggle; `localStorage` state.
2. Click to filter through the existing filter state (`useProjectSearch`), replacing only the Epic row.
3. Drop targets: List rows and Board cards already drag; add the panel as a drop zone that calls assign / assign-many (ticked tasks when the dragged task is ticked).
4. Create input and row menu.
5. i18n, tests. Done when: AC-3.1–3.3.

### PR 4 — `feat(epics): epic on board cards` (R14)
1. `viewColumns.js`: `epic` in the board catalogue and its defaults; card cell in `BoardViewDisplayCardComponent.vue` using the same chip as `TaskColumnCell.vue`.
2. Tests. Done when: AC-4.1.

### PR 5 — `feat(epics): epic report` (R15–R17)
1. `Modules/Epics/report.js` (pure day maths, unit-tested) and the route before `/:id`; reuse the history reading of `Modules/Sprints/burndown.js` (move the shared part to a helper if it is copied).
2. `EpicReport.vue` (lazy, `ApexChart`), the Tasks / Report switch in `EpicDetail.vue`.
3. Route in `tests/agent-rest-route-actions.test.js` lists if flagged. Done when: AC-5.1–5.2.

### PR 6 — `feat(automations): epic status automation` (R18–R20)
1. `Modules/Automations/engine/epicTrigger.js` modelled on `subtaskTrigger.js`; `tasksAllDone` claim and clear.
2. `engine/actions/setEpicStatus.js` through the epic update helper; registry entries; `epicStatus` condition field.
3. Two recipes in `templates.js`, category `epics`, i18n keys.
4. Tests. Done when: AC-6.1–6.2.

### Docs PR into `staging` after merges (Prinsa merges)
`npm run version:log`, `npm run api:doc` (new route in PR 5), tick `progress.md` (Rule 4). A help article update ("Epics": the panel, Quick Create, Report).

## 14. Tests to write

| PR | File | Cases |
|---|---|---|
| 1 | `tests/epic-create-fields.test.js` | `description` and `sortIndex` stored; bad `sortIndex` and over-long description refused |
| 1 | `tests/quick-create-epic.test.js` | `openQuickCreate` keeps `epicId`; close clears it; payload carries `epicId` only in Task mode |
| 2 | `tests/epic-timeline-create.test.js` | D-9 dates; `sortIndex` halfway between neighbours, and at the top / bottom |
| 3 | `tests/epic-panel.test.js` | Click builds a one-value Epic filter and keeps other rows; second click removes it; drop of one / ticked tasks picks assign or assign-many |
| 5 | `tests/epic-report.test.js` | Days from start to today / due, 365-day cap, time zone; scope from creation or `Task_Epic`; done from `Task_Status` only while closed; hidden lists left out; rate and forecast, `null` cases; points sums |
| 6 | `tests/automation-epic-trigger.test.js` | Fires once when the last open task closes, leaves or is deleted; not for an empty epic; fires again after a reopen; two closes together fire once; `set_epic_status` skips a task with no epic and is refused on an archived epic |
| 6 | `tests/automation-templates.test.js` (extend) | The two recipes match the registry |

## 15. Acceptance criteria

**PR 1**
- [ ] AC-1.1 Quick Create shows the chosen project's live epics; a task made with one is in that epic (Epics list count up by one, task detail shows it).
- [ ] AC-1.2 Opened with an epic, Quick Create shows it chosen.
- [ ] AC-1.3 Switched to Epic, Quick Create makes an epic with name and description in the chosen project; people without `task.task_create` there see no switch.

**PR 2**
- [ ] AC-2.1 "+ New epic" on the timeline, and typing into an empty timeline, make an epic that shows at once as a two-week bar from today.
- [ ] AC-2.2 In manual order, "+" between two rows makes an epic that stays between them after a reload; other sorts show no "+".
- [ ] AC-2.3 Clicking a bar or a row name opens the epic; dragging a bar still only changes its dates.
- [ ] AC-2.4 "+ Task" on a row opens Quick Create with that project and epic; the task made is in the epic.

**PR 3**
- [ ] AC-3.1 The Epics toggle opens the panel in List and Board; it stays open over a reload; 390 px shows it as a sheet.
- [ ] AC-3.2 Clicking an epic shows only its tasks and keeps other filters; clicking again shows all. Dropping a task, or five ticked tasks, on an epic puts them in it for everyone; dropping on "No epic" takes them out. Viewers cannot drop.
- [ ] AC-3.3 An epic can be created, a task created in it, and the epic marked done from the panel.

**PR 4**
- [ ] AC-4.1 Board cards show the epic chip by default; hiding the field hides it; clicking it opens the epic.

**PR 5**
- [ ] AC-5.1 The report's last day matches the epic's current progress (`done/total`); a task closed yesterday lowers yesterday's remaining; forecast follows R16.
- [ ] AC-5.2 Report opens from the epic page in its own chunk; it shows forecast and due date; within the 12.1 budget at 1,000 tasks.

**PR 6**
- [ ] AC-6.1 With the template on, closing an epic's last open task sets the epic to Done once; reopening a task and closing it again sets it again.
- [ ] AC-6.2 Both templates appear under "Epics" in the gallery and can be switched on.

## 16. Risks

| Risk | Mitigation |
|---|---|
| "Epic" in Quick Create mixed up with the "Epic" task type | Separate switch, task type select unchanged (D-13); the switch's help text says what an epic is |
| Drag onto the panel fights the List / Board drag libraries | The panel is a drop zone only; it starts no drag; tested in both views (AC-3.2) |
| Report scope differs from what the epic held in the past | D-11 written in the report's help line: "Tasks in this epic now" |
| Automation fires twice when two tasks close together | Conditional claim of `tasksAllDone`, as `subtaskTrigger.js` |
| Timeline dates on create surprise people who wanted none | Only on the timeline (D-9); the bar can be dragged or the dates cleared in the form |

## Resources
- Jira epics tutorial: https://www.atlassian.com/agile/tutorials/epics (read 2026-12-21; the source of the 17 features).
- `Tasks/active/081-epics-page/task.md`: the epics feature this builds on, its rules, contracts and decisions D-1 to D-6.
