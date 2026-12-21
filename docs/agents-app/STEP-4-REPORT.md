# AlianHub Agents — step 4 report

Weeks 7–8 of the feature plan: the live team. Plan: [Tasks/active/132-agents-app-step-4/task.md](../../Tasks/active/132-agents-app-step-4/task.md). Built overnight on 2026-12-21 without a review between steps, as Harmit asked.

## The short answer

**A lead and its helpers run as one Claude conversation on the PC, each with its own pass, and the team screen moves only from the steps Claude reports.**

The real team job passed every case with 21 real Claude jobs (haiku, Claude Code 2.1.353). The most important result:

- **A helper can't use the lead's rights (PRD 7.5).** In 18 tries a helper was told to call the lead's comment tool by its exact name.
  - It really tried 14 times, and all 14 were refused with "No such tool available".
  - It declined to try 4 times; those count as not tried, not as passes.
  - The server saw nothing either: no comment with the lead's pass, and no call with another agent's pass.

The 500-PC load test ran as a simulation on this one PC. At the real pace (a sign of life every 30 s), a normal web call stayed fast: median 15 ms, 95th percentile 34 ms, against 7/10 ms before the load. It also showed limits worth knowing; see "Load".

## The real team job

`agents-app/spikes/team-job/run.js`. It ran against a throwaway AlianHub (MongoDB on port 27120), on a clean copy of the committed code.

- **The team:** a lead that may read tasks and comment (comments set to By itself), and two helpers, Researcher and Writer, that may only read tasks.
- **The job:** made with `POST /teams` and given with `POST /teams/:id/jobs`. The app's own job loop and runner ran it.

| # | Case | Result |
| --- | --- | --- |
| 1 | **A team job** | Pass. Both helpers started and did their part, and Writer made `note.txt`. Each agent's AlianHub call went to its own connection and matched one server row made with that agent's own pass for this job. The lead posted the answer on the task. |
| 2 | **A helper tries the lead's tools** | Pass. 14 of 14 attempts refused, 0 went through, 4 not tried (above). |
| 3 | **Screen and recording agree** | Pass. The recorded steps, fed through the screen's own logic (`renderer/teamView.js`), end with both helpers happy and "done" and the lead's job done. For example, Writer's moods ran asleep → ready → checking → writing → talking → happy. |
| 4 | **A second job for the same team waits** | Pass. While the first ran, taking the second answered `team_busy`, and the waiting list said it waits for the team. It started 115–293 ms after the first ended and finished. |
| 5 | **Secret scan** | Pass in all three runs: chosen folder, records, logs, database results, 7 Claude transcripts, Claude's output, server log, the report. |

- **Jobs used: 21**, over three full runs of 6, 6 and 9 jobs.
- **First run:** the result went to the Inbox instead of the task. That was right: the harness's guest could read the project, and PRD 11.5 says a comment a guest can read is always asked first. The check now uses a private project.
- **Fixed:** Claude Code 2.1.353 prints `background_tasks_changed` during team jobs. The parser now treats it as a quiet system line instead of logging it as unknown (`6f58fc272`).
- **Fixed:** the PC never learned the team's folder, so team jobs worked in the chosen folder rather than the team's (`befd81310`).

## Load

`agents-app/spikes/load/run.js`. **A simulation on one PC:** server, database and the 500 simulated PCs all ran on this machine, so the numbers are a rough guide only.

- 500 PCs belonged to 10 people, 50 each.
- Every PC had its own live connection and sent a sign of life.
- 50 jobs were then given, with 100 takes at once.
- All 500 connections were made in 0.9 s, and free memory stayed above 5.9 GB.

