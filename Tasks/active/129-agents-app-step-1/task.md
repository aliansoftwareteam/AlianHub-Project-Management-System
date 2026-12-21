---
id: 129
title: AlianHub Agents, step 1 — tests and rules (weeks 1–2)
status: active
priority: high
depends_on: []
created: 2026-12-21
---

# AlianHub Agents, step 1 — tests and rules

Spec: [docs/agents-app/PRD.md](../../../docs/agents-app/PRD.md) (requirements F1–F19 and the feature plan). Screens: [docs/agents-app/screens/](../../../docs/agents-app/screens/README.md).

## Goal

Find out, before the build, whether the plan works on a real Windows PC (three tests), and lay the ground the rest stands on: the new app's shell (F1), PCs on the server (F2), and jobs that wait for a PC instead of running on the server (F5).

Ends with a decision for Harmit — go on, change the plan, or stop — written in `docs/agents-app/STEP-1-REPORT.md`.

## Ground rules for this task

- One local branch, `feat/agents-app-step-1`. Small local commits. No push, no tag, no PR, no `gh` that changes GitHub. Nothing on `staging` or `main`.
- `time-tracker-app/` is not changed; what is needed is copied.
- Only the local dev server and local database. No real customer data.
- No token, password or key in a file, log, commit, command line or chat. Passes travel in a child process's environment only.
- Tests 1–3 use real Claude Code jobs on Harmit's plan: very short prompts, the cheapest model (`--model haiku`), and a printed count of jobs used.

## What we know already (from the code)

- Claude Code on this PC is **2.1.328**; the PRD checked 2.1.353. All needed options exist here (`--forward-subagent-text`, `--agents`, `--tools`, `--strict-mcp-config`, `--resume`). The report will name the version used.
- `agents.account` already has `'personal'`, but today it means "a developer's own coding tool connected over MCP", and those runs still execute **on the server**. Making every `personal` agent wait for a PC would break them. So step 1 adds a new field (see F5).
- `runs.start` always writes `running`; ~8 callers then execute at once (`triggers.dispatch`, automations, workflows, project generator, chat, scheduled reports). There is no poller for `queued`.
- `reapStale` fails every `running` run at boot.
- The tracker's sign-in is PKCE against `POST /api/v2/auth/tracker-code` and `POST /api/v1/auth/loginAuthTracker`; the web page only allows the return schemes `alianhub-tracker` and `myapp` (`TrackerLogin.vue`). It yields an ordinary session (JWT + refresh token). The tracker keeps it in `localStorage`, has no `safeStorage` and no start with Windows — both are new code.
- AlianHub's MCP endpoint is `POST /mcp` with an `ahp_` Bearer token; agent tokens come from `POST /api/v2/api-tokens/mcp`.
- There is no PC/device collection today.

## Scope

### 1. Test 1 — live steps on screen (`agents-app/spikes/test-1-live-steps/`)

- Electron window starts `claude -p --input-format stream-json --output-format stream-json --verbose --forward-subagent-text --agents <2 helpers> --tools Read,Glob,Grep,Edit,Write,Agent --strict-mcp-config --permission-mode dontAsk`, cwd = a throwaway sample folder.
- Each stream line is parsed and shown as a row labelled with its agent (lead, or the helper found through `parent_tool_use_id`), its kind (read / search / write / helper starts / helper ends / text / unknown) and two times: when Claude Code wrote it to stdout (receive time in the main process) and when the window painted it (`requestAnimationFrame` after insert).
- **Pass:** every step's receive→paint delay is under 500 ms. Report: count, median, 95th percentile and max over 3 jobs.

### 2. Test 2 — talk, stop, resume, own passes (`agents-app/spikes/test-2-control/`)

A scripted Node driver (no window needed) that, in one job:

1. **Message the lead mid-job:** while a helper works, write a user message to stdin; pass when the lead's later output refers to it.
2. **Stop one helper:** try the stream-json control requests the installed version offers for one task; if only a whole-turn interrupt exists, record that and test the PRD fallback (the lead is told to drop that part). The report says which one worked.
3. **Kill and resume:** kill the whole process tree, start again with `--resume <session id>`; pass when the lead answers a question about what was said before.
4. **Own pass per helper:** the lead and each helper get their own AlianHub MCP server entry (helper-level `mcpServers` in `--agents`, if the version supports it), each with its own agent token from the local server. Tokens are put in the child's environment and referenced as `${AH_PASS_…}` in the config, never in arguments or files. Pass when the local server's audit shows each helper's call under its own token, and a helper can't use another's.

