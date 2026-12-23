# Progress: Previous-page cursor for Everything and the AI-app list tools

## Checklist

- [x] Phase 1: backward read and previous cursor in `everythingQuery.js`
- [x] Phase 1: `prevCursor`, `hasPrevious` and the first-page fallback in the Everything route
- [x] Phase 1: tests in `everything-query` and `everything-endpoint`
- [x] Phase 2: previous cursor in `Modules/Mcp/cursor.js`, passed through by every paged tool
- [x] Phase 2: cursor input text, tests (`mcp-prev-cursor`, `mcp-tools-v2`, `mcp-data-tools`, `mcp-thread-versions-timesheet`)
- [x] `scripts/api-doc.meta.json` and `docs/MCP-AGENT-GUIDE.md`
- [x] Run the unit and conventions suites
- [x] Scale probe: backward query plan with up to 200 projects (AC-14), on a local MongoDB
- [x] Live check: both servers, the Everything view and `prevCursor` through the running API
- [ ] Commit and open the PR into `staging`
- [ ] Docs PR into `staging` after merge: `npm run api:doc`, commit `docs/API.md`, `npm run version:log`

## Last step

Built, tested and checked against a running server and MongoDB; committed on `feat/my-work`. Left: the PR into `staging`, and the docs PR after merge.

## Blockers

None.

## Log

### 2026-12-17
- Task created from `Feature12_PrevCursor_PRD.pdf`; open questions taken as the PRD proposes.
- Everything: `pagePipeline` takes `backward`, which flips both the key and the `_id` direction, so the range and `_id` comparisons mirror and the same migration-067 indexes are walked in reverse. The route reads the undated part before an undated position, then the dated part (from its end after crossing over), `limit + 1` rows in all.
- Everything cursor: a previous cursor carries `d: "b"` and `q` = sha256 of the binding plus "before", so today's decoder (which compares `q` to the forward binding) refuses it. `decodeCursor` now returns `{ value, id, before }`.
- MCP: `cursor.open` returns `{ offset, before }`; a previous cursor at offset 0 is refused, since reading it would send `limit: 0`, which MongoDB reads as no limit. `cursor.links()` adds `nextCursor` and `prevCursor` only when present, used by every paged tool.
- Decision: an AI-app previous cursor that finds no rows answers with the first page, like FR-7.
- `docs/API.md` is left for the docs PR (Rule 4); only `scripts/api-doc.meta.json` changes here.
- `frontend/tests/fixtures/everythingResponses.json` rewritten with `UPDATE_EVERYTHING_FIXTURE=1`: only `prevCursor` and `hasPrevious` are added, every recorded `nextCursor` is unchanged.
- Runs on Node 26 locally (the project wants 24.x): `jsonwebtoken` fails to load there (`SlowBuffer` is gone), and Node's own `localStorage` hides jsdom's in vitest. Run with a local `SlowBuffer` shim and `NODE_OPTIONS=--no-webstorage`; neither is committed. Everything and MCP suites: 77 suites, 3,141 tests pass. Web app Everything specs: 99 of 99 pass.
- Local Node replaced with 24.23.0 (the `.node-version`), dependencies reinstalled. With no shim or flag: Everything and MCP suites 77 of 77 pass (two MCP suites timed out while the frontend install ran beside them, then passed alone); web app Everything specs 99 of 99 pass. The full suite was not rerun on Node 24.
- Full `npm test` on Node 26 with the shim (unit + conventions): every conventions suite passes. Four unit suites (`storage-change-scope`, `knowledge-file-ingest`, `knowledge-file-extract`, `agent-skill-declared-reads-run`) timed out under the full run and pass alone. `api-doc.test.js` › "names a file that differs or is missing" fails on Windows only (expects `docs/API.md`, gets `docs\API.md`), apart from this task.

### 2026-12-18
- Live run on Node 24 with a local MongoDB, a fresh install (setup API) and `npm run demo:seed`. `POST /api/v2/tasks/everything` with `limit: 4` over 23 tasks, all four sorts: 6 pages forward, 23 distinct rows, and walking back with `prevCursor` from the last page gives the same pages. A first page has `prevCursor: null` and `hasPrevious: false`; every later page has both. Page 2's `prevCursor` returns page 1 exactly. A previous cursor sent with another sort, or with `d` removed, is a 400 with `field: "cursor"`. Cursors are 178 (next) and 188 (previous) characters.
- Web app: the Everything view loads and fetches its next page as before; no console errors apart from the dev proxy's `/health` 404.
- Plans: 3,000 extra tasks, page size 51, positions 10, 50 and 90 per cent into the order, read with `explain('executionStats')`. Up to 200 projects the backward page reads the same migration-067 index as the forward one, about 52 to 60 documents for 51 rows. One exception is shared with the forward page: in the last tenth of the range, in the direction of reading, MongoDB sometimes picks the single `DueDate_1` index and sorts in memory, reading about 245 documents. Forward pages do the same at the mirrored position, so this is not new here. `updatedAt` pages read 52 documents in every case. At 201 projects every page sorts in memory in both directions, as `docs/PERFORMANCE.md` already says for forward pages.
- The web dev server ran out of memory at the default heap on this 12 GB machine. It builds with `--max-old-space-size=4096`, through a local `alianhub-web-4g` entry in `.claude/launch.json` that is not part of this change. The probe tasks and projects were removed afterwards.

### 2026-12-21
- Renumbered from 128 to 129: `staging` had already given 128 to the MongoDB driver and Mongoose 9 task, so the two rows clashed in `Tasks/index.md`. The feature commit `a3192af12` still says "Task 128" in its message.
- Rechecked against PRD section 15: AC-1 to AC-13 and AC-15 to AC-25 hold, AC-22 waiting for the docs PR (`npm run api:doc` was run and reverted; it adds `prevCursor` and `hasPrevious` to `docs/API.md` and changes only the build hash in `openapi.json`). AC-14 keeps the exception logged on 2026-12-18. The seven feature suites pass, 352 tests. Other suites that failed on this Windows machine fail on path separators (`\` for `/`), git's `nul`, symlink rights or memory, and none reads a file this task changed.

### 2026-12-22
- Merged `staging` (#1908, #1910) to clear the PR conflict. `staging` had given 129 to the task-planning Saturday task, so this task moved to 130 and both rows stay in `Tasks/index.md`.
