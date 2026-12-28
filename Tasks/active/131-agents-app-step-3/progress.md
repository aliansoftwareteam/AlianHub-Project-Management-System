# Progress: AlianHub Agents, step 3 — safe jobs

## Checklist

- [x] task.md written (Harmit: "just do it" for the overnight run, no OK needed between steps)
- [x] Server: agents on this PC, choices per kind of action, pause from AlianHub, records with the PC
- [x] Web app: Runs on my computer switch
- [x] App: folder, copies, Meet your agents, What an agent may do, pause / carry on / stop, records, support file, navigation
- [x] Real-job check: 5 of 5 cases, 23 jobs
- [x] Lint and tests (only base-commit and native-crash failures)
- [x] STEP-3-REPORT.md

## Log

- 2026-12-21: task.md written from the PRD's weeks 5–6.
- 2026-12-21: Server half built and committed (`df05b1708`). "Ask me about everything" changed to leave reads alone.
- 2026-12-21: App half built and committed (`56f1ea5e1`).
- 2026-12-21: Real-job check passed 5 of 5 with 23 haiku jobs. A refused write listed as made was fixed (`657e7f4b6`). Two server issues (proposals without their run, technical Inbox titles) handed to step 5 and fixed there.
- 2026-12-21: Full suite on `50330852d` with 2 workers: only the base commit's failures and two native crashes.
- 2026-12-28: The starting choices were stored on every new agent, so an agent made in the web app for AlianHub's server asked before every change whatever its autonomy level, with no screen there to change it. Now nothing is stored when an agent is made: until its owner chooses, an agent on a PC (new, or moved there) has the starting choices, and an agent on the server keeps its autonomy level.

Last step: report written and committed.
