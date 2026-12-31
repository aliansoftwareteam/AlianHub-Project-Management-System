# Progress: AlianHub Agents, step 2 — first working job

## Checklist

- [x] task.md written (Harmit: "just do it" for the overnight run, no OK needed between steps)
- [x] Server: take, waiting, passes, state, sign of life on runs, 24 h sweep, socket notes, rename, MCP call records
- [x] App: find/install/sign-in/plan check, runner, stream parser, job loop, resume after restart, rename, removed → sign-out
- [x] Real-job check: 4 of 4 cases, 17 jobs
- [x] Lint and tests (only base-commit and native-crash failures)
- [x] STEP-2-REPORT.md

## Log

- 2026-12-21: task.md written from the PRD's weeks 3–4. Throwaway MongoDB on port 27120.
- 2026-12-21: Server half (take, waiting, passes, state, sweep, socket notes, rename, MCP call rows) and app half (Claude find/sign-in/plan, runner, parser, job loop, resume) built by two helper agents and committed.
- 2026-12-21: Real-job check passed 4 of 4 with 17 haiku jobs. A dropped job notice during a check was fixed. Full suite on `df05b1708` with 2 workers: only the base commit's failures and two native crashes.
- 2026-12-31: PRD 2.4 was missing: an admin's switch for personal accounts was never read, so jobs still started on people's computers. Now one rule (`workspaceHold` in `Modules/Agents/runs.js`) holds a start, a take and a pass while personal accounts or AI are off, and the app says who can change it.

Last step: report written and committed.
