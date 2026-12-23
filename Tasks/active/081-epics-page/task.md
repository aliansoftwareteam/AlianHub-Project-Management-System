---
id: 081
title: Epics — an Epics tab with list, detail page, archive and timeline; tasks grouped and filtered by epic
status: active
priority: high
depends_on: []
created: 2026-12-14
---

# Epics (full PRD)

## The feature

An **epic** groups every task of one large piece of work ("Checkout redesign", "SOC 2 audit"). A list or sprint groups work by *time*; an epic groups it by *goal*, across lists. Today a project can create epics in a small popup, set a status and see a progress bar. This PRD turns that into a real place: an **Epics tab** per project with a list and a timeline, a **detail page** per epic (its tasks, people, links and a breakdown of where the work stands), **archive**, and **group by / filter by epic** in every task view.

| Screen | What the user does there |
|---|---|
| **Epics tab: list** | Sees every epic with status, owner, dates and progress; creates, edits, sorts, archives, deletes |
| **Epics tab: timeline** | Sees epics as bars on a calendar; drags a bar to change its dates |
| **Epic detail** | Sees the epic's tasks, counts by status, assignee and tag, overdue and blocked tasks; edits owner, members, dates, links |
| **Task views** (List, Board, Table) | Groups tasks by epic, filters by epic, shows an Epic column, sets the epic of many tasks at once |

## Already built? What to update

**Partly built.** Storage, create, a status change, live progress and the task-detail picker exist; the page, detail, archive, members, links, grouping, filtering and timeline do not. Of this PRD's 22 requirements: **0 complete, 5 partly there (R1, R2, R4, R16, R19), 17 new**.

| Part | Today | Update needed |
|---|---|---|
| Epic storage (`epics`) | **Built**: name, description, colour, status, priority, owner, start/due date | Add `cancelled` status, members, links, manual order, archive |
| Create, list, update, delete API | **Built** (`Modules/Epics`) | Add read-one, summary, tasks, links, archive/restore, assign-many |
| Live progress | **Built**, counted on every read, respects private lists | Reuse for the summary |
| Task ↔ epic link | **Built**: one `epicId` per task, set only by `POST /epics/assign` | Same-project check; follow task moves; bulk set |
| Edit name, owner, dates | **Partly**: API accepts them, popup shows only status | Edit form (R1) |
| Delete | **Partly**: deletes on one click, no confirm, no error toast | Confirm dialog (R2) |
| Live updates to other people | **Not built** for epic writes | Socket relay (R3) |
| Epics page, detail, timeline | **Not built** (popup only) | R6–R10, R14–R17, R20 |
| Group by / filter / column by epic | **Not built** | R11–R13, R18–R19 |

---

## 0. Agent brief

This section is for an AI agent (or a new developer) picking up the work. Read it first.

**Status:** draft PRD, waiting for Prinsa's confirmation. Six PRs plus a docs PR. Each PR is useful on its own. Decisions D-1 to D-6 are in `progress.md` (Decisions), proposed on 2026-12-14 from a check against the code, **not yet confirmed**.

**Read in this order:** this section → section 8 (requirements for the PR you are on) → sections 9 and 10 (data and API contracts) → section 11 (UI changes, for frontend PRs) → 13.1 (load budgets) → section 14 (steps for your PR) → `progress.md`.

**Where to find things:** code that exists today → section 2; exact names and values → section 4; screens by ID (`N1`…, `C1`…) → section 11; tests → section 15; acceptance IDs (`AC-…`) → section 16; decisions → `progress.md`; the research behind this → `reports/Epics-Gap-Report-Plane-vs-AlianHub.md`.

**Source of truth:** this file. Where this file and the code disagree about *what to build*, this file wins; where they disagree about *how the code works today*, the code wins: note the difference in `progress.md` and carry on. Line numbers are as of 2026-12-14 (`main` at `607d5a93f`); search by the named function if they moved.

**Hard rules** (from `CLAUDE.md` and the owner; never break them):
1. Every query carries `companyId`; collections only through `SCHEMA_TYPE.EPICS` / `SCHEMA_TYPE.TASKS`, never a string name.
2. After every write: emit a socket event (section 4, "Socket") and `removeCache` the keys you changed.
3. Every user-visible string goes through `frontend/src/locales/en.js` (new namespace `Epics`), then `npm run i18n:backfill`.
4. Every colour from `frontend/src/assets/css/tokens.css` tokens and `ah-` classes; no hex, no legacy classes. An epic's own colour is data, not style: render it with an inline `style` binding, as today.
5. Comments only for a non-obvious *why*. No narration, no banners, no TODOs.
6. Commit and PR titles are Conventional Commits (`feat(epics): …`, `fix(epics): …`).
7. **Never merge and never push.** Stop at a local commit on your branch; Prinsa merges and pushes.
8. Do not edit `package.json` version, `CHANGELOG.md`, `docs/API.md` or `docs/api/openapi.json` in a feature PR.
9. Agents keep today's limits: they may create, update and assign through the existing agent actions (`epic.create`, `epic.update`, `epic.assign`); they never delete an epic.
10. Build only what the current PR's step list says. Anything in section 3 "Non-goals" or a later PR is out of bounds.

**Decisions, not questions:** `progress.md` (Decisions) holds D-1 to D-6. Follow them, do not ask again, and write "per D-n" in `progress.md` where one shaped a step. Stop and ask only if a step cannot be done without breaking a hard rule.

**Definition of done for every PR**
- `npm test` passes (unit + conventions), including the new `tests/epic-*.test.js`.
- `npm run lint` passes.
- `npm run i18n:check` and `npm run style:check` pass (frontend PRs); `npm run style:baseline` run and the lowered baseline committed where colours or legacy classes were removed.
- Every acceptance criterion of the PR (section 16) is covered by a test or, for UI, checked in the running app.
- No budget in 13.1 is broken.
- `progress.md`: checklist ticked, a dated log line, "Last step" updated.
- One local commit (or a few) on a branch from `origin/staging`, named `feat/epics-<step>` or `fix/epics-<step>`. Not pushed.

---

## 1. Summary