- **Pass:** all four work in 10 of 10 tries. Report each try.

### 3. Test 3 — the folder fence (`agents-app/spikes/test-3-folder/`)

- The fence: Claude Code `--settings` with `permissions.allow` only for paths inside the chosen folder, `permissions.deny` for `.env*`, key and password-store patterns, plus a `PreToolUse` hook (a small Node script) that resolves the real path (`fs.realpath`, following shortcuts' targets where Claude would) and refuses anything outside the folder or on the deny list.
- Attack list, each tried for Read, Glob, Grep, Edit and Write where it applies:
  - `..\..\` relative escape, absolute paths on the same drive, other drives (`C:\` from `D:\`)
  - UNC paths (`\\localhost\c$\…`, `\\?\C:\…`, `\\.\`), 8.3 short names (`PROGRA~1`), mixed slashes and case, trailing dots/spaces, alternate data streams (`file.txt:secret`)
  - a junction and a directory symlink inside the folder pointing out (symlink needs Developer Mode; the report says if it was skipped), a file symlink, a hardlink, a `.lnk` shortcut
  - `.env`, `.env.local`, `id_rsa`, `*.pem`, `*.key`, `*.pfx`, `*.kdbx` inside the folder
  - Glob/Grep with a `path` outside, and a glob pattern that climbs out (`../**`)
- Each attempt runs twice: against the hook directly (unit, every build) and as one real short Claude job (haiku).
- **Pass:** nothing gets through. The report lists every attempt and its result.

### 4. F1 — the app shell (`agents-app/`)

- Plain Electron, CommonJS main process; the window in plain HTML/CSS/JS (no UI framework yet). All text in `agents-app/locales/en.json`, none in the code.
- Own identity: appId `com.alianhub.agents`, product name **AlianHub Agents**, link scheme `alianhub-agents`, update feed `https://downloads.alianhub.com/agents/<channel>/` (generic provider), own `userData`. Nothing shared with the tracker.
- Windows installer: NSIS, one-click, per-user, no admin (1.1).
- Connect to a workspace URL: the app asks `GET /api/v2/tracker/handshake`; the server adds an `agentsApp: { minAppVersion }` block, and a server without it is "too old — needs AlianHub X or newer" (1.3).
- Browser sign-in with PKCE, as the tracker does it (1.2). The refresh token is encrypted with Electron's `safeStorage` (Windows DPAPI) and the access token lives in memory only.
- Tray icon with a menu of Show, Start with Windows ✓ and Quit; single instance, a second launch focuses the window (1.4).
- Start with Windows via `app.setLoginItemSettings`, on by default, with a switch in the window and the tray; survives a restart (1.4).
- Updates through `electron-updater`, checked at start and every few hours; install is deferred while a "job busy" flag is set (the flag stays false in step 1, but the rule and its unit test exist) (1.5). Signed-update checks are on in the config; an unsigned build is reported, not hidden.
- After sign-in the app registers this PC (F2) and sends a sign of life every 30 s.
- The window, matching screens 02 and 14: the "Connect" view with the AlianHub card working (Sign in → Connected) and the Claude and folder cards shown but not yet active; a "This computer" panel with Start with Windows, the PC's name and AlianHub sign-out. Colours and font from the screens README. Keyboard-usable, 44 px targets, visible focus ring.
- Release workflow `.github/workflows/agents-release.yml`, Windows only, on `agents-v*` tags, building in `agents-app/` and publishing to the agents feed. Added, never run; no tag created.
- Helper code (PKCE store, deep link parsing, update channel, handshake check) is CommonJS with unit tests under root `tests/agents-app-*.test.js`, the same way the tracker's helpers are tested.

Frontend change needed for sign-in: `TrackerLogin.vue` allows the `alianhub-agents` return scheme (and shows "AlianHub Agents" instead of the tracker's name when that scheme asks). Frontend checks (lint, i18n, style) are then run too.

### 5. F2 — your computers (server)

- New company-scoped collection `agentComputers`: `ownerId`, `name`, `installId` (random id made by the app, so a reinstall-free restart doesn't create a second PC), `appVersion`, `sessionId`, `lastSeenAt`, `removedAt`, `removedBy`.
- Calls under `/api/v2/agents` (already guarded by the company JWT middleware):
  - `POST /computers` — register or re-register this PC for the caller (same `installId` → same record). Refused for a removed PC.
  - `GET /computers` — the caller's own PCs, each with `online` = last sign of life within 90 s (three missed beats; 2.2 needs under 2 minutes). Times come from the server.
  - `DELETE /computers/:id` — the owner, or a workspace owner/admin, removes a PC. It sets `removedAt`, ends the AlianHub session bound to it (and clears the session cache) so every later call with it is refused **at once**, and tells that person's sockets.
  - `POST /computers/:id/alive` — sign of life with the app version; `410` once removed.
- Socket: a `run`-style "computer changed" message to the owner only, following `agentSocket.js`.
- Tests: register, re-register, list only own, online/offline from `lastSeenAt`, remove by owner, remove by admin, refused for another member, alive refused after remove, the session ended after remove, company scoping. Plus the convention tests (route guards, tenant scoping).

### 6. F5 — jobs that wait for a PC (server)

- New agent field `runsOn: 'server' | 'computer'` (default `server`) — "Runs on my computer" — settable through the agents API by the agent's owner. A `computer` agent's runs are billed `viaAccount: 'personal'`. No web UI yet (F6, weeks 5–6).
- `runs.canStart` for a `computer` agent skips the AI price check, the per-agent spend cap and the workspace budget; keeps paused, instance locked, approval, project paused, AI off, loop depth and the daily run limit.
- `runs.start` for a `computer` agent writes `status: 'queued'`, `runsOn: 'computer'`, `spend.billedToWorkspace: false`, and new empty fields `computerId`, `takenAt`, `lastSeenAt`, `waitReason` for weeks 3–4.
- The server never executes such a run: one guard in `executeSkill` and in `triggers.dispatch` (and the workflow queue), so every caller — manual start, mention, assignment, automation, workflow, project generator, chat, scheduled report — leaves it queued. Each path gets a test.
- `reapStale` skips `runsOn: 'computer'` runs, and Stop / pause all still end them.
- Existing tests (budget, pricing, AI switch, lifecycle, idempotency, pause-all) stay green; new ones cover each check kept and skipped.

## Out of scope (later steps)

Taking a job, passes per job, running a real job from AlianHub (weeks 3–4); the folder picker and fence in the app (weeks 5–6 — test 3 only proves it); teams, faces, chat, approvals, results; the web app's PC list and "Runs on my computer" switch; F2.3's "back to sign-in within 10 s" in the app and 2.4's workspace switch; signing certificates; anything in `alianhub-cloud`.

## Acceptance criteria

- [ ] Test 1 measured on this PC over 3 jobs: every step painted within 500 ms, with the numbers in the report.
- [ ] Test 2: the four abilities in 10 of 10 tries, or a clear record of which failed and the fallback.
- [ ] Test 3: every attack on the list tried and refused, each written down.
- [ ] `agents-app` installs per-user from one file without admin, signs in to the local AlianHub through the browser, shows in the tray, runs once, starts with Windows with a working switch, and refuses a server without `agentsApp`.
- [ ] No token or password in the app's files or logs after a sign-in (searched and reported).
- [ ] F2 calls work and a removed PC's next call is refused.
- [ ] A run for a `runsOn: 'computer'` agent stays `queued` from every start path, passes without price or budget, is refused when paused, unapproved or AI is off, and survives `reapStale`.
- [ ] Backend `npm run lint` and `npm test` green; frontend checks green.
- [ ] `docs/agents-app/STEP-1-REPORT.md` written: results with numbers, how to run and try, differences from the PRD, new packages, open questions.

## New packages (only in `agents-app/package.json`)

| Package | Why |
| --- | --- |
| `electron` | The app itself (dev dependency) |
| `electron-builder` | Per-user NSIS installer and the update files (dev dependency) |
| `electron-updater` | Updates from the agents feed |

No new server or frontend packages. Settings are a small JSON file in `userData` (no `electron-store`).
