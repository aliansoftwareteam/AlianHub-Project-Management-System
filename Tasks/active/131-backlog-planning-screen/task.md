---
id: 131
title: Backlog planning screen — plan sprints by dragging tasks from the backlog
status: active
priority: high
depends_on: [081]
created: 2026-12-23
---

# Backlog planning screen (full PRD)

Status: **approved by Prinsa on 23 December 2026; in progress.** The feature comes in 3 PRs (PR 1 to PR 3). Each PR is useful on its own. Decisions D-1 to D-6 are at the end; they come from a reading of the code (`feat/epics` at `13cc5afb0`, 23 December 2026). Nothing was checked in the running app.

## The feature at a glance

### What the backlog planning screen is

The **backlog** is the list of all work still to be done. A **sprint** is a fixed stretch of time, such as two weeks, with the work chosen for it. Today they are separate lists, so planning means opening one list after another and moving tasks through a dialog. This PRD puts them on **one screen**, where tasks are dragged from the backlog into a sprint:

| Screen | What the user does there |
|---|---|
| **Backlog tab: backlog** | Sees all open work in one agreed order; searches, filters, reorders, adds a task |
| **Backlog tab: sprints** | Sees the running and upcoming sprints with their dates, goal and totals; drops tasks in; creates, starts and completes a sprint |
| **Task row** | Ticks several tasks and drags them together; opens the task; changes its points; uses "Move to…" without a mouse |

**Example:** the backlog has 60 tasks. In Monday's meeting the team drags the 12 most important into "Sprint 8". Its total goes from 0 to 34 points as they drop, and the lead presses **Start sprint** on the same screen.

**Why it matters:** planning meetings are quicker, because everything is on one screen; the most important work goes into the sprint first; the team sees how big a sprint is before it starts.

### How much is built today

The backlog is **partly built**: the server has a backlog list, the whole sprint lifecycle and a bulk move. The planning screen, dragging between lists, live totals and one saved order do not exist. Of this PRD's 16 requirements: **0 complete, 6 partly there (R4, R6, R12, R13, R15, R16) and 10 new**.

| Part | Today | What changes |
|---|---|---|
| Backlog list | **Built** on the server: one list per project (`ensureBacklog`), but no screen calls it | Shown in the Backlog tab (R2, R5) |
| Sprint set up, start, complete, report | **Built** (`/api/v2/sprints/*`) | Reached from the planning screen (R13) |
| Move many tasks | **Built** (`bulkMove`) | Used when tasks are dropped (R6) |
| Sprint totals | **Partly**: computed only when a sprint starts or completes | Read at any time for every open sprint (R4) |
| Create a sprint | **Partly**: make a list, then "Make it a sprint" | One step, with a suggested name and dates (R12) |
| Story points | **Built** in the task and the List column | Edited in the planning row too (R15) |
| Velocity | **Built**, shown in Reports only | A hint beside the sprint's points (R16) |
| Backlog tab, drag between lists | **Not built** | R1, R3, R5–R9 |
| One order across statuses | **Not built** | R8 |
| Undo, live updates on this screen | **Not built** | R10, R11 |

Parts that exist and should be reused, not rebuilt: `SprintSetupModal.vue`, `CloseSprintStep.vue`, `SprintStateChip.vue`, `StoryPoints.vue`, `sprintActions.js`, `listMenu.js`, `bulkReport`, `useTaskSelection`, `vuedraggable` and the project tabs catalogue (details in section 2).

---

## 1. Summary

Every project gets a **Backlog** tab. The backlog is on the left and the open sprints are on the right. One task, or several ticked tasks, can be **dragged into a sprint**, and both totals change at once. The backlog keeps **one order** that everyone sees. A sprint can be **created, started and completed** from the same screen, and its points can be compared with what the team usually finishes. A task still lives in **exactly one list**.

## 2. The problem today

| Topic | Today (code on `feat/epics`) |
|---|---|
| Where the backlog is | A plain list. It appears only after a sprint is completed into it (`Modules/Sprints/scrum.js` `resolveDestination`); the frontend never calls `POST /api/v2/sprints/backlog` |
| Seeing backlog and sprints together | No screen shows them side by side with totals |
| Moving a task to a sprint | The task's Move, or tick and use the bulk bar's List button (`ListBulkBar.vue`) |
| Sprint size | Tasks, points and time are summed only at start and completion (`scrumRules.js` `summariseCommitment`) |
| Order | One position per group: status, assignee, priority or due date (`groupByStatusIndex`, …). It is cleared when that value changes, so a backlog has no order of its own |
| Starting a sprint | Only from the list's ⋯ menu |
| Viewer opens the backlog | `POST /sprints/backlog` asks only for read access, yet makes the list when there is none |
| Move into a closed sprint | Accepted: `bulkMove` and `listOf` (`taskWritePlacement.js`) do not check the sprint's state |

