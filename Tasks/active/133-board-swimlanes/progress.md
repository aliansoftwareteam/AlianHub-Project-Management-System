# Progress: Board swimlanes

## Checklist

- [x] PRD confirmed by Prinsa, decisions D-1 to D-7 approved as proposed (2026-12-23)
- [ ] PR 1 `feat(board): swimlanes` (R1–R8)
  - [x] R1 `laneBy` in the view settings, the toolbar state and the saved view
  - [x] R2 Rows menu beside Group by (`BoardRowsMenu.vue`)
  - [x] R3–R5 `KanbanLanes.vue`, `boardLanes.js`, `boardLaneState.js`
  - [x] R6 one count query for the whole board, asked again on `lanesStale` (at most once per 400 ms)
  - [x] R7 "N more" and the first page of a cell once it is seen
  - [x] R8 what the plain Board and the rows share moved to `useBoardColumns.js`, `useWipLimits.js`, `KanbanColumnHead.vue`
- [ ] PR 2 `feat(board): drag and add in swimlanes` (R9–R14)

## Log

- 2026-12-23: PRD written, rewritten in the section format of the Epics PRD, and approved by Prinsa.
- 2026-12-23: PR 1 built on `feat/board-swimlanes` (from `staging` at `ea2122923`).
