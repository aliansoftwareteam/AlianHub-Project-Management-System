# AlianHub Agents — step 2 report

Weeks 3–4 of the feature plan: the first working job. Plan: [Tasks/active/130-agents-app-step-2/task.md](../../Tasks/active/130-agents-app-step-2/task.md). Built overnight on 2026-12-21 without a review between steps, as Harmit asked.

## The short answer

**A task given in AlianHub to an agent set to "Runs on my computer" is taken by the owner's PC, done there by Claude Code on the owner's plan, and the result lands on the task as one comment.** The real-job check passed all four cases:

- the plain job;
- the app killed mid-job;
- the AlianHub server restarted mid-job;
- two PCs racing for one job.

The check used 17 real Claude jobs (haiku, Claude Code 2.1.353).

What is not proven tonight, because it needs a person:

- Anthropic's installer on a PC that never had Claude Code.
- A free Claude account for the plan words.
- Recordings from older Claude Code versions.

## The real-job check

`agents-app/spikes/first-job/run.js`. It starts a throwaway AlianHub (e2e harness, MongoDB on port 27120), a person, an agent set to run on their computer and a task assigned to it. The app's own job loop, runner and parser then do the job.

| # | Case | Result | Task given → taken | Given → Claude started | Job | Jobs | Comments |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Plain job, picked up from the live note | Pass | 226 ms | 480 ms | 8.9 s | 1 | 1 |
| 2 | App killed mid-job; a new loop on the same record carries on with `--resume` | Pass | 192 ms | 403 ms | 6.6 s + 6.5 s | 2 | 1 |
| 3 | Server stopped 2 s into the job, down 7.2 s, started again on the same database | Pass | 25 ms | 59 ms | 6.6 s | 1 | 1 |
| 4 | Two PCs of the same person take at once | Pass: one wins, the other gets "taken by Spike PC A" | 37 ms | 66 ms | 4.7 s | 1 | 1 |

- In case 3 the job finished while the server was down. The app kept the answer on disk and delivered it after the restart. Live notes came back 7.1 s after the server did.
- **Passes:** each of the 5 passes worked on `/mcp` during its job and was refused (401) once its job ended.
- **Secret scan:** clean. The job folders, the app's job records, the results, the run log, Claude's own transcripts for those folders and the server logs hold no `ahp_` pass, nothing shaped like a JWT, and none of the literal tokens or the password.
- **Jobs used: 17** of the ~40 allowed. There were five script runs: two for case 1 alone and three full runs of five jobs. The final full run is the one in the table.

**One gap found and fixed.** A job notice that arrived while the app was already checking for jobs was dropped. The job then waited for the next check, a minute later. Seen once, in an early run. The app now checks again (commit `83f194713`, with a test).

## What was built

### Server (F5, F2)

All under `/api/v2/agents`, for a signed-in person only; another person gets 404. Answer shapes are in `Tasks/active/130-agents-app-step-2/server-notes.md`.

- **`POST /runs/:id/take`:** one conditional update, so only one PC wins.
  - The loser gets 409 with the winner's name.
  - The same PC taking again gets 200, for a restarted app.
  - A removed PC gets 410.
- **`GET /runs/waiting?computerId=`:** the person's untaken jobs, oldest first, plus this PC's own running ones.
- **`POST /runs/:id/passes`:** one pass for the agent in this job (new token kind `run_pass`), bound to the agent and the run, with the agent's own actions and projects.
  - Only its hash is kept. It lasts 7 days at most.
  - Asking again ends the earlier passes.
  - The check sits in `resolveToken`, so MCP and REST both refuse a pass once its run is done, failed or stopped, or when its agent is no longer the run's agent.
  - Passes are kept out of the token list and the expiry notices.
- **`POST /runs/:id/state`:**
  - `working`;
  - `resting` with one of `plan_limit`, `offline`, `asleep`, `signed_out`, `server_down` and an optional `resumeAt`;
  - `done` with the result, which posts the comment **once** as the agent. A second `done` is 200 and posts nothing;
  - `failed` with plain words.
  - Ending a job by any path ends its passes.
- **Sign of life:** a PC's `alive` also stamps its running jobs.
- **24-hour sweep** (`agent.silent-computer-runs`, every 30 min): a job whose PC was silent for 24 h is marked `offline` and the owner is told once. It is not failed. `reapStale` still leaves PC jobs alone.
- **Socket notes, to the owner's sockets only:** `run.waiting`, `run.stop` (stop, pause-all, project pause) and `computer.removed`, on `agentsChanged`.
- **`PATCH /computers/:id`:** renames the PC (1–60 characters).
- **Each MCP call is recorded** (step 1 open question 2, default yes): one `apiActivityLogs` row per `tools/call`, with the token, tool, agent and run.
- **Audit:** new key `agent.computer.run`, with words in every locale.
- **Tests:** `tests/agent-computer-runs.test.js` and `tests/agent-run-pass-mcp.test.js` (43). Six existing suites were adjusted for `app.patch` and the new activity fields.

### App (F3, F5, F2)

- **`main/claude/find.js`:** finds `claude.exe` (`AH_CLAUDE_BIN`, the native install, or the exe behind the npm shim) and its version.
- **`main/claude/account.js`:** asks Claude Code itself (`claude auth status --json`) and keeps only signed-in, method and plan.
  - "Sign in" opens Claude's own sign-in in its own window. The console and single sign-on ways, and an API key, stay available (3.3).
  - The app never reads Claude's files.
