# Progress: Backlog planning screen

## Checklist
- [x] Decisions D-1 to D-6 confirmed
- [x] PR 1: view, planning read, totals (R1–R5)
- [x] PR 2: drag, order, undo, live updates (R6–R11)
- [x] PR 3: sprint actions, add task, points, velocity hint (R12–R16)
- [x] Merged to staging as PR 1921 (build 15.3.0-beta.6, 2026-12-29)

## Last step
Merged to staging as PR 1921 on 2026-12-29. Next: the owner checks it on the staging server before 15.3.0.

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
- Prinsa asked for a test that leaves no fault behind. A second reading of the code and an attempt to break the screen in Chrome found these, all fixed with tests:
  - A second change of a task made before the first was saved could fail or land in the wrong sprint. Changes now reach the server one at a time, in order.
  - Undo put a task found by a search at the end of the backlog, did nothing after another source list was chosen, and for a moment after a second move still offered the first one. `POST /sprints/planning/rank` also takes `places` now, to put tasks back by their old numbers.
  - After a dropped connection the screen no longer followed other people; it joins its rooms again and reads everything. A read that failed, or that a move overtook, is asked for again.
  - A live change while a row was being dragged redrew the list under it. The screen now waits for the drop.
  - Someone whose right to estimates is "Own" or "Everyone" could not change points here, though the List let them.
  - Completing a sprint could send the unfinished work to a private sprint the person cannot see, and starting one could name a private running sprint.
  - A duplicated task kept its place in the plan of the list it came from.
  - The next sprint could be suggested for the last day of the current one when the two people are in different time zones.
  - Smaller: a failed filter or "Show more" said nothing; the focus jumped back to "Add a task" while the reader typed elsewhere; the "New sprint" form stayed open in another project.
  - The empty-state lines added earlier today said "sprint" where the plain-words test asks for "list".
- Prinsa asked for the planning screen to work as Jira's does. Compared with Jira's backlog, four things were missing and are now built:
  - The **Epics panel** beside the backlog. It is the panel of the List and the Board: choose an epic to filter the backlog and the sprints, drop one task or the ticked ones on an epic, or on "No epic". This lifts the non-goal in section 3 of `task.md`.
  - The **status and the assignee** are changed in the row, with Undo. A task that is finished leaves the backlog and stays in a sprint.
  - **Start sprint / Complete sprint** is a button on the sprint's card; the ⋯ menu keeps both.
  - The **type** of a new task is picked beside "Add a task"; the choice stays for the next one.
  - Not built, a decision of their own: opening a completed sprint again, and two running sprints at once.
- Prinsa could not drop a task on an epic. The drop goes by the pointer, and the carried card was as wide as the row: held by its middle, it lay over the epic while the pointer was still over the backlog. The carried card is now small and stays at the pointer.
- After the demo, Prinsa's manager asked that a completed sprint leaves the current work and stays among the old sprints:
  - **Complete sprint** also archives the list, so it leaves the project tree and the lists of the project. Before, a completed sprint stayed there.
  - Only the list is archived, not its tasks. An ordinary archive marks the tasks too, and velocity, burndown, the sprint report and the usual pace leave those out. Archiving a completed sprint by hand keeps its tasks as well, and the project dashboard goes on counting them.
  - **Completed sprints**, at the foot of the sprints on this screen, lists them newest first with their dates and what was finished. A name opens the sprint with its tasks; its menu can restore it to the project tree. Restoring does not reopen the sprint.
  - Migration 094 archives the sprints that were completed before this change, also without their tasks.
  - Deleting a folder takes the tasks of its completed sprints to the trash, and restoring it brings them back.
  - The time reports can still be filtered by a completed sprint.
  - Open work in a completed sprint is no longer lost to sight. **Completed sprints** says how many open tasks a sprint holds (a finished task opened again, or one added there earlier) and **Move to backlog** brings them back.
  - A form, an inbox, a repeat, an import or an automation that still names a completed sprint now files its new task in the backlog. A person adding one there is still refused.
  - The name offered for the next sprint goes on from the last completed one, archived or not. It had started again at "Sprint 1" once no sprint was open.
  - The close dialog and the header of a sprint count the points done out of all the sprint holds. They had counted them out of the points at the start, so work added later could show as "16 of 11".
