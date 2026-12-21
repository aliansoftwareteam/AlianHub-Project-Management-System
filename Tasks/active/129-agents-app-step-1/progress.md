# Progress: AlianHub Agents, step 1 — tests and rules

## Checklist

- [x] task.md agreed (Harmit: "start building it")
- [x] Test 1 — live steps on screen: 119 of 119 steps painted, max 17.0 ms over 3 jobs
- [x] Test 2 — talk, stop (`stop_task`), resume 10 of 10; every call under its own pass 10 of 10; a refused cross-pass attempt seen in 7 of 10 (the helper skipped it in 3)
- [x] Test 3 — the folder fence: 47 of 47 attempts refused or harmless, as hook-only and as real jobs
- [x] F1 — app shell, installer, sign-in, tray, start with Windows, updates, release workflow
- [x] F2 — computers on the server
- [x] F5 — queued runs for computer agents
- [x] Lint and tests green (backend and frontend), apart from suites that fail the same way on the base commit on Windows
- [x] STEP-1-REPORT.md

## Log

- 2026-12-21: Branch `feat/agents-app-step-1` made from `origin/staging` (91b30f430; there is no local `staging`). PRD and screens added under `docs/agents-app/`. task.md written, waiting for Harmit's OK.
- 2026-12-21: Approved. F2 built: `agent_computers` collection (five places), migration 092, `/api/v2/agents/computers` routes (person only, tokens refused), socket relay to the owner, audit words for `agent.computer.manage`.
- 2026-12-21: F5 built: `agents.runsOn` (`server` | `computer`); runs of computer agents start `queued`, skip price and budget, keep every other check, and are left alone by every executor and by `reapStale`.
- 2026-12-21: F1 built in `agents-app/` (Electron 45, NSIS per-user, generic update feed, PKCE sign-in, safeStorage, tray, start with Windows), the handshake's `agentsApp` block, and the `alianhub-agents` return scheme in TrackerLogin.vue.
- 2026-12-21: Test 3 hook-only and real runs: 47 attempts, 0 failed. Test 1: pass. Test 2 needed three 10-try runs: the first checked own passes too loosely, the second shared the PC with the full test suite and lost its MCP connections. Claude Code login on this PC had expired at first; jobs only started once it was renewed.
- 2026-12-21: Sign-in check with the app's own helpers against a throwaway local server: 13 of 13, no token or password in the app's files. It found that a removed PC needed a third sign-in; fixed. Report written. Claude jobs used: 119, all haiku, on Claude Code 2.1.353.

Last step: report written; local commits made.
