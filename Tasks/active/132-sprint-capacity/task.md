---
id: 132
title: Sprint capacity — see whether the planned work fits the team's time
status: active
priority: high
depends_on: []
created: 2026-12-23
---

# Sprint capacity (full PRD)

Status: **decisions approved by Prinsa on 2026-12-23; built on `feat/sprint-capacity`, see progress.md.** The feature comes in 3 PRs (PR 1 to PR 3). Decisions D-1 to D-6 are at the end; they come from a reading of the code (`13cc5afb0`, `feat/epics`, 2026-12-23). Nothing was checked in the running app. Source: feature 2 of "AlianHub: Missing Agile Features Explained", priority High.

## The feature at a glance

### What sprint capacity is

**Sprint capacity** is how much work the team can really do in a sprint, after time off. It is compared with the work given to each person, so an overload is seen **before** the sprint starts.

**Example.** Ravi works 8 hours a day. "Sprint 8" has 10 working days, so 80 hours. Ravi takes 2 days off, which leaves 64. Ravi's tasks add up to 75 hours, so the sprint shows **"11h over"**.

| Screen | What the user does there |
|---|---|
| **Sprint header** | Sees at once whether the sprint fits: "75h of 64h · 11h over" |
| **Capacity panel** | Sees each person's available and assigned hours, days off and tasks; sets who is on the team and their hours a day |
| **Start sprint** | Is warned who has too much work; reviews it, or starts anyway |
| **Sprint report** | Sees how full the sprint was when it started |

**Why it matters:** nobody is given more work than they have time for; the team can promise dates it is likely to meet.

### How much is built today

Sprint capacity is **not built**, but most of its parts are: working hours, time off, the working week, sprint dates and estimates. Of this PRD's 14 requirements: **0 complete, 4 partly there (R1, R2, R5, R12) and 10 new**.

| Part | Today | What changes |
|---|---|---|
| Capacity report | **Built**: working hours minus approved time off, against planned hours, by date range | Not changed; the sprint gets its own calculation (R1–R6) |
| A person's hours and days | **Built**: `users.workingHours`, set in My settings | Read by the server (R1) |
| Working week | **Built**: the project's week, else the company's | Reuse (R1) |
| Time off | **Built**: approved `pto_entries` | Counted by the day (R2) |
| Sprint dates and state | **Built** | Reuse (R3) |
| Sprint hours in the header | **Built**: planned, logged, overdue; one total | Capacity beside it (R7) |
| Start sprint | **Built**: starts at once | Warning first (R9) |
| Commitment kept at the start | **Built**: tasks, points, minutes | Add capacity (R12) |
| Hours per person in a sprint | **Not built** | R4–R6, R8 |
| Team and hours per sprint | **Not built** | R11 |

Parts that exist and should be reused, not rebuilt: `workingDaysOf`, `safeTimeZone`, `namesTimeOff`, `userUtilization`, `requireSprintAccess`, `namedPeopleRefusal`, `announceList` (details in section 2).

---

## 1. Summary

A planned or running sprint shows in its header whether the work **fits the team's time**. A click opens a **panel** with one row per person: available hours after time off, assigned hours, and the difference. Pressing **Start sprint** on an over-full sprint gives a **warning that never blocks** (D-6). A lead can say who is on the sprint's team and how many hours a day each gives to it (D-3, D-4). The capacity at the start is **kept for the sprint report**.

## 2. The problem today

| Topic | Today (code on `feat/epics`) |
|---|---|
| Capacity report | `GET /api/v1/reports/capacity` (`Modules/CapacityPlanning/controller.js`) works by date range for the whole company and knows nothing about sprints |
| Workload view | By date range; the server uses one `hoursPerDay` for everyone and the browser applies personal hours (`WorkloadView.vue` `hoursFor`) |
| Sprint hours | `POST /api/v2/sprints/hours` gives one total: not per person, not compared with available time |
| Start sprint | Starts without a warning, from two places: `SprintsList.vue` `startSprint()` and `ListMenu.vue` `start()` |
| Full day off | Stored as **9** hours (`TimeOff.vue` `FULL_DAY_HOURS`) but taken from an **8**-hour day: 2 days off in a 10-day sprint leave **62** hours, not 64 |
| Working days | `workingDaysBetween` (`ptoRules.js`) reads dates in UTC, but a sprint starts at local midnight: a Tuesday to Friday sprint set in India counts **5** days, not 4 |

