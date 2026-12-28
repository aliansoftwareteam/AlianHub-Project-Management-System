---
id: 133
title: Board swimlanes — rows by person, epic or priority across the status columns
status: active
priority: high
depends_on: [081]
created: 2026-12-23
---

# Board Swimlanes (full PRD)

Status: **approved by Prinsa on 2026-12-23; being built on `feat/board-swimlanes`.** The feature comes in 2 PRs (PR 1 and PR 2), released together. Decisions D-1 to D-7 are at the end; they come from a reading of the code (`feat/epics` at `13cc5afb0`, 2026-12-23) and were approved as proposed. Nothing was checked in the running app. Source: feature 3 of "AlianHub: Missing Agile Features Explained".

## The feature at a glance

### What a swimlane is

A board has vertical columns: To Do, In Progress, Done. A **swimlane** is a horizontal row across those columns, for one person, one epic or one priority. Columns say **where** the work is; rows say **whose** it is, or which goal it serves. Today the Board shows one or the other, never both.

| | To Do | In Progress | Done |
|---|---|---|---|
| **Ravi** | 2 tasks | 4 tasks | 1 task |
| **Neha** | 3 tasks | 0 tasks | 5 tasks |

Ravi has four tasks in progress and Neha has none. In the stand-up the lead drags one of Ravi's cards into Neha's row, and it is hers.

| Screen | What the user does there |
|---|---|
| **Board: Rows menu** | Chooses None, Assignee, Epic or Priority; collapses or expands all rows |
| **Board: rows** | Sees each row's cards per status, with counts; collapses a row |
| **Board: drag** | Moves a card along a row (status), between rows (person, epic, priority), or both in one drop |
| **Board: "+" in a cell** | Adds a task that already has that row's value and that status |

**Why it matters:** one look shows who has too much in progress and who is free; stand-ups are quicker, because each person's work is in one row; work can be handed over without opening the task.

### How much is built today

Swimlanes are **not built**, but most of the parts they need exist. Of this PRD's 14 requirements: **0 complete, 1 partly there (R9) and 13 new.**

| Part | Today | What changes |
|---|---|---|
| Status columns, drag between them | **Built** (`KanbanBoard.vue`) | Drawn per row (R3, R9) |
| Rule for "which group is this task in" | **Built** for person, epic, priority (`taskInGroup`) | Reused to place cards in rows (R4) |
| Order of cards in a column | **Built** (`groupByStatusIndex`) | No change (D-5) |
| Saved views | **Built**, keep only known settings | New setting `laneBy` (R1) |
| Counts and loading | **Partly**: per column only | Per row and cell (R6, R7) |
| Change a person by drag | **Partly**: replaces everyone on the task | Swaps only the row's person (R10) |
| A second grouping, rows, row header | **Not built** | R2-R5 |
| One drop that changes two values | **Not built** | R11 |

Parts that exist and should be reused, not rebuilt: `taskInGroup`, `assigneeGroups`, `epicGroups`, `getPaginatedTasks`, the drop and position code of `KanbanBoard.vue`, `projectEpics.js` (details in section 2).

---

## 1. Summary

The Board gets a **Rows** menu. With rows on, the status columns stay as they are and the cards are split into rows by **assignee, epic or priority**. Each row has a name, a count and a collapse button. A card can be dragged **along a row**, **between rows**, or both at once, and a task can be added straight into a cell. The choice is **saved with the view**, so a team opens the same board. With rows off, the Board is exactly as today.

## 2. The problem today

| Topic | Today (code on `feat/epics`) |
|---|---|
| Grouping | One "Group by" at a time: status, assignee, priority, due date, who is working, epic or a custom field (`composables/groupByOptions.js`) |
| Who is overloaded | Grouped by status, a person's cards are spread over every column. Grouped by assignee, the status is lost |
| Hand over a task | Needs the task opened, or the Board regrouped by assignee |
| Drag to a person | `updateAssignee` in `views/Projects/helper.js` **replaces everyone** on the task, so shared tasks lose people |
| Counts | One count per column; none for "Ravi, In Progress" |
| Loading | 35 cards per column at a time (`getPaginatedTasks`), so counting the cards on screen gives wrong numbers |
| Scroll | Each column scrolls alone, so a row could not stay lined up across columns |