What AlianHub already has that this screen can build on:

- Sprint rules: `deriveState`, `nextSprintName`, `computeWindow` (`Modules/Sprints/scrumRules.js`).
- `bulkMove` (`Modules/Tasks/helpers/taskMongo/bulk.js`): carries subtasks, keeps list counts, reports skipped tasks.
- `velocityFor` (`Modules/AgileReports/velocity.js`): points finished in closed sprints, leaving out private ones.
- Private lists: `canSeeSprint` and `requireSprintAccess` (`sprintVisibility.js`).
- Project tabs: `Modules/projectTabs/catalogue.js` adds a new tab to every company by itself, as for Epics.

## 3. Goals and non-goals

**Goals**

- G1. The backlog and the open sprints are visible together.
- G2. Filling a sprint takes one drag, for one task or many.
- G3. A sprint's size is always visible and always right.
- G4. The team has one agreed order of importance.
- G5. A sprint can go from empty to started without leaving the screen.

**Non-goals (do not build)**

- Capacity and time off per person (feature 2 of the agile list; the sprint header leaves room for it).
- Sprints that open and close on their own (feature 9).
- Planning poker, WSJF / RICE scores, Definition of Ready (features 7, 13, 6).
- Planning across projects (feature 15).
- More than one running sprint per project.
- ~~The Epics side panel on this screen.~~ Built on 24 December 2026 at Prinsa's request, with status and assignee in the row, a Start / Complete button on the sprint and the type of a new task (`progress.md`).
- Any change to the order of tasks in List and Board.

## 4. Users and roles

| Who | What they do here |
|---|---|
| Viewer (read-only role, a guest by default) | Sees the backlog, sprints and totals; searches and filters |
| Member who can move tasks (`task.task_move`) | All of the above, plus drag, reorder, "Move to…" and undo |
| Member who can create tasks (`task.task_create`) | Adds tasks to the backlog or a sprint |
| Lead who can create lists (`project.project_sprint_create`) | Sets up the backlog; creates, sets up, starts and completes sprints |
| AI agent | Reads the plan, and moves tasks under its existing rules; **never reorders or starts a sprint** |

## 5. Key ideas

**Sprint state:** `planned`, `active`, `overdue` (worked out from the end date, not stored) and `closed`. Nothing new is added.

**How a task travels:**

```
new task --> BACKLOG --drag--> SPRINT (planned) --start--> SPRINT (active) --complete--> CLOSED
                ^                   |                            |
                +---- drag back ----+                            |
                +------------ unfinished work (at completion) ---+
```

- Dropping into a running sprint is allowed and shows "Added after start" (D-5).
- A closed sprint accepts no tasks. Completing it archives its list; it is found under **Completed sprints** on this screen (changed on 24 December 2026, see `progress.md`).
- Subtasks always travel with their parent; they are not rows of their own.

**Definitions:**

| Term | Meaning |
|---|---|
| Section | The backlog, or one sprint, on this screen |
| Backlog | The project's list with `isBacklog: true`, or another plain list chosen in the source picker (D-1) |
| Open sprint | A list with `isScrum: true` that is planned, active or overdue |
| Total | Tasks, points and estimated time of the section's top-level tasks; the same rule as the commitment stored when a sprint starts |
| Finished task | `statusType` is `close`, as in the sprint report and burndown |
| Plan order | `planIndex`; a task without one comes last, oldest first |
| Usual pace | Average points finished in the last 3 closed sprints |

## 6. User stories

1. As a lead, I open **Backlog** and see the open work and the next sprints side by side.
2. As a lead, I drag a task, or 12 ticked tasks, into a sprint and see its total change.
3. As a lead, I drag a task up the backlog, so the most important work is on top for everyone.
4. As a lead, I create the next sprint and start it without another screen.
5. As a lead, I compare the sprint's points with what the team usually finishes.
6. As a member, I type a name and the task is in the backlog.
7. As a member, I set a task's points in its row during the meeting.
8. As a keyboard or phone user, I move a task with "Move to…".
9. As anyone, I undo a move I made by mistake.
10. As a viewer, I see the plan but cannot change it.

