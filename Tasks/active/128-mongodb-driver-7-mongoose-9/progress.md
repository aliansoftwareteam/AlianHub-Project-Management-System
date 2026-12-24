# Progress: Move to MongoDB driver 7.8+ and Mongoose 9 (CVE-2026-126837)

## Checklist

- [x] PRD agreed
- [x] Dependencies moved; `npm ls mongodb` shows one copy, 7.9.1
- [x] Single-driver conventions test (`tests/conventions/mongodb-driver.test.js`)
- [x] insertMany hook on the Mongoose 9 signature
- [x] Update pipelines opt in with `updatePipeline: true` (audit list below)
- [x] `new: true` → `returnDocument: 'after'`
- [x] Agenda driver on `agenda` + `@agendajs/mongo-backend`
- [x] `migrate-mongo` and its unused import removed
- [x] CVE line removed from `.trivyignore`
- [x] Unit + conventions suite green (apart from Windows-only failures, see log)
- [x] Integration suite green against a throwaway mongod (171/180 locally; the rest Windows/no-frontend-build only)
- [x] Smoke: agenda jobs (incl. rows hokify wrote), agent checkpoints (incl. ones 1.4.1 wrote), migrations
- [x] PR into staging opened and green — #1905 `91b30f43` (15.1.1-beta.4)
- [x] Docker workflow dispatched on the branch; scan passes (run 49754488014)
- [x] After merge: `npm run version:log`, BETA-LOG committed in the docs PR
- [ ] Staging server checked by hand: automations, scheduled jobs and agent runs

## Update pipeline audit

Every update whose second argument is an array, found by searching for `[{ $set|$unset|$addFields|$project|$replaceWith|$replaceRoot`
and for functions that build update arrays. All reach Mongoose through `MongoDbCrudOpration`:

- `Modules/Company/helpers/companyCounters.js` — seat/counter steps
- `Modules/Project/controller/updateSprint.js` — adding a favourite (only the `$addToSet` branch is a pipeline)
- `Modules/Project/controller/updateProject.js` — `$addToSet` on a project builds `$set` stages with `push()`;
  missed by the first search, found by the integration suite (project updates returned 500)
- `Modules/Workflows/store.js` — `resetSteps`
- `migrations/043-knowledge-chunk-size.js`
- `migrations/lib/textIdFields.js` — used by migrations 058–060

Checked and not pipelines: `Modules/Sprints/controller.js` spreads the update into an object; project rule role
updates are `{ $set: { roles } }`; Audit and notification-count arrays are aggregate pipelines. A second sweep for
aggregation-only operators (`$setUnion`, `$literal`, `$concatArrays`, `$cond`, `$ifNull`, `$isArray`, `$toObjectId`,
`$addFields`, `$replaceWith`, `$replaceRoot`) next to update calls found only aggregates besides the list above.

## Last step

Merged as #1905 (15.1.1-beta.4). The staging server first ran it on 2026-12-23. Left: the hand check there before release.

## Blockers

None.

## Log

### 2026-12-16
- Task created from the investigation of the upgrade surface (see task.md "Findings").
- PRD approved. Branch `fix/mongodb-driver-7-mongoose-9` from `origin/staging`.
- Installed: mongodb 7.9.1 (one copy), bson 7.3.4, mongoose 9.13.6, checkpointer 2.0.0 with
  `@langchain/langgraph-checkpoint` 1.2.3, agenda 6.2.9 + `@agendajs/mongo-backend` 4.0.6.
  `@hokify/agenda` and `migrate-mongo` gone from the lockfile.
- Checkpointer 2.0.0 release note: driver 7.8+ ignores `timeoutMS`. Not used here:
  `mongoTimeoutOptions()` sets only `connectTimeoutMS`, `serverSelectionTimeoutMS`, `socketTimeoutMS`.
- Agenda: the new package loads with plain `require()` on Node 24. The driver requires it inside `start()`,
  because Jest cannot load ESM. A database that cannot be reached at start behaves as with hokify: the
  connect rejection is logged by the process guard and `start()` waits.
  The Mongo backend now creates `findAndLockNextJobIndex` on `global.automation_jobs` at start (hokify did not).
- Local Jest note: from a worktree under `.claude/`, `jest.config.js` matches no tests (`<rootDir>/.claude/`
  ignore, and `<rootDir>` with `\.claude` breaks `testMatch` on Windows). Ran with a scratch config using
  path regexes. CI paths are unaffected.
- Unit + conventions: 1297/1310 suites passed. Fixed the 5 failures caused by this change (assertions on
  `new: true`, migration options, and the agenda mock). The other 8 fail on Windows only (backslash paths,
  symlink EPERM, POSIX file modes, git `nul`) and touch no Mongo code. `knowledge-file-ingest` passes alone
  (55/55) and segfaults only when it shares a Jest process with other suites on Windows.
- Integration, first run: 124 suites failed with "Missing required sub-document 'driver' in the client
  metadata document". Driver 7.9 loads `os` with a dynamic `import()`; Jest refuses it without
  `--experimental-vm-modules`, the driver swallows the error and sends empty handshake metadata.
  Production (plain Node) is unaffected. Fix: `npm run test:integration` runs Jest under
  `node --experimental-vm-modules`. Four of the failed suites (44 tests, including the real agenda
  queue) then passed.
- Integration, second run: 171 passed, 8 failed. Four were real fallout of one miss: project `$addToSet`
  in `updateProject.js` is a pipeline built with `push()`. Fixed with `updatePipeline: true` (merged with
  `arrayFilters` when present); those four suites then passed (40/40). The other four fail locally only:
  `mcp-authorization` and `skill-declared-reads-run` (Windows backslashes stripped from a `-r` preload path),
  `content-security-policy` and `drive-picker-popup` (they check the app shell, which needs `frontend/dist`;
  CI builds it before the integration job).
- Smoke checks against a throwaway `mongo:7` (scripts kept outside the repo):
  - Agenda: rows in the shape hokify 6.3.0 wrote (one-off and repeating) were picked up and ran; new
    `now`, `schedule`, `every` and `touch` all ran; no failures; `findAndLockNextJobIndex` created.
  - Checkpointer: a thread written by checkpointer 1.4.1 on driver 6.22 resumed under 2.0.0 on driver 7.9.1
    (count 1 → 2); store memory written by 1.4.1 read back; new thread and state history work.
  - Mongoose path: insertMany hook drops `extraLists`; pipeline with opt-in runs; pipeline without opt-in
    is refused; favourite pipeline and `returnDocument: 'after'` return the written document.
  - Migrations: `up --dry-run` refused every write (write guard on driver 7 prototypes), nothing applied,
    0 failed. `up` on a fresh install with seeded data applied all 86: 043 set `textBytes` (3, 6), 058
    converted a hex `ProjectId` to ObjectId, left `''` alone, kept `updatedAt`. `verify`: 19 pass, 0 fail.
    A second `up` on that existing database: "Nothing to do".
- Lint on every changed file: 0 errors (33 existing warnings).

### 2026-12-23
- The staging deploy restarted another PM2 process, so the server kept running the code from before this change until #1912 (15.2.0-beta.9). It then started on Node 24 and connected to every workspace's database.