The last two were checked by running `ptoRules.js`. This feature must not copy them. The day-off error is also in the capacity report, which is not changed here and needs its own fix.

What AlianHub already has that sprint capacity can build on:

- `workingDaysOf(companyId, projectId)` (`Modules/Company/helpers/companyWeek.js`): the project's week, else the company's.
- `pointShares` (`Modules/TimeSheet/helpers/workloadUnits.js`): splits a task between people by planned hours, else equally.
- `userUtilization` (`Modules/CapacityPlanning/helpers/capacityRules.js`): over, full or free.
- `namesTimeOff` and `resolveSheetScope` (`Modules/TimeSheet/helpers`): who may see whose hours and time off.
- `requireSprintAccess` (`Modules/Sprints/helpers/sprintVisibility.js`): private sprints.

## 3. Goals and non-goals

**Goals**

- G1. Before a sprint starts, everyone who plans it knows whether it fits.
- G2. It is clear who has too much, who is full and who is free.
- G3. Time off, part-time hours and the working week are counted correctly.
- G4. The same numbers appear in the header, the panel, the warning and the report.
- G5. Nobody learns about a colleague's time off through this screen.

**Non-goals (do not build)**

- The backlog planning screen (feature 1, task 131).
- Capacity in story points; velocity answers that question.
- Moving or reassigning work automatically.
- "What is left against the days left" while a sprint runs. A possible follow-up.
- Counting the work people have in other projects (D-4 lets the team lower their hours instead).
- Changes to the capacity report, the Workload view or how time off is stored.
- Public holidays: AlianHub has no holiday calendar.

## 4. Users and roles

| Who | What they do with sprint capacity |
|---|---|
| Member with access to the sprint | Sees their own row |
| Person with the Workload permission set to Everyone | Sees the team and every row |
| Sprint lead (`project.project_sprint_create`) | All of the above, plus sets the team and hours, and starts the sprint |
| AI agent | Reads what its person can see; **never changes the team or starts a sprint** |

## 5. Key ideas

**How it is calculated:**

```
available = working days in the sprint x hours a day - approved time off
assigned  = the person's share of the estimates of the sprint's tasks
over      = assigned - available   (when it is more than 0)
```

**Definitions:**

| Term | Meaning |
|---|---|
| Hours a day | The value set for this sprint, else the person's own (`workingHours.capacity`), else 8 |
| Working days | The person's own days, else the project's week, else the company's; first and last day included |
| Assigned hours | The estimate, split between assignees by the hours each has planned on the task, else equally (D-1) |
| Parent and subtasks | Subtasks count for their own people; the parent counts only what is above their sum (D-2) |
| Over | Assigned is more than available |
| Full | From 80% of available |
| Free | Below 80% |
| Team | People with work in the sprint, plus those added by hand (D-3) |

**Special cases:**

- No dates: the header offers "Set dates to see capacity" to those who may set them.
- On leave for the whole sprint: 0 available, so any assigned hour is over.
- Someone who left the company or project but still has tasks keeps a row with 0 available, so the work can be given away.
- An assignee entry that is a team, not a person, counts as not assigned.
- Tasks shown in the sprint from another list (`extraLists`) are not counted, as in the burndown.
- When subtasks add up to more than their parent, the total is higher than the commitment's minutes, which count parents only. The panel's help text says so.
- Two people in different time zones may see one day's difference at the edges of a sprint.

## 6. User stories

1. As a lead, I see in the sprint header whether the sprint fits, without opening anything.
2. As a lead, I open the panel and see who is over, who is full and who is free.
3. As a lead, I open a person's row and see which tasks fill their time.
4. As a lead, I am warned when I start a sprint that does not fit, and I can still start it.
5. As a lead, I set Neha to 4 hours a day in this sprint because the other half goes to another project.
6. As a member, I see my own hours in the sprint and whether I have too much.
7. As a lead, I see after the sprint how full it was when it started.

## 7. Functional requirements

Each one is a must unless marked SHOULD.

### PR 1 — Calculate it

