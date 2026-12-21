---
id: 134
title: AlianHub Agents, step 6 — results and polish (weeks 11–12)
status: active
priority: high
depends_on: [133]
created: 2026-12-21
---

# AlianHub Agents, step 6 — results and polish

Spec: [docs/agents-app/PRD.md](../../../docs/agents-app/PRD.md) (F15, F16, F17 and the feature plan's "Weeks 11–12"). Screens 01, 01b, 02, 08, 09, 13, 14, 15, 16, 17. Builds on [133](../133-agents-app-step-5/task.md).

Harmit said "just do it" for the overnight run, so this PRD is not waiting for approval.

## Goal

The app is complete for the pilot: results, today, teaching, the small windows, first start and settings — and every Must proof in the PRD is checked or marked "needs a person".

## Scope

### F15 — results, today and teaching (app, server)

- Screen 08 "The finished job": what was made, where it is, which agent did what; every file and task opens (15.1). The result is a comment on the task; files stay on the PC unless the person shares them (15.2).
- Play a finished job again from the local recording, without the plan or the internet (15.3).
- Lessons (15.4): "Tell them what to do better" saves a rule for that project on the server (`POST /api/v2/agents/lessons`, list, delete; owner of the project rule or the person who made it), included in the lead's next job's instructions; after deleting, it isn't.
- Screen 09 "What everyone did today": the last 7 days per agent, from the server's list of runs (15.5).

### F16 — small windows (app)

- Screen 15: tray window next to the clock — who is working, open questions, Pause everyone (16.1).
- Screen 16: the ask window, opened with a shortcut the person can change; if another program has the shortcut, the app says so (16.2).
- Screen 17: a Windows message when the team needs a yes, with Yes / Change it / No; answering there closes it everywhere (16.3).
- Quiet hours: no sound or pop-up; on the lock screen no client text (16.4).

### F17 — first start and settings (app)

- Screens 01/01b: the team asleep, "Wake up your team".
- Screen 02: three connections (AlianHub, Claude, folder), remembering how far the person got (17.1).
- A try-out job with sample text, touching no real task or client (17.2) — runs in a sample folder with no AlianHub pass.
- Screen 14 settings: AI plan, start with Windows, sleep, tray, sounds, folder; each survives a restart (17.3).
- "What leaves this PC" in plain words (17.4), matching what the app sends.
- Screen 13 wake-ups: task given, @mention, message in the app on; email, set time, meeting marked "Later" and can't be switched on (17.5).

### Polish

- Keyboard: every control reachable and usable; visible focus ring; 44 px targets. Contrast at least 4.5:1 (checked by script on the palette).
- No technical words on any screen: a test scans `agents-app/locales/en.json` for "token", "CLI", "MCP", "run", "API", "JSON".
- A help page in `docs-site` for the app.
- PRD proof list: `docs/agents-app/PROOFS.md` — every Must proof with its status: passed (how), simulated, or needs a person.

## Out of scope

The pilot itself, signing certificate, Anthropic's answer.

## Acceptance

- Tests for lessons (saved, used next job, deleted), 7-day counts match the server's list, try-out touches nothing real, locale word scan, settings survive restart.
- A real job (haiku) finishes and plays back offline; a lesson is followed. At most ~40 jobs.
- Root lint 0; `npm test` only base-commit failures; frontend checks green if touched.
- `docs/agents-app/STEP-6-REPORT.md`, `PROOFS.md`; progress ticked; small Conventional Commits.

## Needs a person

- All texts read by the non-technical tester.
- Keyboard, contrast and screen-reader check of all 18 screens by a person (the script checks only what it can).
- The people test (week 12) and the pilot.
- Anthropic's written answer.
