# Progress: Sprint capacity

## Checklist

- [x] PR 1 `feat(sprints): sprint capacity per person` (R1–R6)
  - [x] 1.1 `Modules/Sprints/capacityRules.js`: sprint days in the reader's zone, time off by the day, shares of estimates, parent and subtasks, status
  - [x] 1.2 `Modules/Sprints/capacity.js` and `GET /api/v2/sprints/capacity`: narrowed to the caller's own row without the rights of D-5; 404 for a hidden private sprint; `no_dates`
  - [x] 1.3 `{ TaskId: 1 }` index on `estimated_time`
- [x] PR 2 `feat(sprints): show capacity and warn at sprint start` (R7–R10)
  - [x] 2.1 `SprintCapacityChip.vue` in the project header beside the sprint's dates, read again 600 ms after tasks or dates change
  - [x] 2.2 `SprintCapacityPanel.vue` (lazy), opened from the summary and from the warning
  - [x] 2.3 `startSprint` in `sprintActions.js` checks first; the header button hands over to the shared list menu, so both places warn through the same code
- [x] PR 3 `feat(sprints): sprint team, hours and capacity in the report` (R11–R13)
  - [x] 3.1 `PUT /api/v2/sprints/capacity`, `capacity` on the sprint and in `LIFECYCLE_FIELDS`, copied to the next sprint
  - [x] 3.2 Team editing in the panel
  - [x] 3.3 Capacity kept in the commitment at the start, and one line in both sprint reports
  - [x] 3.4 User guide: "Check that a sprint fits"
- [x] R14 (planning screen): `SprintCapacityChip` on the sprint cards of `BacklogView.vue`, opening the same panel. On branch `feat/sprint-capacity-planning`, which stands on task 131's branch and is merged after it
- [x] Merged into staging on 2026-12-31: [PR 1924](https://github.com/aliansoftwareteam/AlianHub-Project-Management-System/pull/1924), build 15.5.0-beta.4

## Notes

- The PRD puts the summary in `SprintsList.vue`. That header is drawn on the Calendar tab only now, so the summary sits in `ProjectHeader.vue`, which every view of a sprint shows. Where several lists are shown (a folder, a whole project) the open sprint has it on its own line, in the List view and on the Calendar tab: `ListCapacity.vue`, the same component as the header's.
- Three fields were added to a person in the API answer beside the ones in the PRD: `unavailableDays`, `isAdded` with `hasOwnHours` (what a lead set), and `hasLeft`.
- "Without an estimate" leaves out a parent whose subtasks are estimated and a subtask whose parent is: their work is in the figures already.
- A check at the start that finds nobody over but unassigned work above the team's time does not warn: R9 warns about people.
- Measured on the integration server with 900 tasks and subtasks, 26 people and 20,000 planned-hours rows: p50 177 ms, p95 200 ms over 40 calls. The PRD asked for at most 6 reads and p95 under 300 ms: the time is met, the count is not. One call makes 11 reads, access checks included, all through an index, and the number does not grow with the team or the tasks. Six cannot be reached without giving something up: the figures alone take seven (sprint, project, tasks, planned hours, people, seats, time off) and the rest are the shared access checks, which this feature does not bypass. Decision: left as it is.
- QA pass on a real server and in the browser, four faults fixed: a save dropped the keyboard focus out of the panel; an open panel kept old figures when a task changed; one lead's save wiped a person another lead had just added; shares that do not divide evenly added up to a minute more than the team.
- The figures kept at the start are shown to those who may see the team (D-5) and to nobody else, in the report as in the panel. `Modules/Sprints/helpers/teamHours.js` takes them and the set hours out of every other answer that carries a sprint: the lists, a star, a rename or move, an opened task, the filters.
- QA pass on 2026-12-25 with task 131 at `4030925a6` joined in a throwaway checkout: the Backlog screen (over capacity, search, more tasks than a page, moves, a member, a sprint without dates, 20 sprints, 390 to 1440 px), the start from the new button with its warning, the API and rights. One fault fixed: the hours formatter pulled the whole store into every test of the screen. The card's capacity then moved to `BacklogView/CardCapacity.vue` and its tests to `backlogCapacity.spec.js`, so the two branches join without a conflict.