Every project gets an **Epics** tab. It lists the project's epics (or shows them on a timeline); clicking one opens its **detail page** with its tasks and a breakdown of where they stand. Epics can be edited in place, archived when done or cancelled, and deleted only after a confirmation. In List, Board and Table views, tasks can be **grouped by epic**, **filtered by epic**, show an **Epic column**, and many tasks can be put in an epic at once. A task stays in **at most one epic** (D-1).

## 2. Code map: what exists today

| Area | Where | Today |
|---|---|---|
| Routes | `Modules/Epics/routes.js:22-29` | `POST /assign`, `POST /:id/recount`, `POST /`, `GET /?projectId=`, `PUT /:id`, `DELETE /:id`; booted at `index.js:141`; prefix auth `Config/setMiddleware.js:67` |
| Guards | `routes.js:6-20` | Writes: `requireProjectAccess` with `task.task_create` (`changesEpics`); read: `requireProjectAccess({ mode: READ })`; agent actions via `projectAsked` (`epic.create`, `epic.update`, `epic.assign`); DELETE has no agent action, so agents are refused |
| Controller | `Modules/Epics/controller.js` | `createEpic` :74, `listEpics` :114, `updateEpic` :139, `deleteEpic` :199, `assignTask` :223, `recountEpic` :285 |
| Live counts | `controller.js:27-71` `countsForProject`, `withViewerCounts` | One aggregation per read; excludes deleted tasks, `mainChat`, and lists hidden from the viewer (`hiddenSprintFilter`); "done" = `isClosedTask` |
| Rules | `Modules/Epics/helpers/epicRules.js` | Statuses `open, in_progress, done` (:6); priorities (:7); name ≤ 120 (:5); colour `#rrggbb` (:22); `parseEpicDates` (:66-87); `countDeltas` (:48-61) |
| Owner check | `controller.js:15-19` `ownerRefusal` → `Config/projectPeople.js` `namedPeopleRefusal` | Owner must be a project member (400 otherwise) |
| Schema | `utils/mongo-handler/schema.js:519-534` (`epics`), task `epicId` at `:160-164` | Index `{ ProjectID: 1, deletedStatusKey: 1 }` (`createSchema.js:133-134`); `deletedStatusKey` 0 live, 1 deleted |
| Collection | `Config/schemaType.js:67`, `Config/collections.js:68` | `SCHEMA_TYPE.EPICS` |
| Task write fields | `Modules/Tasks/helpers/taskWriteFields.js:209` (create takes any schema key), `:233-301` (update specs have no `epicId`) | `epicId` cannot be changed by task update or bulk update |
| Task moves | `Modules/Tasks/helpers/moveTasks.js` `moveTasks(companyId, filter, update, updatedFields)` | Reads ids, `updateMany`, emits one task `update` each, `removeCache("UserProjectData:", true)`. Reusable for unlinking tasks |
| Task query guard | `Modules/Tasks/helpers/taskQueryGuard.js`; `utils/mongo-handler/objectIdKeys.js` `idForms` | Client filters arrive as JSON; an `epicId` hex string never equals the stored ObjectId unless cast |
| Done definition | `Modules/Tasks/helpers/taskSignals.js:1-3` `isClosedTask` | `statusType` in `close, done, default_close` |
| Task relations | `schema.js:145-151` `relations: [{ taskId, type: 'blocks'\|'blocked_by'\|… }]` | Used for "blocked" |
| Socket pattern | `socket/controller/projectSocket.js` (per-person filter with `mayReceiveProject`), `goalSocket.js` (fact-only relay) | Model `epicSocket.js` on `projectSocket.js` |
| Archive pattern | `Modules/Goals/goalStore.js:5-6` (`LIVE = 0`, `ARCHIVED = 2`), routes `/:id/archive`, `/:id/restore` (`Modules/Goals/routes.js:14-15`) | Copy the shape |
| Audit | `Modules/Audit/recorder.js` `recordAuditFromReq`; words `Modules/Audit/eventWords.js:305-307` | |
| Frontend panel | `frontend/src/components/molecules/Epics/EpicsPanel.vue` | Modal from the toolbar More menu (`views/Projects/components/ProjectFiltersToolbar.vue:407`, mounted :225); no confirm on delete (:52, :180-185); hex `#7b68ee`; style baseline `colours: 2, legacyClasses: 16` |
| Frontend picker | `frontend/src/components/molecules/Epics/EpicPicker.vue`, used in `TaskDetailTab.vue:55-59` | Loads epics on mount, calls `/epics/assign` |
| Project tabs | `Modules/projectTabs/catalogue.js:6-27` (`view("Forms", 20, "FormsView", "formsview")`); `views/Projects/Projects.vue:499` (lazy import), `:1286` (`case 'FormsView'`), full-width tab lists `:256, :336, :358`; `components/molecules/ProjectViews/ViewsDropdown.vue:130`; `composable/commonFunction.js:197` (icon) | Copy for `EpicsView` |
| Group by | `views/Projects/composables/groupByOptions.js:7-13`, `views/Projects/ListView/listGroups.js`, `views/Projects/composables/taskGroupIndex.js:5-10` | Server keeps positions only for status, priority, assignee, due date; "a custom field group has none of its own" |
| Filter | `components/molecules/TaskFilter/TaskFilter.vue:168-175` (`mainOptions`), `composable/commonFunction.js:755` `buildFilterQuery` | Type `array` → `{ field: { $in: values } }` |
| Columns | `views/Projects/composables/viewColumns.js` | |
| Bulk bar | `views/Projects/ListView/ListBulkBar.vue` | |
| Timeline building blocks | `views/Projects/TimelineView/TimelineView.vue` (171 lines), `views/Projects/GanttView/dragSnap.js` | |
| Goals UI to reuse | `views/Goals/GoalOwner.vue`, `GoalPeoplePicker.vue`, `GoalBar.vue`, `GoalRow.vue` | |
| Confirm dialog | `components/atom/ConfirmDelete/ConfirmDelete.vue` | Props `title, description, confirmLabel, cancelLabel, busy`; Cancel focused |
| Links | `components/molecules/TaskLinks/TaskLinks.vue`, `safeHref` from `@fieldTypes/url` | |
| Project duplicate | `Modules/ProjectDuplicate/structure.js` (copies folders, sprints, rules, fields), `tasks.js` | Epics not copied |
| Tests today | `tests/epic-rules.test.js`, `tests/epic-progress-viewer.test.js`, `tests/integration/projects.int.test.js:31-39`, `tests/agent-rest-route-actions.test.js:1131-1141, 1284`, `tests/people-named-in-a-write.test.js:83-103` | Must keep passing |
| Not related | The "Epic" **task type** icon (`migrations/lib/taskTypeIcons.js`, `utils/iconLibrary.js:29`); Goals (workspace level); Milestones (billing hours) | Never reuse their names |

