# Progress: Epics

## Checklist

Steps follow section 14 of `task.md`. Tick a step only when its "Done when" checks pass.

- [x] Prinsa confirms the PRD and decisions D-1 to D-6 (go-ahead on 2026-12-17; decisions taken as proposed)
- [x] PR 0 `fix(epics): edit, delete confirm, live updates and same-project assign`
  - [x] 0.1 `EpicForm.vue`, edit from the popup
  - [x] 0.2 Delete confirm and error toast
  - [x] 0.3 Socket emits, `epicSocket.js`, delete through `moveTasks`, browser reload on `epicsChanged`
  - [x] 0.4 Same-project check in `assignTask`
  - [x] 0.5 Tokens in `EpicsPanel.vue`, `EpicPicker.vue`; style baseline lowered
  - [x] 0.6 Tests (section 15, PR 0); `npm test`, `npm run lint`
- [ ] PR 1 `feat(epics): Epics tab with list and archive`
  - [x] 1.1 Schema fields, `cancelled`, `sortIndex` on create
  - [x] 1.2 `GET /:id`, list `archived` and sort, archive/restore, 409 on archived writes, audit
  - [x] 1.3 Catalogue entry, `Projects.vue` lazy chunk `project-epics`, full-width lists, `ViewsDropdown.vue`, icon
  - [x] 1.4 N1, N2 (moved), N6; C2, C3; `EpicsPanel.vue` removed
  - [x] 1.5 Convention lists (`agent-rest-route-actions`, `project-view-catalogue`)
  - [ ] 1.6 Checked in the running app (AC-1.1, 1.3, 1.5, 1.6 dark and 390 px)
- [ ] PR 2 `feat(epics): filter and column by epic`
- [ ] PR 3 `feat(epics): epic detail page`
- [ ] Docs PR into staging for PR 0–3 (`npm run version:log`, `npm run api:doc`)
- [ ] PR 4 `feat(epics): group by epic and bulk set`
- [ ] PR 5 `feat(epics): epics timeline`
- [ ] PR 6 `fix(epics): task history and project duplicate`
- [ ] Docs PR into staging for PR 4–6

## Last step

PR 0 committed on `feat/epics` (`d247c67d4`). PR 1 built and committed on the same branch; not yet checked in the running app, because the local test server (`D:/AlianHub-epics-local`) was in use by another session. Next: that app check, then PR 2 (filter and column by epic).

## Blockers

None.

## Decisions

Proposed by Claude on 2026-12-14 from the code and the Plane research. Taken as proposed on 2026-12-17, when Prinsa said to build the feature.

| ID | Question | Decision | Confirmed | Why (from the code) |
|---|---|---|---|---|
| D-1 | A task in one epic or many | One (as today) | Yes (2026-12-17) | Task has a single `epicId` (`schema.js:160-164`); group by needs one group per task; Plane's Epic is single-parent too |
| D-2 | Where the page lives | A project tab `EpicsView`; detail inside it with `epic=<id>` in the URL query | Yes (2026-12-17) | Project views are data-driven tabs (`Modules/projectTabs/catalogue.js`); no router change needed; detail URL stays shareable |
| D-3 | Which epics can be archived | Only `done` or `cancelled` | Yes (2026-12-17) | Same as Plane; an unfinished epic is not hidden by mistake |
| D-4 | What members mean | Display and filter only; no access or notification change | Yes (2026-12-17) | Access comes from the project (`requireProjectAccess`); keeps the scope small |
| D-5 | Statuses | Today's three plus `cancelled` | Yes (2026-12-17) | Archive rule (D-3) needs a "stopped" state; Plane's six would crowd the UI |
| D-6 | Separate epic permission key | No; stays `task.task_create` until task 031 | Yes (2026-12-17) | `routes.js:9-12` already ties epic writes to task creation |

## Log