- **R1 Available hours.** For each person, working days in the sprint times hours a day, minus approved time off (section 5).
- **R2 Time off by the day.** An approved entry of 9 hours or more, or of at least the person's own daily hours, takes the whole day. A smaller one takes its share of 9 (4.5 hours is half a day). Overlapping entries never take more than the day. Pending and rejected entries do not count.
- **R3 Sprint days in the viewer's zone.** First and last day are read in the time zone the browser sends, checked with `safeTimeZone`.
- **R4 Assigned hours.** As D-1 and D-2, over all tasks in the sprint that are not deleted, finished ones included, chat threads left out. A task without an estimate uses its planned hours. Unassigned work is shown separately and counts in the team's total. Tasks with neither are counted: "3 without an estimate".
- **R5 Status.** Over, full or free for each person and for the team. "Over" is always given in hours.
- **R6 API.** `GET /api/v2/sprints/capacity`, limited by D-5. A private sprint answers 404 to people it is not shared with. A sprint without dates answers `reason: 'no_dates'`, not an error.

### PR 2 — Show it

- **R7 Header summary.** A planned or running sprint with dates shows "75h of 64h" and "11h over" beside today's hours. It takes the warning colour when the team **or** any one person is over; if the team as a whole fits, it reads "1 person over". A plain list, the backlog and a closed sprint show nothing.
- **R8 Panel.** A click on the summary opens it: team total, then one row per person with a bar, assigned and available hours, days off and status, the most overloaded first; then "Not assigned" and "without an estimate". Opening a row lists that person's tasks with their hours; a click opens the task.
- **R9 Warning at start.** **Start sprint** checks capacity first, from both places, through one shared function in `sprintActions.js`. If anyone is over, a dialog names up to five of them with their hours, with **Start anyway** and **Review capacity**. If everyone fits, or the check fails or takes more than 2 seconds, the sprint starts as today.
- **R10 Follows changes.** The summary is read again when the sprint's dates, tasks, estimates or assignees change (the header's existing 600 ms delay). A change to time off shows at the next read.

### PR 3 — Adjust it and look back

- **R11 Team and hours.** In the panel, a sprint lead can add a project member, remove someone who has no work in the sprint, and set "hours a day in this sprint" (0 to 24, steps of 0.5). Not in a closed sprint.
- **R12 Kept at the start.** Starting a sprint stores the team's available and assigned minutes in its commitment.
- **R13 Sprint report (SHOULD).** Shows "Planned 75h of 64h available" from the stored value. Sprints started earlier show no line.
- **R14 Planning screen (SHOULD).** Once task 131 is merged, its sprint headers show the same summary and open the same panel.

## 8. Data model

Add to `sprints`:

```js
// { people: [{ userId, hoursPerDay }] }; hoursPerDay null means the person's own hours.
capacity: { type: Object, default: {}, required: false },
```

- `capacity` joins `LIFECYCLE_FIELDS` (`scrumRules.js`), so the generic sprint update cannot write it.
- `commitment` (already an open object) gains `capacity: { availableMinutes, assignedMinutes, peopleOver }`: totals only, no names and no time off.
- The next sprint made on completion copies `capacity.people` from the one that closed.

No migration needed: a sprint without `capacity` uses everyone's own hours.

Index: add `{ TaskId: 1 }` on `estimated_time`; the schema file defines none today.

## 9. API

All under `/api/v2/sprints` (the existing auth prefix). Response `{ status, statusText, data }`.

| PR | Route | Who | Returns |
|---|---|---|---|
| 1 | `GET /api/v2/sprints/capacity?sprintId=&timeZone=` | Access to the sprint | Capacity (below); only the caller's row without the rights in D-5 |
| 3 | `PUT /api/v2/sprints/capacity` with `{ sprintId, people: [{ userId, hoursPerDay }] }` | Sprint lead; no agent | The saved sprint |
| 3 | `POST /api/v2/sprints/start` | As today | As today; takes an optional `timeZone` |

```js
{
  sprintId, startDate, endDate, workingDays, reason: '' | 'no_dates',
  scope: 'team' | 'self', canEdit,
  team: { availableMinutes, assignedMinutes, overMinutes, peopleOver, status } | null,
  unassignedMinutes, withoutEstimate,          // null when scope is 'self'
  people: [{
    userId, name, avatar, hoursPerDay, ownHoursPerDay, workingDays,
    unavailableMinutes, isTimeOff, availableMinutes, assignedMinutes, overMinutes, status,
    tasks: [{ _id, TaskKey, TaskName, minutes, done }]
  }]
}
```

`isTimeOff` is true only for the person and for owners and admins; everyone else reads "Unavailable", as in the Workload view.

**Errors:**