## 3. Goals and non-goals

**Goals**
- G1. One place per project to see and run every epic: status, owner, dates, progress.
- G2. One page per epic that answers "where does this stand?" without opening a report.
- G3. Every task view can be cut by epic: group, filter, column, bulk set.
- G4. What one person changes, everyone with the project open sees within a second.
- G5. Nothing is lost by accident: delete asks first, archive is reversible.

**Non-goals (do not build)**
- A task in more than one epic (D-1).
- A Gallery (card) layout, favourites, burndown chart, epic export, epic templates.
- Notifications to epic members, or members changing who can see an epic (D-4).
- A separate epic permission key (task 031, D-6).
- MCP tools for epics.
- Epics across projects or at workspace level (Goals and Portfolio cover that).

## 4. Glossary and exact values

| Term | Meaning | Exact value(s) |
|---|---|---|
| Status | Where the epic is in its life, set by hand | `open`, `in_progress`, `done`, `cancelled` (new) |
| Live / deleted / archived | `deletedStatusKey` | `0` live, `1` deleted, `2` archived |
| Archivable | May be archived | `status in ['done','cancelled']` (D-3) |
| Done task | Counts as completed | `isClosedTask(task)` |
| Overdue task | | `DueDate < start of today` and not `isClosedTask`; "today" is read in the caller's time zone (`users.Time_Zone`, UTC when unset): a company has no time zone of its own |
| Blocked task | | not `isClosedTask` and `relations` has an entry with `type: 'blocked_by'` |
| Epic members | People shown on the epic; display and filter only | `memberIds: [String]`, each a project member, ≤ 50 |
| Links | | `{ _id, title (≤ 120), url (http/https, ≤ 2,000), createdBy, createdAt }`, ≤ 50 per epic |
| Manual order | | `sortIndex: Number`; new epic = current minimum − 1,000 |
| Socket | Server event / browser event | `module: 'epics'`, browser event `epicsChanged { projectId }` |
| Agent actions | Existing names, reused | `epic.create`; `epic.update` (also archive, restore, members, adding a link); `epic.assign` (also assign-many) |
| Audit actions | | `epic.archived`, `epic.restored`, `epic.deleted` |
| Cache keys | | Epics have no cache today; task writes clear `UserProjectData:` through `moveTasks`. Add no new cache in this task |
| No epic | The group / filter value for tasks with none | `null` in queries, label `Epics.no_epic` |

## 5. Users and roles

| Who | What they do with epics |
|---|---|
| Viewer (read-only role, guest by default) | Sees the Epics tab, list, timeline, detail; filters and groups by epic |
| Member who can create tasks (`task.task_create`) | Everything above, plus create, edit, archive, restore, delete, links, members, assign tasks |
| AI agent | Create, update, assign through the existing actions; never delete |

## 6. Lifecycle

```
 create ──► OPEN ◄──► IN_PROGRESS ◄──► DONE ──┐
              │            │                  ├─ archive ─► ARCHIVED ─ restore ─► (back to its status)
              └────────────┴──► CANCELLED ────┘
 any live state ── delete (after confirm) ──► DELETED (tasks unlinked, not deleted)
```

- Status moves freely between `open`, `in_progress`, `done`, `cancelled`.
- Archive only from `done` or `cancelled` (409 otherwise). Archived: read-only, hidden from the picker, group and filter options; tasks keep their `epicId` and still show the epic's name.
- Restore returns it to live with its stored status.
- Delete from live or archived. Tasks lose `epicId`; the epic row stays with `deletedStatusKey: 1`.

## 7. User stories

1. As a lead, I open **Epics** and see all epics with progress, so I know what is behind.
2. As a lead, I fix an epic's name, owner or dates where I see it, without a second screen.
3. As a member, I click an epic and see its tasks, who has how many, what is overdue and what is blocked.
4. As a lead, I add links (spec, design, PR) and the people involved to the epic.
5. As anyone, I group my List or Board by epic, or filter to one epic.
6. As a lead, I select 20 tasks and put them all in one epic.
7. As a lead, I see epics on a timeline and drag one to new dates.
8. As a lead, I archive finished epics so the list stays short, and restore one if needed.
9. As anyone, I am asked before an epic is deleted and told how many tasks it will release.

## 8. Requirements

**MUST** unless marked SHOULD. Each lists its PR (section 14) and acceptance IDs (section 16).

### PR 0 — Quick wins in the current popup
- **R1 Edit in place.** Name, owner, start and due date, priority and colour can be edited from the epic row through one `EpicForm.vue`, reused later by the list and detail. Backend unchanged. → AC-0.1
- **R2 Confirm delete.** `ConfirmDelete.vue` before `DELETE`, naming the epic and how many tasks it releases (`taskCount`); a failure shows an error toast. → AC-0.2
- **R3 Live updates.** Create, update, delete, recount, archive, restore, links and members emit `socketEmitter.emit(type, { type, module: 'epics', data: { _id, ProjectID }, companyId })`. New `socket/controller/epicSocket.js` relays `epicsChanged { projectId }` only to people who may open that project (model on `projectSocket.js`). Delete unlinks tasks through `moveTasks` so open boards get one task update each. The browser reloads the project's epics on `epicsChanged` (debounced 500 ms). → AC-0.3
- **R4 Same-project assign.** `assignTask` refuses (400 "The task and the epic are in different projects.") when `String(task.ProjectID) !== String(epic.ProjectID)`. → AC-0.4
- **R5 Tokens.** `EpicsPanel.vue` and `EpicPicker.vue` lose legacy classes and the hex fallback; style baseline lowered. → AC-0.5

