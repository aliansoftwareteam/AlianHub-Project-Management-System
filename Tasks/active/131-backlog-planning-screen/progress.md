# Progress: Backlog planning screen

## Checklist
- [x] Decisions D-1 to D-6 confirmed
- [x] PR 1: view, planning read, totals (R1–R5)
- [x] PR 2: drag, order, undo, live updates (R6–R11)
- [ ] PR 3: sprint actions, add task, points, velocity hint (R12–R16)

## Last step
PR 1 and PR 2 built on `feat/backlog-planning-screen`.

## Blockers
None.

## Log

### 2026-12-23
- PRD written from feature 1 of "AlianHub: Missing Agile Features Explained" and a read of the code. No code changed.
- PRD rewritten in the 18-section format of the Epics PRD (`Epics-PRD-AlianHub-en.pdf`), at the owner's request. Requirements and decisions keep their numbers; acceptance criteria are now numbered per PR.
- Prinsa approved decisions D-1 to D-6 as proposed.
- PR 1 built: `GET /api/v2/sprints/planning` and `/planning/tasks`, `planIndex` on tasks with its index and migration 093, and the Backlog tab. Two choices worth knowing:
  - Search and filters act on the backlog pane; the sprints always show everything in them.
  - "Tasks without a place come last" is a computed sort, so the approved index `{ sprintId, planIndex }` serves the match, not the order.
- `POST /api/v2/sprints/backlog` now makes the list only for someone with `project.project_sprint_create` (D-2).
- PR 2 built: `POST /api/v2/sprints/planning/rank`, dragging, "Move to…", Undo and live updates. Choices worth knowing:
  - A rank writes only the tasks that moved. The whole section is numbered again when two neighbours leave no room, or when a task above has no place yet.
  - A task loses its `planIndex` whenever it leaves its list, by any route.
  - A bulk move into a completed sprint is refused with 409, from every screen.
  - Live events only mark a section as stale. It is read again at most once every 800 ms, because a move is told twice.
  - While the backlog is filtered its order cannot be changed, and a task dropped there goes last.