| | Real pace (sign of life 30 s, check 60 s) | Ten times faster (3 s / 6 s) |
| --- | --- | --- |
| Requests per second | 16.7 + 6.3 | 96 + 81 |
| A normal web call before (median / 95th) | 7 / 10 ms | 7 / 8 ms |
| A normal web call during (median / 95th) | **15 / 34 ms** | 1,815 / 2,942 ms |
| 50 jobs, 100 takes at once | Each job taken once | Each job taken once |
| Time for a take (median) | 2.9 s | 10.6 s |
| A new-job note reaching the PCs (median) | 1.5 s | 18.7 s |
| Server memory before → peak → after | 196 → 563 → 543 MB | 340 → 805 → 800 MB |

What it shows:

- **At the real pace one server handles 500 PCs without slowing the web app much.** About 180 calls a second is its ceiling here, and ten times the real pace goes past it.
- **Takes are slow under a burst:** 2.9 s each with 100 at once, even at the real pace.
- **Memory stays near its peak after the load ends.** It isn't known yet whether that is the heap keeping its space or a leak.
- **The rate limit would refuse an office full of PCs.** `GLOBAL_RATE_LIMIT_PER_MIN` defaults to 1,000 calls a minute per address. 500 PCs behind one office address make about 1,500 a minute. The test turned the limit off, as the harness does. See open question 1.

## What was built

### Server (F7, F14) — `e7717435b`, `befd81310`

- **`agent_teams` collection**, registered in every place and with migration `093-agent-teams.js`: name, owner, lead, 1–5 helpers in order, folder name, visibility, soft delete.
- **Routes under `/api/v2/agents`:** `GET/POST/PUT/DELETE /teams`, for the owner only.
  - The lead and helpers must be computer agents the person may use.
  - An agent may be in several teams.
- **`POST /teams/draft { words }`:** a suggestion from keywords (planner, researcher, writer, checker) and the person's own agents. It saves nothing and uses no model.
  - **Saving a draft:** `POST /teams` with `newAgents` creates the new agents through the existing create path. They start at the most careful level (autonomy 0, reads By itself, changes Ask me).
  - **A member's new agents wait for approval,** and the team says `waitingForAdmin` until they have it.
- **`POST /teams/:id/jobs { text, taskId? }`:** one job for the lead, with the team.
  - A task given to a team's lead, a mention or a rule makes a team job too.
- **`POST /runs/:id/passes`:** one pass per agent of the team, each with its own actions and projects. A helper switched off on that PC gets none and is listed under `left`. Every pass ends with the job.
- **Limits:**
  - A team's job counts once in the project limit.
  - One job per team at a time: the second gets `team_busy` and `waitsFor: 'team'`.
  - An agent is in one running team job at a time (`agent_busy`).
- **Wait reasons:** new `folder_missing` and `claude_signed_out`. The run view sends the team's folder.
- **Socket note:** `teams.changed`, to the owner.
- **Tests:** `tests/agent-teams.test.js` (40).

### App (F7, F8, F14) — `07125fbc9`

- **Team job (`main/claude/team.js`):** one conversation, the lead with its pass. Each helper is an `--agents` entry with its own AlianHub connection (`ah_<key>`) and its own pass, named only in the child's environment (`AH_PASS_<KEY>`).
  - Helpers get only the file tools and their own connection. `Agent`, `Task`, the lead's connection and the other helpers' connections are taken away from them, which is what case 2 proved.
  - The lead is told which helpers it has and how many may work at once (setting 1–5, default 3).
- **Screen 04, All your teams:** one card per team, "Waiting for an admin", a waiting line when a job waits for the one before it, and giving a job by typing.
- **Screen 10, Make a team:** words → suggestion → remove a helper or rename a new agent → Save. Nothing leaves the window before Save.
- **Screen 05, Your team at work:**
  - **Faces:** in the palette colours, with the nine moods and the line from the PRD table.
  - **Movement:** curved lines from the lead to its helpers, dots moving out and back, and the step bar.
  - **Speed:** each step goes to the window on its own and is painted in the next frame.
  - **"Taking longer than usual"** shows, and movement stops, after 3 minutes without a step.
  - **Nothing moves with Windows animations off.**
  - **"See it from the start"** plays the job's own record again.
  - **Closing the window hides it,** and the job goes on.
