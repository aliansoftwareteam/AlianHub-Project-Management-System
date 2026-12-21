# Progress: AlianHub Agents, step 4 — the live team

## Checklist

- [x] task.md written (Harmit: "just do it" for the overnight run, no OK needed between steps)
- [x] Server: teams, draft, new agents through approval, a pass per agent with its own rights, a team counts once, one job per team, wait reasons
- [x] App: team job as one conversation, screens 04, 05, 10, 18, frame-rate probe
- [x] Real team job: 5 of 5 cases; a helper tried the lead's tools 14 times, all refused; 21 jobs
- [x] Load simulation (500 simulated PCs on this one PC)
- [x] Lint and tests (only base-commit and native-crash failures)
- [x] STEP-4-REPORT.md

## Log

- 2026-12-21: task.md written from the PRD's weeks 7–8.
- 2026-12-21: Server half built and committed (`e7717435b`).
- 2026-12-21: App half built and committed (`07125fbc9`). Frame-rate probe: about 120 frames a second with six agents on this PC.
- 2026-12-21: Real team job passed with 21 haiku jobs; PRD 7.5 proven (14 of 14 attempts on the lead's tools refused). Parser now quiet on `background_tasks_changed`. The team's folder now reaches the PC (`befd81310`).
- 2026-12-21: Load simulation with 500 PCs: real pace 15/34 ms median/p95 for a web call; rate limit per address noted as an open question.
- 2026-12-21: Full suite on `befd81310`: only base-commit failures and one native crash.

Last step: report written and committed.
