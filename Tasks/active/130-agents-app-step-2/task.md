---
id: 130
title: AlianHub Agents, step 2 — first working job (weeks 3–4)
status: active
priority: high
depends_on: [129]
created: 2026-12-21
---

# AlianHub Agents, step 2 — first working job

Spec: [docs/agents-app/PRD.md](../../../docs/agents-app/PRD.md) (F2, F3, F5 and the feature plan's "Weeks 3–4"). Builds on step 1 ([129](../129-agents-app-step-1/task.md), [report](../../../docs/agents-app/STEP-1-REPORT.md)).

Harmit said "just do it" for the overnight run (all steps, no OK between them), so this PRD is not waiting for approval.

## Goal

A task given in AlianHub to an agent set to "Runs on my computer" is taken by the owner's PC, done there by Claude Code on the owner's plan, and the result lands on the task as a comment.

## Scope

### Server (F5, F2)

All under `/api/v2/agents`, signed-in person only (same guard as step 1's computer routes), owner of the run only; another person gets 404.

- `POST /runs/:id/take` `{ computerId }` — one atomic update `queued + runsOn:'computer' + no computerId` → `running`, `computerId`, `takenAt`, `lastSeenAt`. Only one PC wins; the loser gets 409 with `takenBy` (the PC's name). The same PC taking again gets 200 (idempotent, for a restarted app). The PC must be the person's own, not removed.
- `GET /runs/waiting?computerId=` — the person's queued computer runs (what the PC may take), oldest first, plus its own `running` runs (to carry on after an app restart).
- `POST /runs/:id/passes` — only for the PC that took the run, only while it is open. Mints one pass (an `ahp_` token) per agent of the job (in step 2: the lead only), bound to `agentId` + `runId`, with the agent's own rights. Returned once; stored hashed. A pass is refused by the MCP endpoint as soon as its run is no longer open (done, failed, stopped) or its agent is no longer the run's agent. Calling again revokes the earlier passes of that run and returns new ones.
- `POST /runs/:id/state` `{ state, reason?, result?, resumeAt? }` from the PC that took it:
  - `working` → stamps `lastSeenAt`, clears `waitReason`;
  - `resting` + `reason` (`plan_limit` | `offline` | `asleep` | `signed_out` | `server_down`) + optional `resumeAt` → stays `running`, sets `waitReason`, `resumeAt`;
  - `done` + `result` (text) → finishes the run and posts the result **once** as a comment on the run's task, by the agent (reuse the server's existing "agent posts a comment" path). A second `done` is 200 with the first result (no second comment).
  - `failed` + `reason` (plain words) → finishes as failed.
  - Ending a run revokes its passes.
- Sign of life: the PC's `POST /computers/:id/alive` also stamps `lastSeenAt` on that PC's running runs. `reapStale` keeps leaving computer runs alone at boot; a separate sweep marks a computer run whose PC has been silent for 24 h with `waitReason: 'offline'` and tells the owner once (existing notification path) — it does not fail it.
- Socket: notes to the owner's sockets only — `run.waiting` (new queued computer run), `run.stop` (a person stopped it), `computer.removed`. Never to the workspace.
- `PATCH /computers/:id` `{ name }` — rename this PC (1–60 chars, trimmed).
- Record each MCP call with the pass that made it (step 1 open question 2, default yes): one activity row per call — token id, agent, run, tool name, time — in the existing `apiActivityLogs` collection if it fits, company-scoped.
- Tests for every route and rule above (one winner under concurrent takes, idempotent take/done, passes refused after the run ends or for another run, comment posted once, 24 h sweep, rename, activity rows).

### App (F3, F5, F2)

- `main/claude/` — Claude Code on this PC:
  - **find** (3.1): resolve `claude.exe` as the step 1 spike did (`AH_CLAUDE_BIN` override); report the version.
  - **install** (3.1): a button that, only after the person agrees, runs Anthropic's own published Windows installer. Tonight it is built and unit-tested with a fake installer, never run on this PC.
  - **sign-in check** (3.2, 3.3): ask Claude Code itself whether it is signed in (its own status command), never read its files. The "Sign in" button opens Claude's own sign-in. All sign-in ways stay available.
  - **plan check** (3.4): a free plan's refusal is turned into plain words naming the plans that work.
  - **runner** (3.5): start a job with the command in the PRD ("How the app starts Claude"), the pass only in the child's environment (`${AH_PASS_LEAD}` in the MCP config), the step 1 fence (settings + hook) moved from the spike into the app. Keeps stdin open.
  - **stream parser**: turns each stream line into an app event (agent, kind per the PRD table, text, file); ends with done / failed / usage limit (+ reset time) / auth error; an unknown line is logged and skipped, never a crash. Tested against recorded output in `agents-app/test-fixtures/` (the step 1 recordings, plus hand-made lines for older/newer shapes).
- **job loop**: listens for `run.waiting` / `run.stop` / `computer.removed` over the server's socket, and also asks `GET /runs/waiting` at start and every 60 s as a fallback; takes a run, gets the pass, runs it in a per-run folder inside the chosen folder (default `Documents\AlianHub Agents` until F4's picker), reports `working`, then `done` with the lead's final text or `failed` with plain words. One job at a time (5.7 comes with teams). The update flag "job busy" (1.5) is set while a job runs.
- **no double work** (5.4): the app keeps the run id and Claude's conversation id on disk (no pass); after a restart it takes its own running run again and continues with `--resume`.
- **name this PC** (2.1): the name on This computer can be changed; it calls `PATCH /computers/:id`.
- **removed** (2.3): on `computer.removed` the app signs out within 10 s (no waiting for the next heartbeat).
- The Connect view's Claude card (screen 02) becomes live: found / not found → Install, signed in / Sign in, plan words.
- **nightly check** (F3): `agents-app/scripts/claude-nightly-check.js` — runs one short real job (haiku) on the newest Claude Code and checks the parser still reads it. Not scheduled on this PC (that would be a standing change); the report says how to schedule it.

### Real-job check

`agents-app/spikes/first-job/run.js`: throwaway local server (e2e harness, MongoDB on port **27120**), a person, a computer agent, a task assigned to it; the app's own modules take the run, start Claude (haiku, one-line task) and report done; pass when the comment is on the task once. Also: kill mid-job and restart (one comment), restart the server mid-job (job goes on), and 2 PCs racing for one run (one winner). At most ~40 jobs; the count goes in the report.

## Out of scope

Teams and helpers (F7), the folder picker (F4), per-action rights (F12), stop/pause UI (F13), the live team screen (F8). Scheduled runs for computer agents stay refused (phase 2).

## Acceptance

- The real-job check passes: one comment, after a kill and restart too; one winner of two PCs; job survives a server restart.
- Every new route has tests; root lint 0 errors; `npm test` failures only where the base commit `69e015f24` fails the same way.
- No pass, token or password in any file, log or command line (checked as in step 1).
- `docs/agents-app/STEP-2-REPORT.md` written; progress.md ticked; small Conventional Commits.

## Needs a person

- Running Anthropic's installer on a PC that never had Claude Code (3.1).
- A free Claude account for the plan check (3.4).
- Recordings from older Claude Code versions (only 2.1.353 is on this PC).