| When | HTTP | Message |
|---|---|---|
| Bad id or body, or hours outside 0–24 | 400 | what is wrong |
| A person who cannot open the project | 400 | the usual `namedPeopleRefusal` message |
| Changing a closed sprint | 400 | "A completed sprint cannot be edited." |
| Private sprint not shared with the caller, or another company's | 404 | "Sprint not found." |
| No right to write | 403 | the guard's usual message |

## 10. Screens

Every string under the `Scrum` namespace in `en.js`; only tokens and `ah-` classes; works in dark mode and at 390 px; reachable by keyboard; status in words as well as colour. Shown only with the `timeEstimateProjectApp` plan feature and `task.task_list`, like the hours beside it.

```
Sprint 8  PLANNED  5-16 Jan     [ 139h of 144h · 1 person over ]  [Start sprint]

┌ Sprint 8 · capacity ───────────────────────────┐
│ Team   139h of 144h                 5h free    │
│ Ravi   75h of 64h                   11h over   │
│        2 days unavailable · 8h a day           │
│ Neha   64h of 80h                   16h free   │
│        8h a day                                │
│ Not assigned 0h · 3 tasks without an estimate  │
│ + Add a person                                 │
└────────────────────────────────────────────────┘
```

**New screens**

| # | Screen | What the user sees | PR |
|---|---|---|---|
| N1 | Capacity summary | The chip in the sprint header; below 1440 px only its result ("11h over") | 2 |
| N2 | Capacity panel | As R8; a full-width sheet at 390 px; closes with Escape | 2 |
| N3 | Start warning | "Ravi has 11h too much." with **Start anyway** and **Review capacity** | 2 |
| N4 | Empty states | "Set dates to see capacity"; "No one has work in this sprint yet" | 2 |
| N5 | Team editing | "Add a person", "Remove" and the hours a day field in the panel | 3 |

**Screens that change**

| # | Screen | Today | After | PR |
|---|---|---|---|---|
| C1 | Sprint header (`SprintsList.vue`) | Planned, logged, overdue | Plus the capacity summary | 2 |
| C2 | List ⋯ menu (`ListMenu.vue`) | Starts at once | Warns first | 2 |
| C3 | Sprint report | Nothing about capacity | One line from the start | 3 |

## 11. Permissions

| Action | Member | Workload = Everyone | Sprint lead | Agent |
|---|---|---|---|---|
| See own row | yes | yes | yes | as its person |
| See the team and every row | — | yes | yes | as its person |
| See that an absence is time off | own only | own only | own only | as its person |
| Set team and hours | — | — | yes | never |
| Start the sprint | — | — | yes | never |

Owners and admins can do everything and also see time off. "Workload = Everyone" is `sheet_settings.workload_timesheet`; "Sprint lead" is `project.project_sprint_create`.

## 12. Non-functional requirements

- **Multi-tenant:** `companyId` on every query; collections only through `SCHEMA_TYPE`.
- **Privacy:** a caller without the rights in D-5 never receives other people's rows; time off is never named to those who may not know it.
- **Reliability:** a failed or slow check never stops a sprint from starting.
- **Live updates:** a change to the team or hours is announced with `announceList`, like other sprint writes.

**Load** (targets, not measurements). A large sprint: 300 tasks, 600 subtasks, 25 people.

| Where | Extra load | Limit |
|---|---|---|
| Capacity read | At most 6 queries, never one per person or task | p95 < 300 ms |
| Sprint list | One read per **expanded** sprint with dates | None for plain lists or collapsed sprints |
| Start sprint | One capacity read | At most 2 seconds of waiting |
| Browser bundle | The panel in its own lazy chunk | Nothing loaded until it is opened |

## 13. Success measures

After 30 days of dogfooding: most sprints are started with nobody over, or with someone choosing "Start anyway" knowingly; fewer unfinished tasks are carried over than before; no one reports a wrong number of available hours.

## 14. Rollout

PR 1 has no visible change. The feature becomes visible with PR 2. PR 3 follows. Release notes and a "Check that a sprint fits" section in `docs-site/user-guide/lists-and-sprints.md` after PR 3.

## 15. Risks

| Risk | Mitigation |
|---|---|
| Few tasks have estimates, so the sprint looks as if it fits | "N without an estimate" is always beside the result (R4, R8) |
| The numbers differ from the capacity report | The panel's help text says what is counted; the report's day-off error gets its own fix |
| Capacity is used to rate people | Shown only to those who plan the work (D-5); no history per person is kept |
| The warning is missed in one of the two start places | One shared function (R9) and a test for both |
| Clashes with task 131, which edits `Modules/Sprints/routes.js` too | Build the two one after the other |

