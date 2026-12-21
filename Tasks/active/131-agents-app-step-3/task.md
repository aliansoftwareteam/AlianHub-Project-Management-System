---
id: 131
title: AlianHub Agents, step 3 — safe jobs (weeks 5–6)
status: active
priority: high
depends_on: [130]
created: 2026-12-21
---

# AlianHub Agents, step 3 — safe jobs

Spec: [docs/agents-app/PRD.md](../../../docs/agents-app/PRD.md) (F4, F6, F12, F13, F19 and the feature plan's "Weeks 5–6"). Screens 03, 11, 14 (and 02's folder card). Builds on [130](../130-agents-app-step-2/task.md).

Harmit said "just do it" for the overnight run, so this PRD is not waiting for approval. Questions are still answered in AlianHub's Inbox in this step.

## Goal

Jobs on the PC are safe: they only touch the chosen folder, only agents the person switched on here run, each kind of action follows the person's choice (checked on the server), the person can pause, carry on and stop, and every action is recorded with the PC.

## Scope

### F4 — the folder (app)

- Folder picker on the Connect view's folder card and in Settings (screens 02, 14). Default stays `Documents\AlianHub Agents`. A folder in OneDrive or Google Drive is allowed with a warning (PRD edge case). The folder must exist and be writable; a missing or moved folder makes jobs rest with "the folder is missing" and a button to choose it again.
- Team folders: a job may be limited to a folder inside the chosen one (`teamFolder`, used from step 4); the fence takes the narrower one.
- Refused files (4.3): `.env*`, key files (`*.pem`, `*.key`, `*.pfx`, `*.p12`, `id_rsa*`, `id_ed25519*`), password stores (`*.kdbx`, `*.1pif`, `*.agilekeychain`), shortcuts out (`.lnk`, `.url`), and the copies folder.
- Copies before a change (4.4, Should): the fence's hook copies a file into `<folder>\.alianhub\copies\<date>\…` before an Edit or Write replaces it; the app lists copies (Settings → "Earlier versions") and puts one back with one button; copies older than 30 days are deleted at start and daily.
- The attack test runs with every build: step 1's `tests/agents-app-fence.test.js` runs against the app's fence (not the spike's), plus team-folder and copies cases.

### F6 — your agents appear (server, app, web)

- Server: `GET /api/v2/agents/on-computer?computerId=` — every agent set to `runsOn: 'computer'` the person may use (own, or shared with them), each with `mine`, `on` (for this PC), and `heldBack` reason: `paused` | `deleted` | `not_approved` | null.
- Per-PC switch: `PUT /api/v2/agents/computers/:id/agents/:agentId` `{ on }` stored on the computer record. Own agents start on, shared ones off until the person says yes (6.2). Kept per PC (6.4).
- `take` (step 2) refuses a run whose agent is not on for that PC (5.1).
- Socket note `agents.changed` to the owner's sockets when an agent they may use changes (created, runsOn changed, paused, deleted, shared) so the list updates within 10 s (6.1).
- Web app: "Runs on my computer" switch on the agent's settings page (`frontend/src/views/Ai/AgentSettings.vue` or its tab), owner only, using `runsOn`. Rule 3 (i18n + backfill) and Rule 5 (tokens).
- App: "Meet your agents" screen (03): faces in the palette colours, name, one line, On/Off switch, held-back reason in plain words, "Shared with you, so it's off until you say yes".

### F12 — what an agent may do (server, app)

- Action kinds, mapped from the action registry: `read` (tasks and comments), `files` (the folder — enforced on the PC), `read_apps` (connected apps, e.g. email), `comment`, `draft` (email drafts etc.), `tasks` (make or change tasks), `send` (always off), `delete` (always off).
- `agents.actionChoices: { [kind]: 'self' | 'ask' | 'never' }`. Server-enforced in `policy.decide`: `never` → refuse, `ask` → propose (goes to the Inbox), `self` → today's rules (so never wider than the agent's level, the never-list or `allowedActions`) (12.3).
- "Always off" (12.2): a kind the person can't do themselves in AlianHub, or that the never-list forbids, is returned as `locked` with the reason, and can't be set.
- New agents start with every changeable kind at `ask` (7.3 prep). A new choice applies from the next action (12.4) — policy reads the agent fresh.
- Routes: `GET /api/v2/agents/:id/choices`, `PUT /api/v2/agents/:id/choices` (owner only; a locked kind is refused), and "Ask me about everything" (12.5) as `PUT` with all changeable kinds at `ask`.
- App: screen 11 "What <agent> may do", with Save and "Ask me about everything". Plain words.
- Tests: each choice followed; forbidden actions sent straight to the server all refused.

### F13 — stop, pause and carry on (app, server)

- Pause (13.1): stops every Claude process of every job within 2 s (kill tree), keeps the conversation id; the runs rest with `waitReason: 'paused'`. From the window and the tray.
- Carry on (13.2): `--resume` the same conversation.
- Stop (13.3): ends the job as `stopped`, files stay; the app says which files were made or changed and which steps did not happen.
- Follow AlianHub (13.4): `run.stop` from the server (a person stopped it, or pause-all / project pause in AlianHub) stops the job on the PC.
- No program left (13.5): after stop, pause or exit no `claude.exe` started by the app is running (checked in a test by process id).

### F19 — records and support (server, app)

- Server: each run action and each MCP call record carries the PC (`computerId`, and the PC's name in the audit words) so an admin finds one action (19.1).
- App: support file (19.2) — a text file with the app log, versions, settings (no folder contents, no client text, no passes, no task text), shown to the person in the window before it is saved where they choose. A test searches it for sample client words and pass shapes.
- Local records (19.3): app logs and job records older than 30 days are deleted at start and daily; at sign-out the person may tick "Delete this PC's records" and the folder of records is emptied.

### App shell

The left navigation from the screens (Teams, Needs you, Today, Wake-ups, Apps, Settings) with only the parts built so far active; the rest show as coming. Night background on the agents side, light where you talk (screens README).

## Out of scope

Teams (F7), the live team screen (F8), questions in the app (F11), talking (F10).

## Acceptance

- The fence test (old + new cases) passes in `npm test`.
- Tests for every new route and rule; a real job (haiku) with a `never` choice and an `ask` choice is followed, and a pause/carry on/stop job leaves no `claude.exe` behind. At most ~40 jobs.
- Root lint 0 errors; `npm test` failures only where base `69e015f24` fails the same way; frontend lint, `i18n:check`, `style:check` green.
- `docs/agents-app/STEP-3-REPORT.md`; progress ticked; small Conventional Commits.

## Needs a person

- A OneDrive / Google Drive folder check on a PC with those installed.
- Screen-reader check of screens 03, 11, 14 (week 12).
