# AlianHub Agents — proofs

Every proof in the [PRD](PRD.md), what checked it and where to read more.

- **Real jobs:** a check script ran real Claude Code jobs (haiku) against a throwaway AlianHub. The scripts are in `agents-app/spikes/`.
- **Tests:** checked only by `npm test` suites in `tests/`.
- **Needs a person:** cannot be checked by a script on this PC.

Reports: [step 1](STEP-1-REPORT.md), [2](STEP-2-REPORT.md), [3](STEP-3-REPORT.md), [4](STEP-4-REPORT.md), [5](STEP-5-REPORT.md). Step 6's check is `agents-app/spikes/results-teach/run.js`: 7 of 7 cases passed with 4 real jobs.

| Proof | How it was checked | Where |
| --- | --- | --- |
| 1.1 Install for the current user, no admin | The installer was built. Installing on clean Windows 10 and 11 PCs needs a person. | Step 1 |
| 1.2 No AlianHub password in files or logs | Real jobs: the secret scan in every check. Sign-in check inside Electron. | `spikes/sign-in-check/`, every `run.js`; `agents-app-sign-in` |
| 1.3 Refuse an old server | Tests. A hosted server needs a person. | `agents-app-handshake`; step 1 |
| 1.4 Start with Windows, run once | Needs a person (a restart). | — |
| 1.5 Update only between jobs | Tests. | `agents-app-updates`; step 1 |
| 2.1 Register this PC | Real jobs: every check registers a PC. | `agent-computers` |
| 2.2 Off within 2 minutes | Tests. Pulling the cable needs a person. | `agent-computers` |
| 2.3 A removed PC loses access | Sign-in check; a bug was fixed. | `spikes/sign-in-check/`; `7c309fe4e` |
| 2.4 Workspace setting for personal accounts | Tests. Checked on a real server and in the open app too: switched off, a waiting job was not taken and a new one was refused, and the app said who can change it; switched on, the job was taken. Built on 2026-12-31; until then this row named a test that did not check it. | `agent-runs-on-computer`, `agent-computer-runs`, `agents-app-workspace-off` |
| 3.1 Install Claude Code | Needs a person (a PC without it). | Step 2 |
| 3.2 Claude's sign-in never read | Real jobs: secret scans. A network check needs a person. | Every `run.js` |
| 3.3 All sign-in ways, an API key too | Tests. Trying both ways needs a person. | `agents-app-claude-account` |
| 3.4 Name the plans that work | Needs a person (a free account). | Step 2 |
| 3.5 Survive Claude Code updates | Tests with one real and two hand-made shapes. Three real versions need a person. | `agents-app-claude-parser`; `6f58fc272` |
| 4.1 A team folder | Real jobs; a bug was fixed. | `spikes/team-job/`; `befd81310` |
| 4.2 The attack test | Real jobs: 47 of 47. Symlinks need Developer Mode. | `spikes/test-3-folder/`; `agents-app-fence` |
| 4.3 Keys and password files refused | Real jobs: `.env` refused. | `spikes/safe-jobs/` case 4; `657e7f4b6` |
| 4.4 A copy before a change | Real jobs and tests. | `spikes/safe-jobs/` case 4; `agents-app-folder-copies` |
| 5.1 Only switched-on agents, never another person's PC | Tests; real job case 4 of step 2. | `agent-computer-agents`, `agent-computer-runs` |
| 5.2 Start within 10 seconds | Real jobs: 4 cases, all under 0.5 s. 100 jobs were not run. | `spikes/first-job/` |
| 5.3 A pass per agent | Real jobs: 10 of 10, and 14 of 14 helper attempts refused. | `spikes/test-2-control/`, `spikes/team-job/`; `agent-run-pass-mcp` |
| 5.4 Never the same job twice | Real jobs: app killed, one result. | `spikes/first-job/` case 2 |
| 5.5 Survive a server restart | Real jobs. | `spikes/first-job/` case 3 |
| 5.6 Cost is the person's own plan | Tests. A workspace with no AI key and its budget used up refuses a server agent, yet a PC takes and finishes the job: the run is `viaAccount: personal`, `billedToWorkspace: false`, no AI usage row, the budget is never asked. The app adds no AI key to a job; a key the person set themselves passes through untouched (3.3). | `agent-computer-own-plan`, `agents-app-own-plan` |
| 5.7 A second job waits | Real jobs. | `spikes/team-job/` case 4 |
| 6.1–6.4 Agents on this PC | Tests. | `agent-computer-agents` |
| 7.1 One agent in two teams | Tests. | `agent-teams` |
| 7.2 Nothing saved before yes | Tests. The real window scripts run with a fake app: a suggestion, then leaving screen 10 or closing the window, calls only the draft; only Save sends the team. The draft route saves no agent or team. | `agents-app-new-team-unsaved`, `agent-teams` |
| 7.3 New agents ask first | Tests. An agent on a PC with no choices yet, new or moved there, reads by itself and its first change waits for a yes. An agent on AlianHub's server keeps its autonomy level. | `agent-action-choices-mcp`, `agent-runs-on-computer-paths`, `agent-teams` |
| 7.4 Waiting for an admin | Tests. | `agent-teams` |
| 7.5 A helper has only its own rights | Real jobs: 14 of 14 refused. | `spikes/team-job/` case 2 |
| 8.1 A tester names each agent's work | Needs a person. | — |
| 8.2 Move only on a reported step | Real jobs: median 2.4 ms. A recording replayed gives the same screen. | `spikes/test-1-live-steps/`, `spikes/team-job/` case 3, `spikes/results-teach/` case 3 |
| 8.3 Taking longer than usual | Tests with a fake clock on the real window scripts: quiet at 2 min 59 s, the text and a still stage after 3 min, cleared by the next step of the same job. | `agents-app-long-wait` |
| 8.4 No animation | Tests. | `agents-app-polish` |
| 8.5 Window closed, result still arrives | Real job in the real app (Electron, throwaway data folder): the window closed 1.3 s into the job, which went on; the result arrived 2.0 s later as a comment. In that run the window had not been shown yet. A run with no job shows the window, closes it: hidden, not destroyed, the app alive, Quit ends it. | `spikes/window-closed/` |
| 9.1–9.2 One agent up close | Tests. | `agents-app-talk-questions` |
| 10.1, 10.3 A message mid-job | Real jobs. | `spikes/talk-approve/` case 1 |
| 10.2 A free helper as itself | Real jobs. | `spikes/talk-approve/` case 6 |
| 10.4 "What's everyone doing?" and Pause without the plan | Real jobs: no Claude job started. | `spikes/talk-approve/` case 2 |
| 10.5 The talk for this person only | Real jobs: admin gets 404. | `spikes/talk-approve/` case 7 |
| 11.1, 11.3 Full question; app and Inbox the same | Real jobs; a bug was fixed. | `spikes/talk-approve/` case 3; `d14816df8` |
| 11.2 Change it | Real jobs: old version 409. | `spikes/talk-approve/` case 4 |
| 11.4 Open after a week | Tests (a simulated week). | `agent-computer-talk-questions` |
| 11.5 Always ask when a guest can read | Real jobs. | `spikes/talk-approve/` case 5 |
| 11.6 Can it be undone | Real jobs and tests. | `spikes/talk-approve/` case 3 |
| 12.1 Each choice followed | Real jobs: Never and Ask me. | `spikes/safe-jobs/` cases 1–2 |
| 12.2–12.5 Always off, server decides, next action, all Ask me | Tests. | `agent-action-choices-mcp` |
| 13.1 Pause within 2 seconds | Real jobs: 252 ms. | `spikes/safe-jobs/` case 3 |
| 13.2 Carry on in the same conversation | Real jobs. | `spikes/safe-jobs/` case 3 |
| 13.3 Files kept after a stop | Real jobs. | `spikes/safe-jobs/` case 3 |
| 13.4 An admin's pause stops the PC | Tests. | `agent-computer-agents` |
| 13.5 Nothing left running | Real jobs and tests, by process id. | `spikes/safe-jobs/` case 3; `agents-app-pause-stop` |
| 14.1–14.3 Waiting and failing | Tests. A used-up plan was never hit. | `agents-app-job-loop`, `agents-app-team-screen` |
| 15.1 What was made, where, who did what | Real jobs: the file, the task and the agent; a file outside the folder is refused. | `spikes/results-teach/` case 2; `agents-app-results` |
| 15.2 The result as a comment, no upload | Real jobs. | `spikes/results-teach/` case 2 |
| 15.3 Play again without the internet | Real jobs: server stopped, same 4 steps, no connection. | `spikes/results-teach/` case 3 |
| 15.4 A lesson is followed, then not | Real jobs: answered in French, then not. | `spikes/results-teach/` case 4; `agent-lessons-days` |
| 15.5 Bars match the list of jobs | Real jobs: 1 and 2 jobs match the list. | `spikes/results-teach/` case 5; `agent-lessons-days` |
| 16.1–16.3 Small windows, shortcut, message | Tests. The main window opened in Electron; the tray window needs a person. | `agents-app-small-windows` |
| 16.4 Quiet hours, lock screen | Tests and the step 6 check. Locking a real PC needs a person. | `spikes/results-teach/` case 6 |
| 17.1 First start remembers the step | Tests. | `agents-app-small-windows` |
| 17.2 Try-out touches nothing real | Real job with no server: only `reply.txt` in its own folder, no AlianHub tools. | `spikes/results-teach/` case 1 |
| 17.3 Settings survive a restart | Tests and the step 6 check. | `spikes/results-teach/` case 6 |
| 17.4 What leaves this PC | Needs a person (a network check). | — |
| 17.5 Later wake-ups can't be switched on | Tests. | `agents-app-small-windows` |
| 18.1–18.2 Apps per agent | Tests. | `agents-app-talk-questions`, `agent-connector-ticks-api` |
| 18.3 No Google or Slack sign-in on the PC | Real job and tests. An agent with Google and Slack ticked, in a workspace holding both apps and connections made of canary values: Claude Code saw one MCP server, AlianHub; no canary, token shape or sign-in address in the app's data, job folder, recordings, transcript, arguments or environment. | `spikes/no-app-signins/`; `agents-app-no-app-signins` |
| 19.1 Each action recorded with the PC | Real jobs and tests. | `spikes/safe-jobs/` |
| 19.2 Support file without client text | Tests. | `agents-app-records-support` |
| 19.3 Local records deleted after 30 days | Tests. | `agents-app-records-support`, `agents-app-results` |