## 7. Functional requirements

### PR 1 — Backlog tab: backlog, sprints and totals

- **R1 Tab.** `BacklogView` in the project tabs (its own lazy chunk `project-backlog`, full width). People add it from "+ View"; no project gets it by itself.
- **R2 Read the plan.** `GET /api/v2/sprints/planning` returns the backlog, the other plain lists for the source picker (D-1) and the open sprints: running first, then planned by start date, undated last. It never makes a list. Private lists the person cannot open are left out, with their totals.
- **R3 Read a section's tasks.** `GET /api/v2/sprints/planning/tasks` returns 50 top-level tasks a page in plan order. Search by name or key, and filters by assignee, epic, priority and type, run on the server. Finished tasks are left out of the backlog (D-6).
- **R4 Totals.** Every section shows tasks, points and estimated time for the **whole** section, not only the loaded or filtered rows, and names what is missing: "3 without points". The total just before **Start sprint** equals the commitment the start stores.
- **R5 Screen.** Backlog left, sprints right, each scrolling alone (D-4). Row: tick box, key, name, type, priority, epic, assignees, points, status; a click opens the task. Sprint header: name, state, dates, goal, totals, collapse. The Backlog list is made when a lead first opens the tab; others see who can set it up (D-2).

### PR 2 — Plan by dragging

- **R6 Drag to move.** Dropping a task on another section moves it with `bulkMove`. If the dragged row is ticked, all ticked rows move. Subtasks go along.
- **R7 At once, and honest.** Rows and both totals change on the drop. If the server refuses or skips a task, its row goes back, the totals are corrected and a message says why. **Note:** `bulkMove` accepts a closed sprint today; this PR makes it refuse, which also changes the bulk bar.
- **R8 Order.** Dropping at a place saves that place with `POST /api/v2/sprints/planning/rank`. While a search or filter is on, reordering is off and says so; moving to another section still works and puts the task last.
- **R9 Move without a mouse.** "Move to…" on each row lists the backlog, every open sprint, Top and Bottom. It works by keyboard and touch, and the result is announced to screen readers.
- **R10 Undo.** After a move, "Undo" is shown for 6 seconds and puts the tasks back, as the bulk bar does.
- **R11 Live updates.** When someone else moves, edits, adds or deletes a task, the sections and totals follow without a reload, read again at most once every 800 ms.

### PR 3 — Run the sprint from here

- **R12 Create a sprint.** "New sprint" suggests the next name and dates, then makes the list and turns it into a sprint. If only the first step works, a message says so and offers the sprint settings.
- **R13 Sprint actions.** Sprint settings, **Start sprint** and **Complete sprint** use the existing dialogs and rules, including one running sprint per project. The menu comes from `listMenu.js`, so rights match the project tree.
- **R14 Add a task.** A field at the foot of each section creates a task there; Enter saves and keeps the field open.
- **R15 Points in the row.** The existing picker with the project's scale; the total changes at once.
- **R16 Usual pace (SHOULD).** The header shows "34 points · usually finishes 28". Hidden when no closed sprint can be measured. It never blocks.

## 8. Data model

Add to `tasks`:

```js
planIndex: { type: Number, required: false },
```

No migration needed: a task without `planIndex` sorts last, oldest first. The first reorder in a section numbers all its tasks 65,536 apart; a later drop takes the middle of its two neighbours, and the section is numbered again when the gap falls below 1. A task moved without a place (bulk bar, sprint completion) loses its old `planIndex`.

Index: add `{ sprintId: 1, planIndex: 1 }` on tasks. No change to `sprints`.

## 9. API

New routes are under `/api/v2/sprints` (the existing auth prefix). Response `{ status, statusText, data }`.

| PR | Route | Who | Returns |
|---|---|---|---|
| 1 | `GET /api/v2/sprints/planning?projectId=` | viewer | backlog, sprints, source lists; from PR 3 also the usual pace and the suggested next sprint |
| 1 | `GET /api/v2/sprints/planning/tasks?sprintId=&skip=` | viewer | ≤ 50 tasks, total, whether there are more |
| 1 | `POST /api/v2/sprints/backlog` | lead makes it; viewer only reads it | the backlog list |
| 2 | `POST /api/v2/sprints/planning/rank` | member (no agent) | the new `planIndex` of each task |
| 2 | `POST /api/v2/tasks/bulk` (`bulkMove`) | as today | as today; new refusal for a closed sprint |
| 3 | `POST /api/v2/sprints/scrum`, `/start`, `/complete` | as today | as today |