### 2026-12-17
- Prinsa: Epics is their own new project, separate from the connectors work; build it. Decisions D-1 to D-6 taken as proposed. Task moved to `active/`.
- PR 0: `assignTask` refuses a task of another project (400, R4). Create, update, recount, assign and delete emit `module: 'epics'` with the epic id and project only; new `socket/controller/epicSocket.js` sends `epicsChanged { projectId }` to each person who may open that project (`mayReceiveCompany` + `mayReceiveProject`, like `projectSocket.js`). Delete unlinks through `moveTasks` (one task update each), answers `{ released }`, and 404 for an epic already deleted.
- PR 0 frontend: `EpicForm.vue` (name, colour, priority, owner, start, due; sends only changed fields) opens from a row's Edit button; delete goes through `ConfirmDelete.vue` with the task count; save and delete failures toast. `epicsChanged.js` reloads the panel and the task picker 500 ms after a change in their project. Panel and picker use tokens only; the epic colour is a `--epic-color` / `--epic-dot` custom property. Both files left `scripts/style-baseline.json`.
- Tests split in two files instead of one: `tests/epic-live-updates.test.js` (writes, delete, R4 through the routes) and `tests/epic-live-relay.test.js` (who the relay reaches). The R4 case lives there, not in `epic-rules.test.js`, because the check is in the controller, not a pure rule.
- Not checked in the running app: the checkout's `.env` points at the cloud demo database, so AC-0.1 to AC-0.3 still need a look on a local database.
- Root `npm run lint` ignores `frontend/`; the epic frontend files were linted with `frontend`'s own ESLint config.
- Review of PR 0 (senior pass) found and fixed: delete told open boards about trashed tasks too (an update could put a trashed task back on screen), so trashed tasks are now unlinked without an event; `PUT` took any colour string and any name length (now `#rrggbb` and ≤ 120, like create); the form sent a start date alone, which the server checks against due only when both arrive, so it now sends both when either changes; the task picker swallowed assign failures (now a toast, `Epics.assign_failed`); a global `input[type="color"]` rule shrank the form's colour input to a 12px dot (overridden in `EpicForm.vue`, with the reason).
- Checked in the running app on a throwaway local MongoDB (isolated worktree with its own `.env`, nothing on the cloud database): AC-0.1 edit saves name, colour, priority, owner and dates and they stay on reload; AC-0.2 the confirm names the epic and "its 2 tasks", Cancel changes nothing, Delete answers `{ released: 2 }`; AC-0.3 a second tab sees a create and a rename within about 0.55 s and an open task's picker drops a deleted epic without reload (same person in two tabs, not two people); AC-0.4 a task of a duplicated project is refused with 400; 390 px and dark theme fine. Each write costs the writer one extra epics read (its own `epicsChanged` echo), within budget.
- `npm test` on Windows: 14 suites / 42 tests fail; the 4 convention suites (24 tests: `ai-core-boundary`, `ci-e2e-shards`, `retired-flags`, `role-playbooks`) fail the same on a clean `origin/staging` (Windows path separators), so they are not from PR 0.

- Moved to one branch, `feat/epics`, cut from `upstream/staging` (the team repo), at the request of Prinsa's lead: every Epics PR is a commit on it. `fix/epics-quick-wins` had started from the fork's `origin/staging`, which was 559 commits behind (28 Oct), and held no PR 0 commit, only uncommitted work. Conflicts on the move: the 11 locale files (staging added `Platform` and `Plan`; both kept), `EpicsPanel.vue` (staging only renamed legacy classes to `epics-panel-*`; PR 0 side kept and the now-unused `epics-panel-*` style block dropped) and `scripts/style-baseline.json` (PR 0 side). `i18n:check`, `style:check`, eslint on the backend files and `jest tests/epic tests/conventions` (37 suites, 550 tests) pass.

