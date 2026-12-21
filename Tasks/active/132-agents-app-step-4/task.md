---
id: 132
title: AlianHub Agents, step 4 — the live team (weeks 7–8)
status: active
priority: high
depends_on: [131]
created: 2026-12-21
---

# AlianHub Agents, step 4 — the live team

Spec: [docs/agents-app/PRD.md](../../../docs/agents-app/PRD.md) (F7, F8, F14 and the feature plan's "Weeks 7–8"). Screens 04, 05, 05b, 10, 18. Builds on [131](../131-agents-app-step-3/task.md).

Harmit said "just do it" for the overnight run, so this PRD is not waiting for approval.

## Goal

The team screen from the prototype works with real jobs: a lead and its helpers run as one conversation, each with its own pass, and the screen moves only when Claude reports a step.

## Scope

### F7 — teams (server, app)

- New collection `agent_teams` (`SCHEMA_TYPE.AGENT_TEAMS`, all the places step 1 added `AGENT_COMPUTERS`, migration with indexes): `companyId`, `ownerId`, `name`, `leadId`, `helperIds` (1–5, ordered), `folderName`, `visibility` (`owner` in v1), timestamps, `deletedAt`.
- Routes under `/api/v2/agents`: `GET /teams`, `POST /teams`, `PUT /teams/:id`, `DELETE /teams/:id` — owner only; the lead and helpers must be `runsOn: 'computer'` agents the person may use; an agent may be in more than one team (7.1).
- `POST /teams/draft` `{ words }` (7.2) — suggests a lead and helpers from the person's words **without saving anything** and without using a model on the server: a rule-based match against the person's existing computer agents and a small built-in set of roles (researcher, planner, writer, checker) by keywords. New agents are only created when the person saves (`POST /teams` with `newAgents`), at the most careful level (every kind `ask`, autonomy L0/L1) (7.3), and go through the existing "agent needs an owner/admin approval" path, so the team shows "Waiting for an admin" until approved (7.4).
- Runs carry `teamId`; `POST /runs/:id/passes` returns one pass per agent of the team — each with its **own** rights, never the lead's (7.5). A team counts as one in `projectLimits` (the per-project "three at once").
- A job for a team: a task given to the team's lead (or to the team in the app) makes one run for the lead with `teamId`.
- App: the lead with its helpers as one Claude conversation (`--agents` with each helper's own MCP server entry and pass in env, as Test 2 proved); one job per team, at most 3 helpers at once, setting 1–5 (5.7); a second job for the same team waits and says so. Screens 04 (all your teams, with "Waiting for an admin") and 10 (make a team: words → suggestion → remove/rename → save).

### F8 — your team at work (app)

- Screen 05: faces in the palette colours, name, one line from the PRD table "From Claude's steps to the screen"; the lead in the middle, helpers around, dots along the line when work goes out/returns; the step bar along the bottom.
- Moods: ready, reading, searching, writing, checking, talking, asking, asleep, happy (screens README). Driven only by parsed steps, painted within 0.5 s (8.2).
- "Taking longer than usual" and no movement after 3 minutes without a step (8.3).
- Without movement when Windows animations are off (`prefers-reduced-motion` and Electron's system setting) — every state readable in a still picture (8.4).
- The job goes on when the window is closed (8.5) — the main process owns it.
- 50 frames a second with six agents (target): measured in the window with a recorded job played back fast; the number goes in the report.

### F14 — when work has to wait (app, server)

- Screen 18. Tell apart and say in plain words, each with one button: plan used up (with "back at" time, carries on by itself then, `--resume`), no internet, PC was asleep, signed out of AlianHub, AlianHub server down, signed out of Claude (14.1, 14.2). Uses `POST /runs/:id/state` `resting` + reason + `resumeAt`.
- A job that can't go on ends as failed with a plain reason; no raw Claude Code text on screen (14.3) — a test feeds every known error shape.

### Load test (simulation)

`agents-app/spikes/load/run.js`: 500 simulated PCs against one local server (throwaway MongoDB on 27120) — sockets connected, sign of life every 30 s (compressed), a burst of takes — measuring the web app's response time for a normal page call before and during. Clearly a simulation on one PC.

## Out of scope

Talking (F10), questions in the app (F11), the close-up (F9).

## Acceptance

- Tests for teams routes, draft (saves nothing), own-rights passes, project limit counts a team as one, a second job waits.
- A real team job (lead + 2 helpers, haiku) moves the screen from parsed steps only; the screen and the job's recording agree. At most ~40 jobs.
- Root lint 0; `npm test` only base-commit failures; frontend checks green if touched.
- `docs/agents-app/STEP-4-REPORT.md`; progress ticked; small Conventional Commits.

## Needs a person

- The people test (someone who has never seen it does the first start) — week 8.
- 50 fps on a laptop without a graphics card (measured here on this PC only).