## 16. Acceptance criteria

**PR 1**

- [x] AC-1.1 In a 10-day sprint, a person with 8 hours a day and 2 approved days off has 64 hours; with 75 hours of work they are 11 hours over.
- [x] AC-1.2 Half days, overlapping entries and pending entries follow R2.
- [x] AC-1.3 A Tuesday to Friday sprint counts 4 working days when set and viewed in India, in UTC or in New York.
- [x] AC-1.4 A task shared by two people, and a parent with estimated subtasks, are each counted once in the team's total; unassigned work and tasks without an estimate are given.
- [x] AC-1.5 A member without the rights in D-5 gets only their own row; time off is never named to people who may not know it.
- [x] AC-1.6 A private sprint answers 404 to someone it is not shared with; a sprint without dates gives no error.

**PR 2**

- [x] AC-2.1 The header and the panel show the same totals; a plain list, the backlog and a closed sprint show nothing new.
- [x] AC-2.2 The panel lists the most overloaded first, and a row opens to that person's tasks.
- [x] AC-2.3 Starting an over-full sprint warns from the header button and from the ⋯ menu; "Start anyway" starts it; one that fits starts without a dialog; a failed check never stops a start.
- [x] AC-2.4 Changing an estimate, an assignee or the sprint's dates changes the summary without a reload.
- [x] AC-2.5 i18n, style checks, lint and tests pass; it works by keyboard, in dark mode and at 390 px.

**PR 3**

- [x] AC-3.1 Setting a person to 4 hours a day changes their available hours in this sprint only; the Workload view and the capacity report are unchanged.
- [x] AC-3.2 A project member can be added, and someone without work removed; a closed sprint cannot be changed.
- [x] AC-3.3 The report shows the capacity as it was at the start, also after estimates change; older sprints show no line and no error.
- [x] AC-3.4 With task 131 merged, its sprint headers show the same figures.

## 17. Delivery plan

| PR | Title | Requirements | Size |
|---|---|---|---|
| PR 1 | `feat(sprints): sprint capacity per person` | R1–R6 | M |
| PR 2 | `feat(sprints): show capacity and warn at sprint start` | R7–R10 | M |
| PR 3 | `feat(sprints): sprint team, hours and capacity in the report` | R11–R14 | M |

**Why this order:** the numbers are proved by tests in PR 1 before anyone sees them. PR 2 already solves the main problem. PR 3 adds the adjustments teams will ask for next. Only R14 waits for task 131.

**New files:** `Modules/Sprints/capacity.js` (reads and routes), `Modules/Sprints/capacityRules.js` (pure maths); in `components/molecules/SprintScrum/`: `SprintCapacityChip.vue`, `SprintCapacityPanel.vue`, `StartSprintWarning.vue`.

**Tests:** `tests/sprint-capacity-rules.test.js` (AC-1.1 to 1.4), `tests/integration/sprint-capacity.int.test.js` (rights, refusals, value kept at the start), frontend unit tests for the summary and both start places, and `e2e/specs/sprint-capacity.spec.js` for the whole example.

**Every PR:** a Conventional Commit title, stopping at a local commit (Prinsa merges and pushes). After merging, a docs PR with `npm run version:log` and `npm run api:doc` (Rule 4).

## 18. Decisions (approved 2026-12-23)

| # | Question | Decision | Reason |
|---|---|---|---|
| D-1 | Which hours are a person's work? | The task's **estimate**, split between assignees | When a sprint is planned, few people have placed hours on days, so planned hours alone would read near zero |
| D-2 | Parent and subtask both have an estimate? | Count the larger of the two, not both | Counting both would double the work |
| D-3 | Who is on the team? | People with work in the sprint, plus those added by hand | All project members would add free hours of people who are not in the sprint |
| D-4 | Someone gives only half their time? | "Hours a day in this sprint" per person | Covers part-time people and people on two projects |
| D-5 | Who sees other people's rows? | Sprint leads, and people whose Workload permission is Everyone | **Widens today's rule**: a lead without the Workload permission would see teammates' hours. Without it, the lead could not see the warning |
| D-6 | Warn or block? | **Warn only** | A team may take more on knowingly; blocking would teach people to lower estimates |
