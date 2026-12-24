# Progress: Backlog planning screen

## Checklist
- [x] Decisions D-1 to D-6 confirmed
- [x] PR 1: view, planning read, totals (R1–R5)
- [x] PR 2: drag, order, undo, live updates (R6–R11)
- [x] PR 3: sprint actions, add task, points, velocity hint (R12–R16)

## Last step
All three parts built on `feat/backlog-planning-screen`, then tested as a whole; the seven faults found are fixed.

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
- PR 3 built: "New sprint", the list menu on each sprint, "Add a task", points in the row, the usual pace, the help article and one end-to-end spec. Choices worth knowing:
  - The suggested dates are counted from the moment the last sprint ends, not from the server's midnight, so a server in another time zone does not suggest a day of the last sprint.
  - The dates of the new form and of the sprint settings share `sprintDates.js`.
- Seen in Chrome on a throwaway database: desktop, dark and 390 px. A bulk move of 12 tasks answered in about 0.4 s.
- Tested as a whole (server rules, tenants, load with 2,000 tasks, races, keyboard, touch, two people). Seven faults found and fixed:
  - Completing a sprint while tasks were being moved into it left them open in the closed sprint. A bulk move now stops when its sprint closes and puts back what landed there; completing looks once more for unfinished tasks after it closes. Such tasks are reported as skipped with `sprint-completed`.
  - A list or sprint name, or an answer of the server holding one, was shown as HTML in toasts. `useTextToast` escapes it on the backlog, in the list menu, the sprint settings and the sprint list. Other screens that toast names still use the library directly.
  - Ticked tasks hidden by a search were counted but not moved. They now move, and Undo brings them back.
  - A task added to a section with more tasks than it shows was nowhere to be seen. A toast now says so and opens it.
  - The first sprint could be suggested for yesterday when the browser is behind the server. The server gives a first free moment or nothing, and the browser picks the day, also for the project's own weekday.
  - The planning read answered 200 for a project that does not exist. It is 404 now.
  - Three tests of the view catalogue still counted 21 views; there are 22.
- Read the whole PRD again against the code. All 16 requirements were there; two details were not and now are:
  - An empty sprint invites a drop ("Drop tasks here"), as N2 asks.
  - A completed sprint takes no task from the task's own Move either (section 5), not only from a bulk move. The Move dialog shows the reason; before, it stayed silent when a move was refused.
- Measured on a throwaway database with 2,000 tasks and 10 sprints: plan p95 38 ms, a page of tasks p95 under 75 ms, first numbering 1.0 s, a bulk move of 12 tasks 1.2 s and of 50 tasks 2.1 s.
- The screen was 9 px too tall, under the empty filter bar: the bar of the ticked tasks was cut off, and the click on "Move to…" scrolled the page, which closed the menu. The screen takes the room that is left now.
- A recorded walk through the screen showed three more faults, fixed: the dates in a sprint's header were hidden on screens of 1440 px and less (R5); clearing a search showed "The backlog is empty" for a moment; the bar of the ticked tasks pushed the rows down at the first tick, so the next click hit another row. The bar is at the foot of the screen now.

### 2026-12-24
- Prinsa's own test found that a completed sprint still took a new task. A second read of the feature found three more faults. All fixed:
  - Creating, duplicating or converting a task into a completed sprint is refused with 409 `SPRINT_IS_COMPLETED`, and the create forms show the reason. Agents are refused too. Subtasks are still taken. Forms, email, recurring tasks, automations and imports are not checked, because refusing there would lose what someone sent.
  - Completing a sprint into "the next sprint" could pick an archived one, and "the backlog" could pick an archived backlog. Only live lists are used now; an archived sprint named by hand is refused.
  - A sprint completed early kept its days, so the next one was suggested for after its old end date.
  - The project header counted the days left differently from the sprint chip, and showed them for completed sprints. Both use `calendarDaysLeft` now.
- Then the smaller faults on and around the screen, each seen in Chrome at 1920, 1440, 1024, 800 and 390 px and in dark:
  - The options button of a view tab lay over the end of its name. It has its own room now, and no tab moves on hover.
  - The empty filter bar above the backlog is gone; the menu of a sprint stays at the right of its card; points line up under the move button; the filters fill their rows.
  - A completed sprint no longer offers "Create task" in the list, board and table, nor in the quick create list, and says why it is empty.
- Not a fault after all: an archived running sprint would block the next start, but the app refuses to archive a running sprint.