- Second review and test pass on `feat/epics`. Fixed: `PUT` checked one date only against the other when both arrived, so an agent or API call sending only `startDate` could put it after the stored due (now read and compared; the form's workaround comment removed); `PUT` still edited a deleted epic (now `deletedStatusKey: { $ne: 1 }` on its reads and write); the task picker kept its own pick after someone else moved the task to another epic (now reset when `task.epicId` changes); a refused status change left the select showing the new value (now put back). Four cases added to `tests/epic-live-updates.test.js`; three fail with the fixes taken out. Checked in the running app on the local MongoDB (temporary worktree with its own `.env`, removed after): AC-0.1 edit of name, colour, priority and dates kept on a fresh tab; AC-0.2 confirm names the epic and "its one task", Cancel keeps it, Delete unlinks the task and soft-deletes the epic; AC-0.3 a second tab shows a new and a deleted epic without reload, and its task picker follows a move made elsewhere; AC-0.4 cross-project assign answers 400; one-date and colour refusals answer on the live server; 390 px dark fine. Seen, not in PR 0: the Epics panel does not close on Escape. `npm test` on Windows (1,311 suites, 33,542 tests): `subfolders-server` timed out under load and passes alone; the other 10 failing suites (`api-doc`, `build-info`, `demo-team-seed`, `knowledge-*`, `process-guards`, `role-prompts`, `upload-routes-order`, `visual-core`) fail on path separators, file modes and git build info, and none loads the Epics code.

- Manual pass with Prinsa on the local app, tests 1 to 7: create (button, Enter, no dates, blank and space-only names refused), edit of every field kept over a reload, status open → in progress → done → open saved, delete confirm with Cancel and Esc leaving the epic, Delete unlinking its task (task kept, no `epicId`), a second tab following create, rename, delete and a task's epic being deleted, a QA Sandbox task offered none of the Welcome project's epics, 390 px dark fine. All passed.

- PR 0 checked against the PRD, line by line: R1–R5, AC-0.1–0.5, the PR 0 steps in section 14, the section 15 tests and the definition of done all hold. `npm run lint` on every PR 0 file passes. The cross-project assign case (section 15 names `tests/epic-rules.test.js`) lives in `tests/epic-live-updates.test.js`, because the check is in `assignTask`, not in `epicRules.js`. Left for PR 1, as the PR 0 steps do not name it: the `epic.deleted` audit record (section 13 "Audit"), to land with `epic.archived` and `epic.restored`.

- PR 1 backend: `cancelled` status; `memberIds`, `links`, `sortIndex`, `archivedAt`, `archivedBy` in the schema (no migration). A new epic takes the project's lowest `sortIndex` − 1,000; the list sorts by `sortIndex`, then `createdAt`, in JS, so epics stored before the order existed follow the ordered ones (Mongo would sort a missing field first). `GET /:id` reads a live or archived epic with the caller's counts (404 for deleted or another company). `POST /:id/archive` (only `done`/`cancelled`, else 409, per D-3) and `/restore`; archiving or restoring twice changes nothing. `PUT` and assign to an archived epic answer 409 "This epic is archived."; `PUT` now answers 404 for a missing epic. A task may still leave an archived epic (assign with `epicId: null`), so a task is never stuck in one. Archive, restore and delete are recorded as `epic.archived`, `epic.restored`, `epic.deleted` (the delete record was left from PR 0). Agents archive and restore through `epic.update`; delete stays refused.
- PR 1 frontend: `views/Projects/EpicsView/` (`EpicsView.vue`, `EpicRow.vue`, `EpicForm.vue` moved from `components/molecules/Epics/`, `epicList.js` for sort, filter, drag order and remembered choices). Toolbar: search, status and owner filters, sort (manual, name, progress, due date, newest), Archived switch, New epic; create inline; rows as R8 with a ⋯ menu (Edit, Archive/Restore, Delete). Drag order and the grip's up/down arrow keys work only in manual order with no filter. Sort and filters remembered in `localStorage` under `epics.view.<user>.<project>`. Archive on an open epic is shown greyed and explains the rule. The More-menu "Epics" item opens the tab (`openEpicsTab` in `Projects.vue`); the popup is gone. The task picker shows the name of an archived epic through `GET /:id`.
- AC-1.1 read as: the Epics view is in every project's "+ View" catalogue and the More menu opens it in any project; it is not written into every project's tab bar, which would need a write to every project. Prinsa to confirm.
- Tests: `tests/epic-archive.test.js`, `tests/epic-read.test.js` (one fakeMongo per company, so "another company" is a real 404), `tests/epic-list-order.test.js`; shared route caller `tests/fixtures/epicRoutes.js`. `epicList.js` is CommonJS, like `criticalPath.js`, because the root jest does not transform ES modules. `tests/project-view-catalogue.test.js` counts 21 views now.
- Checks: `jest tests/epic tests/conventions tests/agent-rest-route-actions.test.js tests/project-view-catalogue.test.js` pass; `i18n:check`, `style:check` (every Epics file 0 findings), eslint on the backend and the changed frontend files pass. Production build: the `project-epics` chunk is 7.4 KB gzipped plus 1.3 KB of CSS (budget 40 KB); the build needs `NODE_OPTIONS=--max-old-space-size=8192` on this machine, which is not from this PR.
- Not checked in the running app yet: the only local-database server (`D:/AlianHub-epics-local`, port 4000) was running for another session, and changing its files would restart it and write to its database.

### 2026-12-14
- Task created from the Epics research (`reports/Epics-Gap-Report-Plane-vs-AlianHub.md`) and a check of `Modules/Epics`, `EpicsPanel.vue`, `EpicPicker.vue`, task write fields, filter, group-by, socket relays, Goals archive and project tabs.
- Found while checking: task filters arrive as JSON, so an `epicId` filter needs `idForms` casting on the server (R11); epic groups can have no server position, like custom fields (`taskGroupIndex.js`); `moveTasks` can unlink tasks on delete with per-task socket events (R3).
- Build order follows the research: quick wins first (PR 0), filter before the detail page because the detail's "Open in List view" uses it, group by and timeline later.
- API check of every route in section 10 on a throwaway database through the test harness (`reports/Epics-API-Check.md`): the 6 built routes behave as described, the 8 new routes and the `cancelled` / `memberIds` fields are not built, and R4 (cross-project assign) is confirmed. Open point: the old routes answer most errors with HTTP 200 and `status: false`, while section 10 lists 400/404/409.