Each section carries `name`, `goal`, `state`, `startDate`, `endDate` and `totals { tasks, points, minutes, done, donePoints, withoutPoints }`. `rank` takes `{ sprintId, taskIds, beforeId?, afterId? }`.

Errors on the new routes:

| When | HTTP | Message |
|---|---|---|
| Bad id or body | 400 | what is wrong |
| Task or neighbour not in that section | 400 | "That task is no longer in this list." |
| Not visible / another company | 404 | the guard's usual message |
| No right to write | 403 | the guard's usual message |
| Move into a closed sprint | 409 | "That sprint is already completed. Pick one that is still open." |

## 10. Screens

Every string under a new `Backlog` namespace in `en.js` (the tab name under `ViewList`); only tokens and `ah-` classes; works in dark mode and at 390 px; reachable by keyboard.

**New screens**

| # | Screen | What the user sees | PR |
|---|---|---|---|
| N1 | **Backlog pane** | Source picker, search, filters, total; rows as in R5; "Show more" | 1 |
| N2 | **Sprints pane** | One card per open sprint: header (R5), rows, "Drop here" when empty | 1 |
| N3 | **Dragging** | A count when several tasks are dragged; the target section lights up; a line marks the place | 2 |
| N4 | **"Move to…" menu** | Backlog, open sprints, Top, Bottom | 2 |
| N5 | **New sprint** | Name, start, duration, goal, already filled with suggestions | 3 |
| N6 | **Empty states** | "The backlog is empty", "No sprints yet", "Nothing matches", and who can set up the backlog | 1 |

**Screens that change**

| # | Screen | Today | After | PR |
|---|---|---|---|---|
| C1 | "+ View" menu | No Backlog | "Backlog" with a description and icon | 1 |
| C2 | Bulk bar in List and Table | Can move tasks into a closed sprint | Refused with a reason | 2 |

## 11. Permissions

| Action | Viewer | Member | Lead (`project.project_sprint_create`) | Agent |
|---|---|---|---|---|
| See tab, sections, totals; search, filter | yes | yes | yes | reads |
| Move tasks | — | `task.task_move` or `task.task_status`, as `bulkMove` today | same | its existing rules |
| Reorder | — | `task.task_move` | same | never |
| Add a task | — | `task.task_create` | same | its existing rules |
| Change points | — | as in List | same | its existing rules |
| Make the backlog; create, set up, start, complete a sprint | — | — | yes | never on these routes |

Access comes from the project (`requireProjectAccess`) and, for private lists, from `requireSprintAccess`. In a closed project everything is read only.

## 12. Non-functional requirements

- **Multi-tenant:** `companyId` on every query; `rank` checks that every task is in the section.
- **Privacy:** names, tasks and totals of a private list never reach someone it is not shared with.
- **Reliability:** a move that fails halfway leaves each task in one list; the screen reads the sections again.
- **Two people at once:** the last reorder wins, and both see the same order after the live update.
- **Accessibility:** everything a drag does can be done from the keyboard.

**Load (estimates, not measurements).** A large project: a backlog of 2,000 tasks and 10 open sprints of 100 tasks.

| Where | Extra load | Limit |
|---|---|---|
| Open the tab | 1 list query + 1 aggregation for all totals | p95 < 400 ms; no query per sprint |
| A section's tasks | 1 page query | ≤ 50 rows; p95 < 300 ms |
| Drop | 1 `bulkMove` + 1 `rank` | Shown in < 100 ms, before the server answers |
| First numbering | 1 bulk write | Once per section, also for 2,000 tasks |
| Live updates | Changed sections and totals read again | At most once every 800 ms |
| Browser bundle | One lazy chunk `project-backlog` | < 40 KB gzipped; nothing loaded for people who never open the tab |

`bulkMove` moves tasks one after another, so its time for 12 and 50 tasks is measured in PR 2.

## 13. Success measures

After 30 days of dogfooding: sprints are filled from the Backlog tab rather than the bulk bar; every sprint that starts has its tasks chosen before the start; no one reports a wrong total or a lost task.

## 14. Rollout

PR 1 is useful alone as a read-only plan. The feature is announced when PR 1–3 are all in. A help article ("Plan a sprint", in `docs-site/user-guide/lists-and-sprints.md`) and release notes follow PR 3. Sprint capacity (feature 2) builds on this screen next.