- **`main/claude/install.js`:** Anthropic's own Windows installer (`install.ps1`), only after the person agrees. It was not run tonight.
- **`main/claude/runner.js`:** the PRD's command, the pass only in the child's environment (`AH_PASS_LEAD`, named in the config as `${AH_PASS_LEAD}`), the folder fence (moved out of the spike into `main/claude/fence/`), and stdin kept open.
- **`main/claude/parser.js`:** turns each line into a step. Endings are done, failed, plan used up (with the time it's back), signed out, or no Claude Code in the plan. An unknown line is logged and skipped.
- **`main/jobs/jobLoop.js` and `jobStore.js`:** take, get the pass, report working, run, report done or failed.
  - One job at a time, in a folder per job.
  - The record on disk holds the run id, the conversation id and an answer not yet delivered; never the pass.
  - After a restart the app takes its own running job again with `--resume`.
- **`main/helpers/liveNotes.js`:** connects to the server's socket the way the web app does. A check every 60 s is the fallback.
- **Removed PC:** signs out at once on `computer.removed`.
- **Rename:** the PC's name can be changed on This computer.
- **Connect view:** the Claude card is live (found / Install, signed in / Sign in, plan words).
- **Window:** Chromium's occlusion and background throttling are off (step 1 open question 1, default yes).
- **`scripts/claude-nightly-check.js`:** one short real job on the newest Claude Code, checked with the parser; `--record` saves a cleaned recording.
- **Tests:** `tests/agents-app-{claude-parser,claude-runner,claude-account,job-loop,live-notes}.test.js`. The fence test now runs against the app's own fence.

## Checks

Run on a clean copy of the committed code at `df05b1708` (steps 2 and 3's server half), with `--maxWorkers=2`, because this PC runs out of memory at half its cores.

| Check | Result |
| --- | --- |
| `npm run lint` (root) | 0 errors, warnings only |
| Backend tests (`unit` + `conventions`) | 33,830 pass, 17 fail in 10 suites |
| New and changed suites (agent computers, runs, passes, MCP, app) | All pass |

**The 10 failing suites all fail for reasons outside this branch:**

- Eight fail the same 17 tests on the base commit `69e015f24` on this PC: `api-doc`, `build-info`, `demo-team-seed`, `knowledge-storage-read`, `process-guards`, `role-prompts`, `upload-routes-order` and `visual-core`.
- The other two never start, because a native library crashes Node first: `knowledge-file-extract` and `knowledge-file-ingest`. `knowledge-file-ingest` only joined the list in this run. Its worker crashed four times while the PC was short of memory. Neither suite nor the code it loads is changed on this branch.

The frontend is untouched in step 2, apart from the audit words in the locale files; `i18n:check` passes.

## How Harmit runs it

1. **The real-job check:** from `agents-app/`, `E2E_MONGODB_URL=mongodb://127.0.0.1:27120 node spikes/first-job/run.js`, or add `--only=1,2,3,4`. It needs a throwaway MongoDB on that port and Claude Code signed in. It uses about 5 jobs.
2. **The app against a local AlianHub:** `npm run nodemon` at the root, then `npm start` in `agents-app/`. Set an agent to run on your computer with `PUT /api/v2/agents/:id` `{ runsOn: 'computer' }`; the switch in the web app comes in step 3. Assign a task to it, and the app takes it.
3. **The nightly check:** `node agents-app/scripts/claude-nightly-check.js`. To run it every night:

   ```
   schtasks /Create /SC DAILY /ST 03:00 /TN "AlianHub Agents nightly" /TR "node <repo>\agents-app\scripts\claude-nightly-check.js --update"
   ```

   This was not done here, because it is a standing change on the PC.

## Differences from the plan

- **Hand-made recordings:** step 1 kept only summaries of its jobs. The parser fixtures follow 2.1.353's shapes, plus a hand-made older and newer shape. The nightly check can record real ones.
- **The fence hook runs on the app's own Electron** (`ELECTRON_RUN_AS_NODE=1`), because the native Claude install brings no `node`. This needs Electron's RunAsNode fuse left on, which is the default. If the app ever turns that fuse off for hardening, the hook needs another runner.
- **The fence root is the job's own folder** until the folder picker (F4, step 3).
- **A free plan fails the job** with words naming the plans that work, instead of resting it, because waiting won't help.
- **`passes` and `state` also take `computerId`** in the body.
- **Only the run's agent's owner** may take a run. A run whose agent has no owner can't be taken.
- **A removed PC's running jobs** are left as they are, not put back in the queue.
- **Making passes doesn't check the `ai_external_clients` right**, which `POST /api-tokens/mcp` does. See open question 2.
- **Comments in step 3:** step 3 makes new agents start comments at "Ask me". The check script switches comments to "By itself" for its agent, so it works with and without step 3.

## New packages

| Package | Where | Why |
| --- | --- | --- |
| `socket.io-client` ^4.8.4 | `agents-app/package.json` | Job notices arrive at once over the server's own socket. Polling would need a call every few seconds from every PC to meet the 10-second start. |

The root `package.json` is unchanged.

## Needs a person

- Running Anthropic's installer on a PC that never had Claude Code (3.1).
- A free Claude account, to see the plan words (3.4).
- Recordings from at least two older Claude Code versions (3.5).

## Open questions

1. **A removed PC's running jobs:** should they go back to the queue, or fail? Tonight they are left as they are.
2. **The `ai_external_clients` right:** should a run's pass need it, as other agent tokens do?
3. **The nightly check:** should it run on a build machine with a test Claude account, rather than on a person's PC?
4. **Rule 4:** `npm run api:doc` in the follow-up docs PR, for the five new routes.