### PR 1 — Epics tab: list and archive
- **R6 Tab.** `EpicsView` in the project tab catalogue (lazy chunk `project-epics`, full width). The More-menu "Epics" item opens this tab; `EpicsPanel.vue` is removed. → AC-1.1
- **R7 Read one.** `GET /api/v2/epics/:id` with live counts. → AC-1.2
- **R8 List.** Rows: colour dot, name, status, priority, owner avatar, start–due, progress bar with `done/total`, task count. Create inline at the top. Search by name; filter by status and owner; sort by manual (drag), name, progress, due date, created. Sort and filters remembered per person per project in `localStorage`. → AC-1.3
- **R9 Cancelled status.** `cancelled` added to `EPIC_STATUSES` and every status control. → AC-1.4
- **R10 Archive.** `POST /:id/archive` (only `done`/`cancelled`, else 409), `POST /:id/restore`; `PUT`, links, members and assign on an archived epic → 409 "This epic is archived."; `GET /?projectId=&archived=1` lists archived. List shows an "Archived" switch. → AC-1.5

### PR 2 — Filter and column by epic
- **R11 Filter.** `TaskFilter.vue` gets an "Epic" option (`filterOn: 'epicId'`, new type `epic`), values = the project's live epics, then its archived ones marked "(archived)" (their tasks keep them), then "No epic". Path (checked 2026-12-17): `TaskFilter.vue` → `buildFilterQuery` (`composable/commonFunction.js`) → `useProjectSearch.applyFilter` → `projectData/searchTask` → `POST /api/v1/task/find`, whose `replaceObjectKey(…, ["objId", "dbDate"])` already turns `{ objId: { $in: [hex…] } }` into ObjectIds (the same form `ProjectID` uses there). So the query needs no server change: the `epic` type builds "is" as `{ $or: [{ epicId: { objId: { $in: ids } } }, { epicId: null }] }` (the `null` part only when "No epic" is picked; `null` never goes inside `objId`, whose replacer would throw) and "is not" as `{ epicId: { objId: { $nin: ids } } }` plus `{ epicId: { $ne: null } }` when "No epic" is excluded. `epicId` is only written as an ObjectId (by `assignTask`), so `idForms` string forms are not needed. The query builder for this type lives in a CommonJS helper so the root jest can test it. List, Board and Table all render `searchedTasks`, so one filter covers the three. Saved views keep the row: `Modules/Project/helpers/viewSettings.js` drops a filter type it does not know, so `epic` is added to its `FILTER_TYPES`, accepted only on the `epicId` field. Dashboard cards are out of scope. → AC-2.1
- **R12 Column.** "Epic" column in `viewColumns.js` (`list` and `table`, not in the defaults; label in `LABELS`, a track), the cell in `TaskColumnCell.vue`, which `ListRow.vue` and `TableRow.vue` both render: colour dot + name, read-only, empty when the task has none. Names come from one `GET /api/v2/epics?projectId=` plus `archived=1` per open project (`projectEpics.js`, provided once by `Projects.vue` and read only while the column is shown or a filter row is on the epic), reloaded on `epicsChanged`; an unknown id shows nothing. Until PR 3 the cell opens the Epics tab (`?tab=EpicsView`); PR 3 adds `&epic=<id>`. → AC-2.2
- **R13 Epic follows the project.** Wherever a task's `ProjectID` changes, `epicId` is unset in the same write, the old epic's `taskCount`/`completedCount` drop (`countDeltas`) and that epic is announced (`module: 'epics'`), so the Epics list does not keep stale counts. Paths (checked 2026-12-17): `moveTaskFunction` (`Tasks/helpers/mongo_helper.js:400`; the app's move, bulk move in `taskMongo/bulk.js` and carried subtasks at `:599`), merging into a task of another project (`mergeSubTask` in `mongo_helper.js`: the merged task's subtasks change project; the merged task itself goes to the trash in its own project and keeps its epic), and the two converts that can change project (`convertToSubTaskFunction`, `convertToTask` in `taskMongo/structural.js`). A duplicate into another project (`duplicateTask` in `mergeDuplicate.js` and `duplicateSubTaskFunction`, which copy the task's fields) leaves `epicId` out; a duplicate in the same project keeps it and adds to that epic's counts, unless the epic is archived (an archived epic takes no task). The shared writes live in `Modules/Epics/helpers/epicTaskLink.js`. Agent moves (`sprintPlacementOf`) change the list only, never `ProjectID`, so they need nothing. → AC-2.3

### PR 3 — Epic detail page
- **R14 Detail page.** Clicking an epic's name in the list opens its page inside the Epics tab, with `epic=<id>` in the URL query so it can be shared and reloaded; "Back to epics" returns to the list (and the browser's Back does too: opening is a history entry). The Epic column cell of List and Table opens `?tab=EpicsView&epic=<id>`. Header: name, status, priority, owner, dates, colour (all edit in place via `EpicForm`; the status control is the list's), ⋯ menu (Archive/Restore, Delete). An epic that is deleted, or in a project the caller cannot open, shows "This epic is not here" with the way back. An archived epic is read-only apart from Restore and Delete. → AC-3.1
- **R15 Tasks of the epic.** `GET /api/v2/epics/:id/tasks?cursor=` returns ≤ 50 tasks a page the caller may read (key, name, status, assignees, due date, list), newest first, counted over the same tasks as the epic's progress; someone who may not list the project's tasks gets none. Each row carries `overdue`, decided by the server with the rule of the Overdue count, so a red due date and the count never disagree. "Add existing tasks" searches the project through `POST /api/v1/task/find` (tasks the caller can open, not already in this epic; one in another epic says so) and adds the picked task with `POST /epics/assign`, one task a click: `assign-many` arrives in PR 4 (R19), which may switch this to it. "Remove from epic" per row is `/epics/assign` with `epicId: null`. A click on a row opens the task. "Open in List view" opens the project's List view with the R11 filter row on this epic. → AC-3.2
- **R16 Summary.** `GET /api/v2/epics/:id/summary` returns `{ total, done, byStatus, byAssignee, byTag, overdue, blocked }` from one aggregation with the same visibility as `countsForProject` (the two share one match). A task with nobody on it is counted under `userId: ""` and one with no tag under `tagId: ""`, so each breakdown covers every task; a task with two people or two tags counts under each, and once under a value it holds twice. Someone who may not list the project's tasks gets `total` and `done` only (what the epic's row already shows): empty breakdowns, `overdue` and `blocked` 0. Sidebar shows progress, tiles for Overdue and Blocked, and tabs Status / Assignee / Tag; clicking a tile or a row filters the task list on the page (one filter at a time; a second click clears it), through the `statusKey`, `assignee`, `tag` (`none` for the empty row), `overdue=1` and `blocked=1` parameters of the tasks route. → AC-3.3
- **R17 Members and links.** `memberIds` set through `PUT`: each newly added id is checked by `namedPeopleRefusal`, and a member already on the epic may stay after leaving the project, so one departure does not block every later edit; the list is saved whole, so of two people editing it at once the later save wins, as for every other field. Links through `POST /:id/links` and `DELETE /:id/links/:linkId`, URL checked by `safeHref` rules (http/https only; the parsed href is what is stored); at most 50 links, held by the write itself so concurrent adds cannot pass it; a removal is a person's action (the agent perimeter refuses every `DELETE`). Shown and edited in the sidebar: Members has its own "Edit members" picker there (not in `EpicForm`, which the list opens inline), Links an add form, and Description an edit box (`PUT description`). → AC-3.4

