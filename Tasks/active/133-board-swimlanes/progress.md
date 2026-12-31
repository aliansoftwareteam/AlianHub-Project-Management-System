# Progress: Board swimlanes

## Checklist

- [x] PRD confirmed by Prinsa, decisions D-1 to D-7 approved as proposed (2026-12-23)
- [x] PR 1 `feat(board): swimlanes` (R1–R8), committed locally
  - [x] R1 `laneBy` in the view settings, the toolbar state and the saved view
  - [x] R2 Rows menu beside Group by (`BoardRowsMenu.vue`)
  - [x] R3–R5 `KanbanLanes.vue`, `boardLanes.js`, `boardLaneState.js`
  - [x] R6 one count query for the whole board, asked again on `lanesStale` (at most once per 400 ms)
  - [x] R7 "N more" and the first page of a cell once it is seen
  - [x] R8 what the plain Board and the rows share moved to `useBoardColumns.js`, `useWipLimits.js`, `KanbanColumnHead.vue`
- [x] PR 2 `feat(board): drag and add in swimlanes` (R9–R14), committed locally
  - [x] R9–R12 `useLaneDrop.js`: the row's value first, then status and place; people swapped by `peopleAfterDrop`
  - [x] R13 a cell that would be refused is not offered as a target
  - [x] R14 "+" in a cell
- [x] `feat(board): rows with every grouping` (D-1 changed), committed locally
- [x] Merged to staging as PR 1923 (build 15.3.0-beta.7, 2026-12-29)

## Log

- 2026-12-23: PRD written, rewritten in the section format of the Epics PRD, and approved by Prinsa.
- 2026-12-23: PR 1 built on `feat/board-swimlanes` (from `staging` at `ea2122923`).
- 2026-12-23: PR 2 built, then both PRs checked in the running app on a throwaway database, with a production build. Faults this found, all fixed:
  - A card could land one row off: rows changed height while a card was lifted or passed over them, and an empty cell pulled a card from 24 px away. Rows now keep their height during a drag, and only the cell under the pointer takes the card.
  - The message after a person change showed its key: the key was misspelt in every locale.
  - Replacing the people of a task wrote a false "removed from Watcher" history line (server, older than this work).
- Seen on the card itself, with rows on or off, and left alone: the "+1" on the avatars cannot be read in dark mode, and the assignee button sits inside another button.
- 2026-12-28: Prinsa asked for Rows and "Group by" to work together, so D-1, R2 and AC-1.2 were changed. The counts are now one facet per column. Person columns show the person's name; every one of them was headed "Assignee" before, on the plain Board too.
- 2026-12-28: Harder checks in the app on a throwaway database: refused saves, missing rights, team tasks, every custom field type, 300 tasks, a second person at the same time, search, fast switching, dark mode, axe, phone size and touch. Faults found, all fixed:
  - A refused custom field value stayed on the card with no message, in the rows, the plain Board and the List. It now goes back and says so (`useUpdateTasks`).
  - A card let go on a row's name was moved to the last cell it had passed. It now goes back.
  - The "+" of a column heading pushed the whole page up while rows were on.
- 2026-12-29: The pull request's browser tests failed on two points, both fixed:
  - The "Rows" button wraps the toolbar on a 1280px screen, so tasks sit lower, and the List's task menu, which assumed a height of 400px, ran off the screen with Delete in it. It now opens where its measured height fits, as the Board's does.
  - The rows specs reopened the Rows menu while it was still closing. They now wait until it has closed.
