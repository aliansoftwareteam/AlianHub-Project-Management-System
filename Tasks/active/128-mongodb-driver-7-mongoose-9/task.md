---
id: 128
title: Move to MongoDB driver 7.8+ and Mongoose 9 (CVE-2026-126837)
status: active
priority: high
depends_on: []
created: 2026-12-16
---

# Move to MongoDB driver 7.8+ and Mongoose 9 (CVE-2026-126837)

## Goal
CVE-2026-126837 ("SRV validation can redirect database traffic") is fixed only in the MongoDB
Node.js driver 7.8.0 and later. Today the production image carries three vulnerable copies
(6.20.0, 6.21.0, 4.17.2), and the Docker scan passes only because `.trivyignore` holds a dated
exception (PR 1903). The end state: one driver copy, 7.8.0 or later, in the image; the exception
gone; the scan gate passing while enforcing.

## Findings that shape the work

| Package | Today | Target | Why |
|---|---|---|---|
| `mongoose` | 8.24.9 (driver `~6.20`) | 9.13.6 | Mongoose 8 cannot use driver 7. 9.13.6 pins driver `~7.9`. |
| `mongodb` (top level) | `^6.18.0` → 6.20.0 | `~7.9.0` | Same range as Mongoose so npm keeps one copy. 7.9 includes the fix. |
| `@langchain/langgraph-checkpoint-mongodb` | 1.4.1 (driver `^6.21`) | 2.0.0 (driver `^7.8.0`) | No override needed. API is the same; `putWrites` gains an optional arg. Needs `@langchain/langgraph-checkpoint` ^1.2 (today 1.1.5), which `@langchain/langgraph` 1.4.14's `^1.1.5` already allows. |
| `@hokify/agenda` | 6.3.0 (driver `^4`) | replaced by `agenda` 6.2.9 + `@agendajs/mongo-backend` 4.0.6 | See agenda decision. |
| `migrate-mongo` | 11.0.0 (peer driver ≤6) | removed | Not used: the app runs its own runner (`migrations/index.js`). Its only reference is an unused `status` import in `Modules/ProjectTemplates/controller.js`. |
| `@opentelemetry/instrumentation-mongodb` | 0.75.0 | unchanged | Already patches driver `>=4.0.0 <8`. |

Other driver 7 breaking changes (Node ≥20.19, `stream()` transform, MONGODB-CR, removed client
options such as `useNewUrlParser`, `drop()` returning false on a missing namespace) do not touch
this code. The one `drop()` caller (`Modules/Instance/backups.js`) already handles both behaviours.
Cursors no longer send a default `batchSize` of 1000 on `getMore`; that changes round-trips, not
results.

### Mongoose 9 changes that hit this codebase
1. **Pre middleware without `next()`**: one hook, `taskSchema.pre('insertMany', function (next, docs))`
   in `utils/mongo-handler/createSchema.js`. In 9 the hook receives `(docs)` and must not call `next`.
2. **Update pipelines throw by default**: `MongoDbCrudOpration` calls Model methods, so these
   intentional pipelines would start throwing: `Modules/Company/helpers/companyCounters.js`,
   `Modules/Project/controller/updateSprint.js` (favourites), `Modules/Workflows/store.js`,
   project rule role updates, scrum lifecycle writes, `migrations/043-knowledge-chunk-size.js`,
   `migrations/lib/textIdFields.js`. Each gets an explicit `updatePipeline: true` (see decision).
3. **`new: true` deprecated** (runtime warning, still works): ~25 backend files. Converted to
   `returnDocument: 'after'`, which also is what the native driver understands.
4. **SchemaType `caster` removed**: one test (`tests/migration-knowledge-embeddings.test.js`) moves to
   `embeddedSchemaType`.
5. Not used here: `doValidate`, `promiseOrCallback`, `isAsync` hooks, `noListener`, `skipId`,
   `background` index option, UUID schema type, `use$geoWithin`, callbacks on `doc.updateOne`.
   `isValidObjectId` is only called on string ids.

## Decisions