What AlianHub already has that swimlanes can build on:

- `taskInGroup` (`ListView/listFilter.js`): decides whether a task belongs to a person (teams included), epic or priority.
- `assigneeGroups` (`taskGroups.js`) and `epicGroups` (`composables/epicGroups.js`): build the groups, with "Unassigned" and "No epic".
- `POST /api/v1/taskIndex`: places a card after the card above it, which is right inside a row too.
- `cleanViewSettings` (`Modules/Project/helpers/viewSettings.js`): one shape for saved view settings, shared by server and browser.
- `taskQueryGuard.js`: already allows the `$group` query that the counts need.

## 3. Goals and non-goals

**Goals**

- G1. One look answers "who has too much in progress, and who is free?".
- G2. Work is handed over, or moved to another epic or priority, by one drag.
- G3. No task is hidden and no person is removed by accident.
- G4. Counts are true, even when only some cards are loaded.
- G5. With rows off, nothing about the Board changes.

**Non-goals (do not build)**

- Rows in List, Table or any other view.
- Rows by due date, custom field, label or "who is working".
- WIP limits per row, or strict WIP limits (feature 10).
- Capacity or hours per person (feature 2); the row shows a task count only.
- Moving cards by keyboard: the Board has none today. The status can still be changed by opening the task.
- Setting rows through an AI agent or MCP.

## 4. Users and roles

| Who | What they do with swimlanes |
|---|---|
| Viewer (read-only role) | Turns rows on, collapses rows, opens tasks; moves nothing |
| Member | All of the above, plus the drags and "+" their rights allow (section 11) |
| Person who may edit the project's views | Saves the Rows choice in a shared view |
| AI agent | Nothing new |

## 5. Key ideas

**Row** (lane): one person, epic or priority. **Cell**: one row in one status column.

**What a drop changes:**

```
same row,  other column   ->  status
other row, same column    ->  person / epic / priority
other row, other column   ->  row value first, then status and place
```

- **People are swapped, not replaced.** Ravi and Neha share a task; dragged from Ravi's row to Amit's, it belongs to Neha and Amit (D-3).
- **One order per column.** A cell shows the column's order, so it is the same with rows on or off (D-5).
- **No task disappears.** A task that fits no normal row gets an extra row (R4).

**Definitions:**

| Term | Meaning |
|---|---|
| Rows by assignee | You first, then project members A-Z, then "Unassigned"; members with no tasks are shown |
| Rows by epic | Live epics with a task in this list, in manual order, then "No epic" |
| Rows by priority | All the company's priorities, in its order |
| Shared task | A task with two or more people; it is in each one's row, and counts once in the column total |
| Team-only task | In a person's row only because a team they belong to is assigned |
| Extra row | Tasks with an empty or removed priority, an archived or unknown epic, or a person who left. Drawn only while it holds a task; takes no drops |

## 6. User stories

1. As a lead, I turn on rows by assignee and see who has too much in progress and who is free.
2. As a lead, I drag a card from Ravi's row to Neha's, and only Ravi is replaced.
3. As a lead, I drag a card to another row and another column, and both change.
4. As a lead, I see each epic's work across the statuses on one board.
5. As a lead, I save the view, and the team opens the same rows.
6. As a member, I collapse the other rows and work in mine.
7. As a member, I add a task in my row and it is assigned to me.
8. As a viewer, I see the rows but cannot move cards.

## 7. Functional requirements

### PR 1 — See the rows

