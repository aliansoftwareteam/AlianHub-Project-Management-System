---
id: 137
title: Rows in the List and the Table — by person, epic or priority, as on the Board
status: active
priority: high
depends_on: [133]
created: 2026-12-28
---

# Rows in the List and the Table (PRD)

Status: **approved by Prinsa on 2026-12-28; built and tested on the branch.** Builds on task 133 (Board swimlanes), on the same branch `feat/board-swimlanes`.

## 1. Goal

The Board has a **Rows** menu: the work is split by assignee, epic or priority, whatever "Group by" shows. The List and the Table have only "Group by". They get the same menu, with the same choices, so one look shows whose work it is and where it stands, in all three views.

A list has no columns side by side, so a row becomes a **section**, and the groups are inside it:

```
▾ Olivia Owner  4
    To Do  2
      Search filter
      Invoice PDF
    In Progress  2
      ...
▾ Amit  5
    To Do  1
      ...
```

## 2. What exists and is reused

| Part | Where | Used for |
|---|---|---|
| Rows, their order, extra rows | `composables/boardLanes.js`, `Kanban/useLanes.js` | the sections |
| One count query for every section and group | `getLaneCounts` | the counts |
| The Rows choice, folding | `boardLaneState.js`, `BoardRowsMenu.vue`, `laneBy` in the view | the menu; nothing new is stored |
| Swap one person, save row then column, put back on refusal | `Kanban/useLaneDrop.js` | drags in the List |
| Groups, "Load more", totals, inline edit | `ListGroup.vue`, `TableViewTable.vue` | the groups inside a section |

## 3. Requirements

### Part 1 — List

- **R1 Menu.** Rows is beside "Group by" in the List. The choice is `laneBy` of the view, so it is saved with the view, and Reset and templates work. The choice the groups already show is disabled, as on the Board.
- **R2 Sections.** In an open list, one section per row: mark, name, count, fold button. The same rows in the same order as on the Board, people with no task included. Folding is remembered per person, and shared with the Board.
- **R3 Groups in a section.** The groups of "Group by" with their tasks. A group with no task in that section is not drawn, so the page stays short. The List's columns, density, sort, subtasks, multi-select and inline edit work as before.
- **R4 True counts.** Section and group counts come from the server and follow live changes. In a search they count the matches.
- **R5 Loading.** "Load more" loads that group of that section only. A group that has tasks but none loaded loads its first page when it comes into view.
- **R6 Drag.** Inside a section the group's value changes; to another section the person (swapped, not replaced), epic or priority changes; to both, both. Refusals, rights and team tasks as on the Board.
- **R7 Add.** "+ Add task" in a group starts with the group's value and the section's.

### Part 2 — Table

- **R8** R1 to R5 for the Table, with several lists open at once.
- **R9 No drag.** The Table has no drag today and gets none. Editing the assignee, priority, epic or status in a cell moves the task to the right section and group.

### Both

- **R10** With Rows on None, both views are exactly as today, with no new request.

## 4. Out of scope

Calendar, Gantt, Timeline and Workload; rows by due date, custom field or label; drag in the Table; the Calendar tab's own list; a new route, field or migration.

## 5. Acceptance criteria

- [ ] AC-1 Rows can be chosen in the List and the Table with any "Group by", saved with the view, and are there after a reload and for a second person.
- [x] AC-2 Every task of the list is in at least one section; a shared task is in each person's section.
- [x] AC-3 With 300 tasks each count matches the database, and "Load more" brings the rest, none twice.
- [x] AC-4 In the List a drag to another section swaps only that person; to another section and group saves both; a refusal puts the row back and says so.
- [ ] AC-5 In the Table an edit in a cell moves the task to its new section, and the counts follow.
- [x] AC-6 Another person's change shows without a reload.
- [x] AC-7 With Rows on None, the List and the Table work as before; their existing tests pass.
- [x] AC-8 i18n, style, axe, dark mode and 390 px pass.

## 6. Risks

| Risk | Mitigation |
|---|---|
| The List and the Table load by group, and their groups are drawn once each today | A section passes its own condition to the group; without one the group behaves as today |
| Many people and groups make a long page | Empty groups are small buttons on one line in the List, where a task can be dropped, and are not drawn in the Table; sections fold; "Collapse all" |
| The Table keeps its own store of tasks and counts | The count query is shared; the marker that asks for a recount is raised there too |

## 7. Decisions

| # | Question | Proposal |
|---|---|---|
| D-1 | Which is outside, the row or the group? | The **row** (person), as on the Board |
| D-2 | One Rows choice for all views, or one each? | The choice belongs to the saved view, so each tab keeps its own |
| D-3 | Order of work | List first, then Table; one commit each |