## 15. Risks

| Risk | Mitigation |
|---|---|
| The screen is empty in projects that keep work in plain lists | The source picker (D-1) |
| A total is wrong because only 50 rows are loaded | Totals always come from the server for the whole section (R4) |
| Moving many tasks is slow | Rows change at once; time measured in PR 2 |
| A move sends a short "deleted" event (`leftBecause: MOVED` in `mongo_helper.js`) and the row flickers | The screen ignores it for moves; a test covers it |
| Refusing closed sprints changes the bulk bar | Tested there too, with a clear message |
| The new order confuses people who sort the List | It is used only on this screen |

## 16. Acceptance criteria

**PR 1**

- [x] AC-1.1 "Backlog" can be added from "+ View" in new and existing companies, and shows the backlog and open sprints together.
- [x] AC-1.2 Each section's tasks, points and time are right with more than 50 tasks, and equal the commitment stored by **Start sprint**.
- [x] AC-1.3 A backlog of 200 tasks loads page by page; search and filters also find tasks that are not loaded yet.
- [x] AC-1.4 The source picker shows another plain list in place of the backlog.
- [x] AC-1.5 A private sprint is invisible to people it is not shared with; a viewer opening the tab makes no list and sees no editing controls.
- [x] AC-1.6 i18n, style checks and tests pass; the tab works in dark mode and at 390 px; it is a separate lazy chunk under 40 KB gzipped.

**PR 2**

- [x] AC-2.1 Dragging 12 ticked tasks into "Sprint 8" moves all 12 with their subtasks and changes both totals at once.
- [x] AC-2.2 A refused or skipped task goes back to its place with the reason; a closed sprint accepts no task, here or from the bulk bar.
- [x] AC-2.3 A new order is still there after a reload and for another person; List and Board order does not change.
- [x] AC-2.4 A task can be moved and reordered with the keyboard only, and on a phone.
- [x] AC-2.5 Undo puts moved tasks back in their list.
- [x] AC-2.6 Another person with the tab open sees a move without a reload.

**PR 3**

- [x] AC-3.1 A sprint can be created, set up, started and completed from the screen; starting a second one is refused and names the running one.
- [x] AC-3.2 Adding a task, or changing its points, changes the section's total at once.
- [x] AC-3.3 The usual pace matches the velocity report for the last 3 closed sprints, and is hidden when there are none.

## 17. Delivery plan

| PR | Title | Requirements | Size |
|---|---|---|---|
| PR 1 | `feat(backlog): backlog tab with sprints and totals` | R1–R5 | M |
| PR 2 | `feat(backlog): plan sprints by dragging tasks` | R6–R11 | M-L |
| PR 3 | `feat(backlog): create, start and fill sprints from the backlog` | R12–R16 | M |

Why this order: the totals and the reads come first, because dragging depends on them. Dragging is the heart of the feature and carries the most risk, so it gets its own PR. PR 3 mostly connects dialogs that already exist.

Tests: server tests for order, totals, privacy, `rank` and the closed-sprint refusal; frontend tests for the move, the rollback and "Move to…"; one end-to-end test that fills and starts a sprint. `tests/project-view-catalogue.test.js` goes from 21 to 22 views.

Every PR: a Conventional Commit title, stopping at a local commit (Prinsa merges and pushes). The epic filter needs task 081, so the branch starts from code that has it. After merging, a docs PR with `npm run version:log` and `npm run api:doc` (Rule 4).

## 18. Decisions (approved 23 December 2026)

| # | Question | Proposal | Reason |
|---|---|---|---|
| D-1 | Which tasks are "the backlog"? | The project's Backlog list, with a **source picker** for any other plain list, one at a time | Most projects keep work in plain lists, so the screen would open empty; mixing lists would make one order meaningless |
| D-2 | Who makes the Backlog list? | A person who may create lists, on first opening the tab | A viewer opening a page should not add a list |
| D-3 | Where is the order kept? | A new `planIndex` on the task | Today's positions belong to a status, assignee, priority or due date group |
| D-4 | Layout? | Backlog left, sprints right; stacked below 768 px, sprints first | Source and target stay visible however long the backlog is |
| D-5 | Dropping into a running sprint? | Allowed, with the note "Added after start" | The sprint report already counts added work |
| D-6 | Are finished tasks shown? | Hidden in the backlog; shown and counted in sprints | They are not planned again, but are part of the sprint |