- **R1 Setting.** View settings gain `laneBy`: `none` (default), `assignee`, `epic` or `priority`. Any other value is stored as `none`. Views saved before this read as `none` and do not show as unsaved.
- **R2 Rows menu.** Beside Group by, on the Board only. It works with every "Group by" (D-1). Only the choice the columns already show is disabled and says why; if it was chosen before, it is kept and the plain Board is drawn. It takes part in Save view, Reset and view templates, like Group by.
- **R3 Layout.** Status headers stay at the top while the board scrolls down; the row header stays in view while it scrolls sideways. The board scrolls as one. New `Kanban/KanbanLanes.vue`; with rows off, `KanbanBoard.vue` draws the Board as today.
- **R4 Which rows.** As in section 5. Rows are built by pure functions in a new `composables/boardLanes.js`, placing cards with `taskInGroup`. Every task of the list is in at least one row.
- **R5 Row header.** Avatar, epic colour or priority icon; name; task count. A button collapses the row; a collapsed row still shows its count per column. Collapsed rows are remembered per person in the browser (D-7).
- **R6 True counts.** Row and cell counts come from the server and follow live changes. During a search or filter they count the matching cards. **Note:** the store's `countsStale` marker is not raised when a person or epic changes while the Board is grouped by status, so rows need their own trigger (400 ms debounce).
- **R7 Loading.** A cell with more tasks than loaded shows "N more", which loads that cell only. A cell that has tasks but no loaded card loads its first page when its open row comes into view, so it never looks empty when it is not.
- **R8 What stays.** Card fields, density, sort, multi-select, subtasks, agent marks, the Epics panel and cards from other projects work as without rows. The WIP chip stays on the status header and counts the whole column.

### PR 2 — Work in the rows

- **R9 Along a row.** Changes the status and place only, as a column drag does today.
- **R10 Between rows, same column.** Changes the person (swap, D-3), epic or priority only. No status write, message or history line. Dropping on "Unassigned" removes everyone. **Note:** `updateAssignee` in `helper.js` splits ids on `_`, which breaks team ids (`tId_...`); send the full new list through `taskClass.updateAssignee` instead.
- **R11 Both at once.** The row's value is written first, then status and place. If the first is refused, nothing else is sent. If the second is refused, the card goes to where it really is and the message says what was not saved. **Note:** after a drop, `updateEvent` puts the card's old copy back in the store; that copy must carry the new row value.
- **R12 Team-only tasks.** Cannot be dragged to another person's row; the message names the team. They can move along the row.
- **R13 Rights.** Each drop needs the right for what it changes (section 11). A cell that would be refused is not offered as a target.
- **R14 Add a task.** "+" in a cell creates the task with that status and that row's person, epic or priority. The "+" on a status header works as today.

## 8. Data model

One new value inside a saved view's `settings`:

```
laneBy: 'none' | 'assignee' | 'epic' | 'priority'      // default 'none'
```

Added to `DEFAULT_VIEW_SETTINGS` and `cleanViewSettings`, then to `viewState`, `applyViewState` and `resetFilters` in `useProjectSearch.js`.

No new collection, no new field on tasks, no migration, no new index. Collapsed rows are kept in `localStorage`, per person, project and row choice.

## 9. API

**No new route.** Swimlanes use the routes that exist:

| PR | Route | Who | Used for |
|---|---|---|---|
| 1 | `PUT /api/v1/project/:id/view-settings` | may edit views | stores `laneBy` |
| 1 | `POST /api/v1/task/find` | viewer | all counts in one `$group` by status and row value; a cell's page of 35 |
| 2 | `PATCH /api/v2/tasks` | as today | status, person (`updateAssignee`, type `replace`), priority |
| 2 | `POST /api/v2/epics/assign` | as today | epic, or none |
| 2 | `POST /api/v1/taskIndex` | as today | place in the column |
| 2 | `POST /api/v2/tasks` | as today | "+" in a cell |

Counting by the whole assignee list, then placing each result with the same rule as a card, keeps shared and team tasks exact.