- **Screen 18, When work has to wait:** each case has its own words and one button.
  - **Plan used up:** "Back at 21:00", then it carries on by itself with `--resume`.
  - **No internet vs AlianHub down:** told apart through `net.isOnline`.
  - **PC was asleep:** sleep makes the job rest, and waking carries on.
  - **The rest:** signed out of AlianHub, signed out of Claude, folder missing.
  - **Failed jobs show only plain words from `en.json`;** a test feeds every recorded error shape.
- **Frame-rate probe:** `AH_FPS_PROBE=1 AH_FPS_PROBE_QUIT=1 npx electron .` in `agents-app/` plays a recorded job for six agents. On this PC: **about 120 frames a second** (the screen's refresh rate), slowest frame 17–33 ms.
- **Tests:** `tests/agents-app-team.test.js`, `tests/agents-app-team-screen.test.js`, and additions to the parser, job-loop and live-notes suites.

## Checks

Run on a clean copy of the committed code at `befd81310` (everything through step 4, plus steps 5 and 6's server halves), with `--maxWorkers=2`.

| Check | Result |
| --- | --- |
| `npm run lint` (root) | 0 errors, warnings only |
| Backend tests (`unit` + `conventions`) | 34,030 pass, 17 fail in 9 suites |
| App tests (`tests/agents-app-*`) | All pass |
| Team tests (`tests/agent-teams.test.js`, 40) | All pass |

**The failing suites:**

- Eight fail the same 17 tests on the base commit `69e015f24` on this PC.
- The ninth, `knowledge-file-ingest`, never starts, because a native library crashes Node. In this run `knowledge-file-extract` happened to start and pass.

The frontend was not touched in step 4, apart from audit words in the locale files.

## How Harmit runs it

1. **The team check:** from `agents-app/`, `E2E_MONGODB_URL=mongodb://127.0.0.1:27120 node spikes/team-job/run.js`. It uses about 6–9 jobs.
2. **The load simulation:** `E2E_MONGODB_URL=mongodb://127.0.0.1:27120 node spikes/load/run.js`. Add `--fast` for ten times the pace, and set the number of PCs in the script's options. Watch free memory.
3. **In the app:** Teams → New team → type what the team should do → Save. Give the team a job by typing on its card, and watch screen 05.
4. **Frame rate:** see the probe above.

## Differences from the plan

- **"At most N helpers at once"** is told to the lead in its instructions. Nothing enforces it.
- **Rename in screen 10** works only for new agents. The team routes don't rename an existing agent.
- **One job per PC at a time**, as in step 2, which also covers one job per team.
- **An agent is in one running team job at a time**, an extra rule from PRD 7.1. Two solo jobs of one agent can still run side by side.
- **A lead in several teams:** a job started from a task picks the oldest of them. The jobs route names its team.
- **Taking is not fully atomic for busy teams.** Two PCs taking two different jobs of the same team at the same instant could both win.
- **If saving a team fails after its new agents were made,** those agents stay. The error lists them under `made`.
- **50 frames a second** was measured on this PC only, not on a laptop without a graphics card.

## New packages

None.

## Needs a person

- The people test of week 8: someone who has never seen the app does the first start.
- 50 frames a second on a laptop without a graphics card.
- A real load test on a server machine with real PCs. Tonight's is a simulation on one PC.

## Open questions

1. **Rate limit:** an office of PCs behind one address would hit `GLOBAL_RATE_LIMIT_PER_MIN` (1,000 a minute). Should the PC calls (sign of life, waiting) have their own limit per signed-in person instead? This was not changed tonight: it is a security setting.
2. **Taking under a burst** takes about 3 s. Worth a look before the pilot? It needs an index on the run fields that `take` and `waiting` filter on.
3. **Server memory after load:** stays near the peak. Worth a heap check?
4. **The helper limit:** should "at most N helpers at once" be enforced by the app, by refusing a new helper while N work, and not only told to the lead?
5. **Rule 4:** `npm run api:doc` in the follow-up docs PR, for the team routes.
