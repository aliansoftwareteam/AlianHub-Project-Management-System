# Progress: Sprint capacity

## Checklist

- [ ] PR 1 `feat(sprints): sprint capacity per person` (R1–R6)
  - [x] 1.1 `Modules/Sprints/capacityRules.js`: sprint days in the reader's zone, time off by the day, shares of estimates, parent and subtasks, status
  - [x] 1.2 `Modules/Sprints/capacity.js` and `GET /api/v2/sprints/capacity`: narrowed to the caller's own row without the rights of D-5; 404 for a hidden private sprint; `no_dates`
  - [x] 1.3 `{ TaskId: 1 }` index on `estimated_time`
- [ ] PR 2 `feat(sprints): show capacity and warn at sprint start` (R7–R10)
  - [x] 2.1 `SprintCapacityChip.vue` in the project header beside the sprint's dates, read again 600 ms after tasks or dates change
  - [x] 2.2 `SprintCapacityPanel.vue` (lazy), opened from the summary and from the warning
  - [x] 2.3 `startSprint` in `sprintActions.js` checks first; the header button hands over to the shared list menu, so both places warn through the same code
- [ ] PR 3 `feat(sprints): sprint team, hours and capacity in the report` (R11–R13)
  - [x] 3.1 `PUT /api/v2/sprints/capacity`, `capacity` on the sprint and in `LIFECYCLE_FIELDS`, copied to the next sprint
  - [x] 3.2 Team editing in the panel
  - [x] 3.3 Capacity kept in the commitment at the start, and one line in both sprint reports
  - [x] 3.4 User guide: "Check that a sprint fits"
- [ ] R14 (planning screen): waits for task 131 to be merged

## Notes

- The PRD puts the summary in `SprintsList.vue`. That header is drawn on the Calendar tab only now, so the summary sits in `ProjectHeader.vue`, which every view of a sprint shows. A folder page that shows several sprints has no summary.
- Three fields were added to a person in the API answer beside the ones in the PRD: `unavailableDays`, `isAdded` with `hasOwnHours` (what a lead set), and `hasLeft`.
- "Without an estimate" leaves out a parent whose subtasks are estimated and a subtask whose parent is: their work is in the figures already.
- The hours a lead sets are left out of the list reads every member gets (`getSprintFolder.js`), because D-5 decides who may see them.
- A check at the start that finds nobody over but unassigned work above the team's time does not warn: R9 warns about people.
- Opening a task, the workspace-wide filter and the archive list joined whole sprint rows; the set hours are left out of those as well.
- Measured on the integration server with 900 tasks and subtasks, 26 people and 20,000 planned-hours rows: p50 177 ms, p95 200 ms over 40 calls. The PRD asked for at most 6 reads and p95 under 300 ms: the time is met, the count is not. One call makes 11 reads, access checks included, all through an index, and the number does not grow with the team or the tasks.
- QA pass on a real server and in the browser, four faults fixed: a save dropped the keyboard focus out of the panel; an open panel kept old figures when a task changed; one lead's save wiped a person another lead had just added; shares that do not divide evenly added up to a minute more than the team.
- The figures kept at the start (team totals, number of people over, no names) are read by every member, in the sprint report and on the sprint itself. R13 sets no limit; whether D-5 should apply there is open.