- **Agenda: replace** `@hokify/agenda` with upstream `agenda` 6.2.9 + `@agendajs/mongo-backend`
  4.0.6. It is the same maintainer's continuation of the hokify fork, supports driver 6 and 7, and
  stores jobs with the same field names (`name`, `data`, `type`, `nextRunAt`, `lockedAt`,
  `lastRunAt`, `lastFinishedAt`, `failedAt`, `failCount`, `failReason`, `disabled`, `priority`), so
  the existing `global.automation_jobs` rows and the counts in `Modules/Instance/controller.js` keep
  working. Only `Modules/Automations/engine/queue/agendaDriver.js` changes (constructor takes
  `backend: new MongoBackend({ address, collection })`). The package is ESM-only: Node 24 loads it
  with `require()`, but Jest does not, so the driver loads it lazily in `start()` and unit tests keep
  mocking it; the integration suite exercises the real package through the harness server.
  Patching or forking hokify was rejected: a patched lockfile entry or a fork is code we would own
  forever for a library whose maintainer already ships the fix.
- **Update pipelines: opt in per call**, not `mongoose.set('updatePipeline', true)`, so Mongoose's
  new refusal stays on for every update that is not meant to be a pipeline.
- **One driver copy enforced by a test**: a conventions test reads `package-lock.json` and fails if
  more than one `mongodb` package is installed or any is below 7.8.0.

## Scope
- `package.json` / `package-lock.json`: the version moves above; remove `migrate-mongo` and
  `@hokify/agenda`.
- `utils/mongo-handler/createSchema.js` insertMany hook.
- `updatePipeline: true` at every intentional pipeline update (audited by grep, listed in progress.md).
- `new: true` → `returnDocument: 'after'` in backend code and the tests that assert it.
- `agendaDriver.js` on the upstream package; its unit tests.
- Remove the unused `migrate-mongo` import.
- `.trivyignore`: remove the CVE-2026-126837 entry (file and its header stay).
- New conventions test for the single driver copy.
- Branch from `origin/staging`, PR into `staging` titled
  `fix(deps): move to MongoDB driver 7.8 and Mongoose 9`.
- Rule 4 follow-up after merge: `npm run version:log`, `docs/BETA-LOG.md`, this task's progress.md
  (`api:doc` only if a route changed; none is planned).

## Out of scope
- `alianhub-cloud` (has Mongoose 8.24.5 / driver 6.20) unless agreed separately.
- The `TRIVY_ENFORCE` repo variable, and any new `.trivyignore` entry.
- Bumping the OpenTelemetry stack, LangGraph itself, or other unrelated dependencies.
- TypeScript-only Mongoose 9 changes (the backend is JavaScript).
- Refactoring code that merely uses Mongoose 8 idioms still valid in 9.

## Acceptance criteria
- [ ] `npm ls mongodb` shows exactly one installed `mongodb`, version ≥ 7.8.0; `npm ls mongoose` shows 9.x.
- [ ] No `@hokify/agenda` or `migrate-mongo` in `package-lock.json`.
- [ ] The single-driver conventions test passes, and fails when a second copy is added.
- [ ] `npm test` (unit + conventions) passes.
- [ ] `npm run test:integration` passes against a real throwaway mongod, including automations
      (agenda enqueue, schedule, `every`), AI agent memory/checkpoints, and migrations.
- [ ] A manual smoke on the dev server: an automation fires through agenda; an agent run resumes
      from its checkpoint; `migrations` run on a fresh and an existing database; existing
      `automation_jobs` rows written by hokify are picked up.
- [ ] `.trivyignore` no longer lists CVE-2026-126837.
- [ ] `.github/workflows/docker.yml` dispatched on the PR branch with `TRIVY_ENFORCE` unset:
      "Scan for critical CVEs" passes; run link posted on the PR.
- [ ] PR into `staging` is green.
- [ ] After merge: `docs/BETA-LOG.md` updated via `npm run version:log`; progress.md ticked.

## Constraints & notes
- Low-RAM machine: one background build, test run or container at a time.
- Driver 7 and Mongoose 9 need Node ≥ 20.19; the runtime is Node 24 (task 127).
- The CVE is reachable only with `mongodb+srv://` URLs (Atlas installs, `docs-site/admin/install-docker.md`).

## Resources
- Mongoose migration guide: https://github.com/Automattic/mongoose/blob/master/docs/migrating_to_9.md
- Driver 7.0.0 release notes: https://github.com/mongodb/node-mongodb-native/releases/tag/v7.0.0
- Agenda: https://github.com/agenda/agenda