What the user sees when a drop fails:

| When | Message |
|---|---|
| The row's value is refused | The server's reason; the card goes back |
| The row's value is saved, the status is refused | "Moved to Neha, but the status was not changed." |
| Team-only task to another person | "This task is assigned through the team Design. Change it in the task." |

## 10. Screens

Every string through i18n; only tokens and `ah-` classes; works in dark mode and at 390 px; the menu, collapse and "+" are reachable by keyboard.

**New screens**

| # | Screen | What the user sees | PR |
|---|---|---|---|
| N1 | **Rows menu** | None, Assignee, Epic, Priority; Collapse all, Expand all | 1 |
| N2 | **Board with rows** | Status headers on top; one row per person, epic or priority; empty rows are low | 1 |
| N3 | **Row header** | Avatar, colour or icon; name; count; collapse button | 1 |
| N4 | **Collapsed row** | Name and the count for each status | 1 |
| N5 | **Cell** | Cards, "N more"; "+" (PR 2). Read out as "Ravi, In Progress" | 1, 2 |

**Screens that change**

| # | Screen | Today | After | PR |
|---|---|---|---|---|
| C1 | Board toolbar | Group by | Group by and Rows | 1 |
| C2 | Board scroll | Each column alone | The whole board, only with rows on | 1 |
| C3 | Save view | Group by, filters, sort, columns | Also the Rows choice | 1 |
| C4 | Board at 390 px | Columns side by side | With rows on, the row name sits above its cells | 1 |

## 11. Permissions

| Action | Viewer | Member | Agent |
|---|---|---|---|
| Choose rows, collapse, see counts | yes | yes | — |
| Save the choice in a shared view | — | may edit views | — |
| Drag along a row | — | `task.task_status` | — |
| Drag to another person | — | `task.task_assignee` | — |
| Drag to another priority | — | `task.task_priority` | — |
| Drag to another epic | — | `task.task_create` | — |
| "+" in a cell | — | `task.task_create` | — |

Every drag also needs `task.task_list`. A drop that changes two things needs both rights. The server's own checks stay the authority.

## 12. Non-functional requirements

- **Multi-tenant and privacy:** counts go through the same task query guard as the cards, so they never include tasks the person may not see.
- **Reliability:** after any refusal the card is where the saved task says, never where it was dropped.
- **Audit:** the task's history shows only what the drop changed.
- **Accessibility:** each cell is a named group; collapse buttons say whether the row is open.

**Load (limits to meet, not measurements).** A large list: 5,000 tasks, 30 rows, 8 columns.

| Where | Extra load | Limit |
|---|---|---|
| Rows off | None | No new request |
| Rows on | 1 count query for the whole board | p95 < 500 ms; no query per cell |
| Live changes | The count query again | At most one per 400 ms |
| A cell's page | 1 page query | 35 cards |
| Drop | 1-3 writes, by what changed | As the same edits cost today |
| Drawing | 300 loaded cards | Drag stays smooth; collapsed rows draw no cards |

## 13. Success measures

After 30 days of dogfooding: at least one saved Board view per active team uses rows; stand-ups are run from it; no one reports a person removed from a task, or a task missing, because of a drag.

## 14. Rollout

PR 1 and PR 2 are released together, because rows take no drags until PR 2. Rows are off by default, so nobody's Board changes. Rows by epic need task 081, which is on `feat/epics`: build after it is merged, or on the same branch. A short "Rows" part in the user guide follows.

## 15. Risks

| Risk | Mitigation |
|---|---|
| Two writes for one drop, and one fails | R11: fixed order, and the card follows the saved task |
| Moving the drop code breaks today's Board | Move it into a shared composable first, with no change in behaviour; the existing Board tests must pass |
| Counts disagree with the cards | One query, placed with the same rule as the cards; a test for shared and team tasks |
| Many people make a long board | Empty rows are low; collapse all; you come first |
| A shared task on screen twice confuses people | Same as Group by assignee today; the column total counts it once |