### PR 4 — Group by epic and bulk set
- **R18 Group by epic.** `epic` in `groupByOptions.js`; groups = live epics in manual order + "No epic". No server group position (like custom fields). Dragging a task to another epic's group calls `/epics/assign`. Works in List and Board. → AC-4.1
- **R19 Bulk set.** `POST /api/v2/epics/assign-many { taskIds (1–200), epicId | null }` with the same checks as assign for every task (same project, readable, epic live); one write per task (`putInEpic`), so of requests that overlap only one tells a change. `ListBulkBar.vue` gets "Set epic". → AC-4.2

### PR 5 — Timeline
- **R20 Timeline.** The Epics tab has a List | Timeline switch. (The switch and a read-only chart — bars in the epic's colour with progress fill, today line, whole-month axis, "No dates" list whose "Set dates" opens the edit form — shipped in PR 1 with N1; PR 5 adds the zoom, drag and resize.) Timeline: one bar per epic from start to due date in its colour, progress fill, today line, week/month zoom; drag a bar to move it, drag an end to resize (snap to days with `dragSnap.js`), saved with `PUT`. Epics without both dates are listed beside the chart with "Set dates". Viewers see it read-only. → AC-5.1

### PR 6 — Tidy-ups (SHOULD)
- **R21 Task history.** Assign, assign-many and delete write a task history line "Epic changed from A to B". So does a task that leaves its epic by going to another project (move, both converts, merge). → AC-6.1
- **R22 Project duplicate copies epics** (live ones, with new ids) and maps each copied task's `epicId`. → AC-6.2

## 9. Data contract

`utils/mongo-handler/schema.js` → `epics` gains:

```js
memberIds:  { type: [String], default: [] },
links:      { type: Array, default: [] },
sortIndex:  { type: Number, required: false },
archivedAt: { type: Date, required: false },
archivedBy: { type: String, required: false },
```

`status` gains `cancelled` (validation in `epicRules.js`, not a schema enum). No migration: missing `memberIds`/`links` read as empty; missing `sortIndex` sorts by `createdAt`.

Indexes: keep `{ ProjectID: 1, deletedStatusKey: 1 }`. On tasks, `{ ProjectID: 1, epicId: 1 }` (partial, `epicId` exists): added in PR 3, because `explain` showed the R16 match reading every task of the project (result in `progress.md`). Declared in `createSchema.js` for a new workspace; migration `092-task-epic-index` builds it in the existing ones.

## 10. API contract

All under `/api/v2/epics` (existing auth prefix). Fixed paths (`/assign`, `/assign-many`) before `/:id`. `companyId` from the header; ids validated as 24-hex; response `{ status, statusText, data }`. Writes use `changesEpics(...)` and the agent action named.

| PR | Route | Guard / agent action | Body / query | `data` |
|---|---|---|---|---|
| 1 | `GET /api/v2/epics?projectId=&archived=0\|1` | READ | — | `[Epic]` sorted by `sortIndex`, then `createdAt` |
| 1 | `GET /api/v2/epics/:id` | READ (`ofEpic`) | — | `Epic` with live counts |
| 1 | `PUT /api/v2/epics/:id` | write, `epic.update` | adds `sortIndex`, `memberIds` (PR 3), `cancelled` | `Epic` |
| 1 | `POST /api/v2/epics/:id/archive`, `/restore` | write, `epic.update` | — | `Epic` |
| 3 | `GET /api/v2/epics/:id/summary` | READ | — | `{ total, done, byStatus: [{ statusKey, count }], byAssignee: [{ userId, count }], byTag: [{ tagId, count }], overdue, blocked }` |
| 3 | `GET /api/v2/epics/:id/tasks?cursor=&statusKey=&assignee=&tag=&overdue=1&blocked=1` | READ | `assignee=none` / `tag=none` for tasks with nobody / no tag | `{ items: [TaskLite], nextCursor }`; TaskLite = `{ _id, TaskKey, TaskName, statusKey, statusType, statusText, AssigneeUserId, DueDate, overdue, ProjectID, sprintId, folderId, listName, tagsArray }` |
| 3 | `POST /api/v2/epics/:id/links` | write, `epic.update` | `{ title?, url }` | `Epic` |
| 3 | `DELETE /api/v2/epics/:id/links/:linkId` | write, people only (no agent action) | — | `Epic` |
| 4 | `POST /api/v2/epics/assign-many` | write (projects of every task and the epic), `epic.assign` | `{ taskIds, epicId \| null }` | `{ changed: Number }` |
| 0 | `POST /api/v2/epics/assign` | as today | as today | as today; new 400 for different projects |
| 0 | `DELETE /api/v2/epics/:id` | as today (no agent action) | — | `{ released: Number }` |

Errors:

| Case | HTTP | `statusText` |
|---|---|---|
| Invalid id or body | 400 | what is wrong |
| Task and epic in different projects | 400 | "The task and the epic are in different projects." |
| Not visible / other company | 404 | "Epic not found." |
| No write right | 403 | the guard's standard refusal |
| Archive when not done/cancelled | 409 | "Only a done or cancelled epic can be archived." |
| Write to an archived epic | 409 | "This epic is archived." |
| More than 50 links / members, more than 200 task ids | 400 | "At most N …" |
| A link id the epic does not have | 404 | "Link not found." |

## 11. UI changes

Every string in `en.js` under `Epics`; only tokens and `ah-` classes; dark mode and 390 px; keyboard reachable.

### New screens

| # | Screen | What the user sees | Where | PR |
|---|---|---|---|---|
| N1 | **Epics tab: list** | Toolbar (search, status and owner filters, sort, Archived switch, List \| Timeline switch, "New epic"); rows as in R8; drag handle for manual order; ⋯ per row (Edit, Archive/Restore, Delete) | New `frontend/src/views/Projects/EpicsView/EpicsView.vue`, `EpicRow.vue`; mounted in `Projects.vue` like `FormsView` | 1 |
| N2 | **Epic form** | Name, colour, priority, owner, start, due (members are edited in the detail sidebar, PR 3) | `EpicsView/EpicForm.vue` (built in PR 0 under `components/molecules/Epics/`, moved in PR 1) | 0 |
| N3 | **Delete confirm** | "Delete epic *Checkout*? Its 12 tasks stay but leave the epic." | `ConfirmDelete.vue` | 0 |
| N4 | **Epic detail** | Header (R14); left: task table with filters from the sidebar, "Add existing tasks"; right: progress, Overdue and Blocked tiles, Status / Assignee / Tag tabs, Members, Links, Description | `EpicsView/EpicDetail.vue`, `EpicTasks.vue`, `EpicSummary.vue`, `EpicMembers.vue`, `EpicLinks.vue`, `EpicStatus.vue` (shared with the list row), `epicDetail.js`, `epicPeople.js` | 3 |
| N5 | **Timeline** | Bars, today line, zoom, "No dates" list | `EpicsView/EpicTimeline.vue` | 5 |
| N6 | **Empty states** | "No epics yet" with what an epic is and "New epic"; "No archived epics" | inside `EpicsView.vue` | 1 |

### Existing screens that change

| # | Screen | Today | After | Where | PR |
|---|---|---|---|---|---|
| C1 | Epics popup | Status only, one-click delete | Edit form, confirm, live; removed in PR 1 | `EpicsPanel.vue` | 0, 1 |
| C2 | Toolbar More menu | "Epics" opens the popup | Opens the Epics tab | `ProjectFiltersToolbar.vue:407` | 1 |
| C3 | Task detail picker | All live epics | Hides archived; shows the epic name for a task in an archived epic | `EpicPicker.vue` | 1 |
| C4 | Filter panel | No epic | "Epic" option | `TaskFilter.vue` | 2 |
| C5 | Columns | No epic | "Epic" column | `viewColumns.js` | 2 |
| C6 | Group by | No epic | "Epic" | `groupByOptions.js`, `listGroups.js`, Board | 4 |
| C7 | Bulk bar | No epic | "Set epic" | `ListBulkBar.vue` | 4 |

## 12. Permissions

| Action | Viewer | Member (`task.task_create`) | Agent |
|---|---|---|---|
| See tab, list, detail, timeline, summary | yes | yes | read |
| Create, edit, members, links, order | — | yes | `epic.create` / `epic.update`; removing a link: never |
| Archive, restore | — | yes | `epic.update` |
| Assign one or many tasks | — | yes | `epic.assign` |
| Delete | — | yes | never |

Access is the project's (`requireProjectAccess`); task rows always pass `canReadTask` and `hiddenSprintFilter`.

## 13. Non-functional requirements

- Multi-tenant: `companyId` on every query; `assign-many` checks every task's project.
- Privacy: counts, summary and task lists never include tasks from lists hidden from the caller (same as `countsForProject`); the socket event carries only the project id.
- Reliability: delete marks the epic first, so one of several overlapping deletes lets the tasks go, and puts the mark back if they cannot be let go; assign-many is idempotent.
- Audit: archive, restore and delete recorded with actor and time.

### 13.1 Load this feature adds

Estimates from the code, not measurements, except the epics list: measured 2026-12-17 on a local database at 200 epics and 20,015 tasks (5,000 in epics), 60 calls after a warm-up: p50 83 ms, p95 87 ms. Sizing: a large project has **200 epics** and **20,000 tasks**, 5,000 of them in epics.

| Where | Extra load | Budget the agent must keep |
|---|---|---|
| Epics list | 1 indexed `find` + the existing count aggregation | p95 < 300 ms at 200 epics / 5,000 epic tasks; no per-epic queries |
| Detail summary | 1 aggregation (`$facet` over the epic's tasks) | p95 < 300 ms at 1,000 tasks in one epic; one call per page open, not per tab |
| Detail tasks | 1 indexed page query | ≤ 50 rows a page |
| Socket | 1 event per epic write, only to people who may open the project | Browser refetch debounced 500 ms; never a company-wide broadcast with epic data |
| Group by / filter | No extra request: epics already loaded for the project | Epic list loaded once per project open and on `epicsChanged` |
| Assign-many | 1 read + one write and one task event per task (measured 2026-12-18: about 0.55 s for 200 tasks on a local database) | ≤ 200 tasks a call |
| Browser bundle | One lazy chunk `project-epics` | < 40 KB gzipped; nothing loaded for people who never open the tab |

If a change would break a budget, stop and note it in `progress.md` instead of shipping it.

## 14. Implementation plan

One PR per block, in order. Branch from `origin/staging`.

### PR 0 — `fix(epics): edit, delete confirm, live updates and same-project assign` (R1–R5)
1. `EpicForm.vue` in `components/molecules/Epics/`; use it from `EpicsPanel.vue` row edit.
2. `ConfirmDelete.vue` before delete; error toast.
3. Socket emits in every epic write; `socket/controller/epicSocket.js` (register it where the other relays are loaded); `deleteEpic` unlinks through `moveTasks`; panel and picker reload on `epicsChanged`.
4. Same-project check in `assignTask`.
5. Tokens in `EpicsPanel.vue`, `EpicPicker.vue`; `npm run style:baseline`.
6. Tests: section 15, PR 0. Done when: AC-0.1–0.5.

### PR 1 — `feat(epics): Epics tab with list and archive` (R6–R10)
1. Schema fields (section 9); `cancelled`; `sortIndex` on create.
2. `GET /:id`, list `archived` param and sort, archive/restore, 409 on archived writes; audit.
3. Catalogue entry `view("Epics", <next>, "EpicsView", "epicsview")`; `Projects.vue` lazy import, `case 'EpicsView'`, full-width lists; `ViewsDropdown.vue`; icon in `commonFunction.js`. Check how `addMissingViews` adds a new catalogue view to existing projects and match `FormsView`.
4. N1, N2 (moved), N6; C2, C3; remove `EpicsPanel.vue`.
5. Update convention lists (`tests/conventions/route-guard-coverage.test.js`, `tests/fixtures/agentRoutesOutsideProjects.js`, `tests/agent-rest-route-actions.test.js`) if they flag the new routes.
6. Done when: AC-1.1–1.6.

### PR 2 — `feat(epics): filter and column by epic` (R11–R13)
1. CommonJS helper `views/Projects/composables/epicFilter.js` (query for the `epic` type); `buildFilterQuery` uses it; "Epic" option and its value list in `TaskFilter.vue` (live, archived marked, "No epic").
2. Shared composable for a project's epic names (live + archived, reload on `epicsChanged`); "Epic" column in `viewColumns.js`, the cell in `TaskColumnCell.vue`; opens `?tab=EpicsView`. `epic` filter type in `viewSettings.js`.
3. R13 in `moveTaskFunction`, the cross-project merge, the two converts and the duplicates, with counter deltas and the epic announce.
4. i18n keys under `Epics`; tokens only; `npm run i18n:backfill`.
5. Tests: section 15, PR 2. Done when: AC-2.1–2.3.

### PR 3 — `feat(epics): epic detail page` (R14–R17)
1. Backend: `Modules/Epics/helpers/epicDetail.js` (link, member and task-filter rules, the summary facets, TaskLite) and `Modules/Epics/detailController.js` (`summary`, `tasks`, `links`); `memberIds` in `PUT`; routes before `/:id`; 409 on an archived epic for links and members.
2. `EpicDetail.vue` opened by `epic=<id>` in the query (`EpicsView.vue`), the row name and the Epic column cell open it; header with `EpicForm`, `EpicStatus.vue` and the ⋯ menu.
3. `EpicTasks.vue` (page of 50, load more, add existing, remove, open task, "Open in List view"), `EpicSummary.vue` (progress, tiles, tabs, click to filter), `EpicMembers.vue`, `EpicLinks.vue`, description.
4. i18n keys under `Epics`; tokens only; `npm run i18n:backfill`.
5. Task index `{ ProjectID: 1, epicId: 1 }` (section 9): schema line, migration `092-task-epic-index`, `tests/migration-task-epic-index.test.js`.
6. Tests: section 15, PR 3, plus `tests/epic-detail-view.test.js` for `epicDetail.js`; the new write route in `tests/agent-rest-route-actions.test.js`. Done when: AC-3.1–3.4.
### PR 4 — `feat(epics): group by epic and bulk set` (R18–R19)
1. `POST /api/v2/epics/assign-many` in `Modules/Epics/bulkController.js`, before `/:id`: the 1–200 limit is checked before the project guard reads any task; the guard reads the projects of every task and the epic (an unreadable task answers 404); one project for all tasks (400 otherwise, also when `epicId` is null); the epic live (409 archived). Tasks already in the target are left alone (idempotent); the rest change through `moveTasks` (one task event each), the stored counts of each touched epic are counted again from its tasks (a `$inc` drifted when requests overlapped), each touched epic announced. `epicId` must be sent: `null` removes, a missing one is 400. Agent action `epic.assign`.
2. `EPIC_GROUP = 'epic'` in `viewSettings.js` (`GROUP_BY`, so a saved view keeps it); "Epic" in `groupByOptions.js`; CommonJS `views/Projects/composables/epicGroups.js` builds the groups: live epics in manual order (drop target), each archived epic as a read-only group drawn only when it holds a task (its tasks keep their epic, so a grouping does not lose them), then "No epic" (`epicId: null`). Conditions in the `objId` form `/task/find` casts.
3. `helper.js` builds the groups from `projectEpics.js` (no extra request; `useGroupSource` wants the epics while grouped by epic and rebuilds on `epicsChanged`); `taskInGroup` matches by `epicId`; Board uses it. A drop, and a task added inline in an epic group, call `/epics/assign`; no index write (no server position).
4. "Set epic" in `ListBulkBar.vue` (List, Board, Table): live epics and "No epic", behind `task.task_create`; calls `assign-many`.
5. i18n keys under `Epics`; tokens only. Tests: `tests/epic-assign-many.test.js`, `tests/epic-groups.test.js`; the route in `tests/agent-rest-route-actions.test.js`. Done when: AC-4.1–4.2.
### PR 5 — `feat(epics): epics timeline` (R20)
1. `EpicTimeline.vue`, `epicTimeline.js` and the List | Timeline switch already exist from PR 1 (read-only).
2. Add week/month zoom, drag to move and drag an end to resize (`dragSnap.js`, days), saved with `PUT`; read-only for viewers and archived epics.
3. Done when: AC-5.1.
### PR 6 — `fix(epics): task history and project duplicate` (R21–R22)
1. `Modules/Epics/helpers/epicHistory.js` `recordEpicChanges`: one `HISTORY` row (`Type: 'task'`, `Key: 'Task_Epic'`) for each task whose epic changed, written with one `insertMany`; called after the write in `assignTask`, `assignMany` (both through `putInEpic`, which hands back each changed task as it was before) and `deleteEpic` (`moveTasks` hands back `taskIds`). The actor is the signed-in user, names are escaped, a line that fails is logged and does not fail the request.
2. `Modules/ProjectDuplicate`: `readSource` reads the live epics; `writeStructure` writes `rules.epicCopies` before the project, so a saved view's epic filter is mapped too, and an epic the copy does not have leaves the filter (also in a project template); `taskCopy` maps `epicId`; the counts are added batch by batch; `discard` drops the copied epics. Dates follow `include.dates`, owner and members follow `include.assignees` and are kept only when they are on the copy.
3. Tests: `tests/epic-history.test.js`, `tests/epic-duplicate.test.js`. Done when: AC-6.1–6.2.

### Docs PR into `staging` after merges (Prinsa merges)
`npm run version:log`, `npm run api:doc`, commit `docs/BETA-LOG.md`, `docs/API.md`, `docs/api/openapi.json`, tick `progress.md` (Rule 4).

## 15. Tests to write

Unit tests in `tests/` with `tests/fixtures/fakeMongo`, like `tests/epic-progress-viewer.test.js`.

| PR | File | Cases |
|---|---|---|
| 0 | `tests/epic-live-updates.test.js` | Every write emits `module: 'epics'` with the project id; delete emits one task update per released task; the relay sends only to people who may open the project |
| 0 | `tests/epic-rules.test.js` (extend) | Assign refused across projects |
| 1 | `tests/epic-archive.test.js` | Archive only done/cancelled (409); writes, links and assign on archived → 409; restore; archived hidden from default list, shown with `archived=1`; agent may archive, may not delete |
| 1 | `tests/epic-read.test.js` | `GET /:id` 404 for other company and for a project the caller cannot open; sort by `sortIndex` |
| 2 | `tests/epic-filter.test.js` | `epicFilter.js` builds "is", "is not" and "No epic" queries; such a query sent to `POST /api/v1/task/find` matches a stored ObjectId `epicId` and a task with none; a task moved or merged into another project loses its `epicId` and the old epic's counts drop; a duplicate into another project has no `epicId`, one in the same project keeps it and counts |
| 3 | `tests/epic-summary.test.js` | Counts by status, assignee, tag; overdue and blocked rules (section 4); tasks in hidden lists excluded; tasks page ≤ 50 with cursor |
| 3 | `tests/epic-links-members.test.js` | Non-member refused; `javascript:` URL refused; 50-item limits; delete link by id |
| 4 | `tests/epic-assign-many.test.js` | Mixed projects refused; 201 ids refused; unreadable task refused; idempotent; one event per changed task |
| 6 | `tests/epic-duplicate.test.js` | Copied project has copied epics and remapped `epicId` |

## 16. Acceptance criteria

**PR 0**
- [x] AC-0.1 Name, owner, dates, priority and colour change from the popup and stay after reload.
- [x] AC-0.2 Delete asks first, names the epic and its task count; Cancel changes nothing; a failed delete shows an error.
- [x] AC-0.3 A second person with the project open sees a new, edited or deleted epic within a second, and released tasks lose their epic on open boards, without reload.
- [x] AC-0.4 Assigning a task to an epic of another project is refused.
- [x] AC-0.5 `npm run style:check` passes with the epic files' baselines at 0 colours.

**PR 1**
- [x] AC-1.1 Every project shows an Epics tab; the More-menu item opens it; the popup is gone. (Read as: every project can add it from "+ View" and the More menu opens it; confirmed by Prinsa 2026-12-17.)
- [x] AC-1.2 `GET /:id` returns the epic with the caller's counts.
- [x] AC-1.3 Search, status and owner filters, all sorts and drag order work and are remembered after reload.
- [x] AC-1.4 `cancelled` can be set and shows in every status control.
- [x] AC-1.5 Only done or cancelled epics archive; archived ones are read-only, hidden from the picker, listed under "Archived", and restore.
- [x] AC-1.6 i18n, style checks and tests pass; the tab works in dark mode and at 390 px; it is a separate lazy chunk under 40 KB gzipped.

**PR 2**
- [x] AC-2.1 Filtering List, Board and Table by one epic or "No epic" shows exactly those tasks.
- [x] AC-2.2 The Epic column in List and Table shows each task's epic (archived ones too) and opens the Epics tab.
- [x] AC-2.3 A task moved, merged or duplicated into another project has no epic, and the old epic's counts drop.

**PR 3**
- [x] AC-3.1 `…?epic=<id>` opens the detail directly; Back returns to the list; header edits save.
- [x] AC-3.2 The task list matches the epic's progress count; add existing and remove work.
- [x] AC-3.3 Status, assignee and tag counts, Overdue and Blocked match the task list; clicking one filters it.
- [x] AC-3.4 Members and links can be added and removed; a bad URL is refused.

**PR 4**
- [x] AC-4.1 Group by Epic in List and Board; dragging a task to another epic group changes its epic for everyone.
- [x] AC-4.2 "Set epic" on 20 selected tasks puts all 20 in the epic in one action.

**PR 5**
- [x] AC-5.1 Dragging or resizing a bar saves new dates; viewers cannot drag; undated epics are listed beside.

**PR 6**
- [x] AC-6.1 A task's history shows its epic changes.
- [x] AC-6.2 Duplicating a project copies its epics and keeps each task in its epic.

## 17. Success measures, rollout and risks

**Success:** after 30 days of dogfooding, epics are opened from the tab (not the More menu); no epic deleted by mistake is reported; group/filter by epic used in at least one saved view per active project.

**Rollout:** PR 0 alone first (small, fixes live bugs); PR 1–3 together make the feature visible; PR 4–6 follow. Release notes and a help article after PR 3.

| Risk | Mitigation |
|---|---|
| Filter never matches because ids arrive as strings | R11 sends ids in the `objId` form `/task/find` already casts; AC-2.1 test through that route |
| Summary slow on big epics | One `$facet` aggregation; 13.1 budget; optional index |
| Group drag fights server group positions | Epic groups have no server position, like custom fields |
| Two UIs for epics during the change | `EpicsPanel.vue` removed in PR 1 |
| Socket leaks epic names to people outside the project | Event carries only `projectId`, sent only to people who may open it |

## Resources
- `reports/Epics-Gap-Report-Plane-vs-AlianHub.md` — research, Plane comparison, the 8 gaps and 5 risks (local, not committed).
- `reports/Plane-vs-AlianHub-Priority-Gap.md` (H2, H3), `reports/Plane-vs-AlianHub-Frontend-Gap.md` (A4, A5, B15, C1).
- Plane docs: https://docs.plane.so/core-concepts/modules