## 16. Acceptance criteria

**PR 1**

- [x] AC-1.1 Rows can be set and saved with the view, and are there after a reload and for a second person. An older view opens without an unsaved mark.
- [x] AC-1.2 With Rows set to None the Board looks and works as before. Rows work with every "Group by", whichever is chosen first; only the choice the columns already show is disabled, with a reason.
- [x] AC-1.3 For each choice, every task of the list is in at least one row, including a removed priority, an archived epic and a person who left. Members with no tasks have a row.
- [x] AC-1.4 Status headers and row headers stay in view while scrolling. A collapsed row shows its counts and stays collapsed after a reload, for that person only.
- [x] AC-1.5 In a column of 100 tasks each cell count matches the database, and "N more" brings the rest of that cell. Another person's change updates the counts without a reload.
- [x] AC-1.6 Sort, filters, card fields, multi-select, subtasks, the Epics panel, WIP chips and cards from other projects still work.
- [x] AC-1.7 i18n, style checks and tests pass; it works in dark mode and at 390 px.

**PR 2**

- [x] AC-2.1 A drop along a row changes only the status; a drop between rows changes only the row's value; the history shows exactly that.
- [x] AC-2.2 With Ravi and Neha on a task, dragging it from Ravi to Amit leaves Neha and Amit.
- [x] AC-2.3 A drop on another row and column saves both, and the place holds after a reload.
- [x] AC-2.4 When the server refuses, the card ends where the saved task says, and the message says what was not saved.
- [x] AC-2.5 A team-only task is not moved to another person, and the message names the team. A person without the right cannot make that drop.
- [x] AC-2.6 A task added in Neha's "In Progress" cell is assigned to Neha and in progress.

## 17. Delivery plan

| PR | Title | Requirements | Size |
|---|---|---|---|
| PR 1 | `feat(board): swimlanes` | R1-R8 | M-L |
| PR 2 | `feat(board): drag and add in swimlanes` | R9-R14 | M |

Why this order: rows, counts and loading must be right before a drag can be trusted. PR 2 starts by moving today's drop code into a shared composable, so the plain Board and the rows follow the same rules.

Tests: `tests/board-lanes.test.js` (rows, no task lost, what a drop changes), `tests/board-lane-counts.test.js` (the count query and the guard), `tests/project-view-settings.test.js` (extended), `frontend/tests/unit/kanbanLanes.spec.js`, `e2e/specs/board-swimlanes.spec.js` (real drags).

Every PR: a Conventional Commit title, stopping at a local commit (Prinsa merges and pushes). After merging, a docs PR with `npm run version:log` (Rule 4).

## 18. Decisions (approved 2026-12-23)

| # | Question | Proposal | Reason |
|---|---|---|---|
| D-1 | Rows with every "Group by"? | **Yes** (changed by Prinsa on 2026-12-28; it was "only when grouped by status") | Both menus must work together. The same field on both sides would only draw a diagonal, so that one choice is off. A drop between people swaps the one person, as between rows; a range (a number band, "Overdue") takes no card |
| D-2 | Where is a task with two people? | In **both** rows | As Group by assignee today; hiding it would make one person look free |
| D-3 | Who is on a shared task after a drag? | Only the row's person is swapped; "Unassigned" removes everyone | Replacing everyone would silently remove the others |
| D-4 | Which people get a row? | Project members, even with no tasks, plus anyone holding a task here | "Who is free" needs the empty row; the whole company is too many |
| D-5 | A separate order inside each cell? | No, keep the column's order | It already works inside a row; no migration |
| D-6 | Which epics and priorities get a row? | Epics with a task in this list; all priorities | A project can have 200 epics; an empty one can be filled from the Epics panel |
| D-7 | Is collapsing shared with the team? | No, per person; the Rows choice is in the view | Collapsing is a reading aid, not a team setting |
