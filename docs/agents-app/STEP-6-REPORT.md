# AlianHub Agents — step 6 report

Weeks 11–12 of the feature plan: results and polish. Plan: [Tasks/active/134-agents-app-step-6/task.md](../../Tasks/active/134-agents-app-step-6/task.md). Built overnight on 2026-12-21 without a review between steps, as Harmit asked.

## The short answer

**The person can now:**

- see a finished job and open what it made;
- play it again without the internet;
- teach the agents something they then follow;
- see the last seven days;
- run the app from next to the clock and from a shortcut;
- start from a sleeping team with a try-out job that touches nothing real.

The real-job check passed all seven cases with 8 real Claude jobs, and 3 more closed the last five open proofs (haiku, Claude Code 2.1.353). No bug was found. A lesson ("Always answer in French") was followed by the next job and gone from the one after its delete.

`docs/agents-app/PROOFS.md` now lists every proof in the PRD and how each was checked. All of them are checked by a real job, a test or a simulation, apart from those that need a person.

## The real-job check

`agents-app/spikes/results-teach/run.js`. It ran against a throwaway AlianHub (MongoDB on port 27120), on a clean copy of the committed code (`6fd22df50`).

| # | Case | Result |
| --- | --- | --- |
| 1 | **Try-out** (17.2) | Pass. It ran before any server existed and finished. The folder held only the sample note and `reply.txt`; the folder above it was untouched. There was no AlianHub connection and no pass, the program opened 0 network connections, and Claude used only Read and Write. |
| 2 | **The finished job** (15.1, 15.2) | Pass. The job's details give the task, the PC, which agent did what and how long it took. The app's record lists the file it made, and screen 08 shows it with the task link. The app opens the made file and its folder, and refuses a file outside the folder or one the job never named. |
| 3 | **Played again offline** (15.3) | Pass. With the server and database stopped, the job's own record gave the same 4 steps and the same team screen, with 0 network connections. |
| 4 | **Teaching** (15.4) | Pass. After "Always answer in French." the next job's instructions held the lesson, and its answer was in French. After deleting it, the next job's instructions didn't have it, and the answer was in English. |
| 5 | **The last seven days** (15.5) | Pass. The server's count per agent matches the database, the jobs list, screen 09 and the app's own records. |
| 6 | **Settings and quiet hours** (16.4, 17.3) | Pass. Settings read back the same after the modules were loaded fresh; a bad key and a bad shortcut were dropped. In quiet hours there was no message and no pop-up. On a locked screen, no client text, title or agent name was shown. |
| 7 | **Secret scan** | Pass. Covered the folders, records, settings, logs, job store, 5 Claude transcripts, the server log and the results. |

- **Jobs used: 8**, over two full runs. The first run failed case 1 only because the check's own search also matched the fence's rule for `.alianhub` folders. The check was tightened; the app was fine.
- **Electron:** a short start with a throwaway data folder opened the main window at 120 frames a second and quit cleanly. The tray window opens only from a real tray click, so it wasn't confirmed.
- **Change:** the job file checks moved unchanged from `background.js` to `main/helpers/recordings.js`, so the check could reach them (`394365226`).

## What was built

### Server (F15) — `4daa19b96`

- **Lessons (15.4):** `GET/POST/DELETE /api/v2/agents/lessons`. A lesson is kept in the project's agent memory with the origin `lesson`, optionally for one team, and comes with the run view to the PC. The web's memory card shows it as "lesson".
- **The finished job (15.1, 15.2):** `GET /runs/:id` now carries `job`: what was made, where, and which agent did what.
- **The last seven days (15.5):** `GET /api/v2/agents/days`, counts per agent per day.
- **Tests:** `tests/agent-lessons.test.js` and `tests/agent-computer-results.test.js`.

### App (F15, F16, F17, polish) — `8dc20c88a`

- **Screen 08, the finished job:** what was made, where and by whom.
  - **Files open** only if the job's record names them and they are inside the folder; program files are shown in their folder instead.
  - **"See it again"** plays from the PC's own record (`main/helpers/recordings.js`).
  - **"Teach them"** adds a lesson, for the project or this team only, and lists the project's lessons with Forget.
  - **Lessons go into the lead's instructions** for every job.
- **Screen 09:** seven days per agent. Clicking a day lists that day's finished jobs on this PC.
- **Screen 15, next to the clock:** who is working, "N things need you", ask, Pause / Carry on, Open. One click on the tray icon opens it.
- **Screen 16, ask from anywhere:** a global shortcut the person can change. If another program holds the keys, the app says so and keeps the old ones.
- **Screen 17, Windows messages:**
  - **A question** comes with Yes / Change it / No where Windows allows. Otherwise the small window opens with them.
  - **Answering anywhere** closes the question everywhere.
  - **Quiet hours** mean no sound and no pop-up.
  - **On a locked screen** the message shows no client text.
- **Screens 01, 01b and 02, first start:** the sleeping team, "Wake up your team", then the three connections. How far the person got is remembered across restarts.
- **Try-out job:** sample text in a sample folder, with no AlianHub connection and no task. From Node: `node agents-app/scripts/try-out.js --model haiku --dir <empty folder>`.
- **Screen 14, settings:** each setting survives a restart.
  - **The settings:** AI plan, start with Windows, sleep, tray, sounds, folder, quiet hours, shortcut, helpers at once.
  - **What leaves this PC:** in seven plain items, matching the PRD's security rules.
- **Screen 13, wake-ups:** a task given, a mention and a message in the app are on. Email, a set time and a meeting show "Later" and can't be switched on.
- **Polish tests (`tests/agents-app-polish.test.js`):**
  - **Words:** no screen text uses token, CLI, MCP, run, API or JSON.
  - **Contrast:** every text and background pair in the styles reaches 4.5:1 (59 pairs), and the focus ring reaches 3:1.
  - **Colours:** no colour outside the palette.
  - **Keyboard:** every button has a type, every field has a name, there is no positive tab order, pressable things are at least 44 px, and reduced motion is respected.
- **Other tests:** `tests/agents-app-results.test.js` and `tests/agents-app-small-windows.test.js`.

### Help page — `6fd22df50`

`docs-site/ai/alianhub-agents.md`, in the sidebar and on the AI page. It covers, for a person who isn't technical:

- installing, the three connections and the try-out;
- teams, wake-ups, saying yes and results;
- pausing and stopping, what leaves the PC, and removing a PC.

### Proofs — `501403154`

`docs/agents-app/PROOFS.md`: every proof in the PRD, from steps 1 to 6, with how it was checked (a real job, a test or a simulation) and where.

**The five proofs that were still open are now checked** (`3acd72829` to `e2544565e`). They used 3 more real haiku jobs and found no bug:

| Proof | How it was checked | Result |
| --- | --- | --- |
| 5.6 The cost is the person's own plan | Server test: a workspace with no AI key and its budget used up still runs a PC job to done. App test on the job's environment. | Pass. The job records `viaAccount: 'personal'` and `billedToWorkspace: false`. No AI usage is written, and the budget is never checked. The app adds no AI key. |
| 7.2 Nothing is saved before the yes | App test that runs the real screen 10 with a fake connection and leaves or closes it before Save. | Pass. Only the draft call is made, and Save alone saves the team. The server test already showed the draft saves nothing. |
| 8.3 Taking longer than usual | App test with a fake clock. | Pass. Quiet at 2:59; at 3:01 the line shows and movement stops. A step from the same job clears it. |
| 8.5 A closed window still gets its result | The real app in Electron with a throwaway data folder and one real job; the window was closed 1.3 s in. | Pass. The window hid, the job went on, and the result arrived as a comment 2 s later. A second run, without a job, confirmed a visible window hides on close and the app stays alive. |
| 18.3 No Google or Slack sign-in on the PC | A real job for an agent with Google and Slack ticked in the workspace, which were set up with marker values. The app's data, the job folder, records, transcript, Claude's arguments and environment were then searched. App test on the generated connection settings. | Pass. Claude saw only the AlianHub connection, and no marker, token shape or sign-in address was found. |

**Seen, left as is:**

- A person's own `ANTHROPIC_API_KEY`, if set in their environment, still reaches Claude. PRD 3.3 keeps that sign-in available.
- In the 8.5 run with a real job, the window had not become visible before it was closed. The run without a job checked the visible case.

## Checks

Run on a clean copy of the committed code at `6fd22df50` (all of step 6 before the check), with `--maxWorkers=2`.

| Check | Result |
| --- | --- |
| `npm run lint` (root) | 0 errors, warnings only |
| `npm run i18n:check` | Complete in every locale; no hard-coded template text |
| Backend tests (`unit` + `conventions`) | 34,066 pass, 17 fail in 10 suites |
| App tests (`tests/agents-app-*`, 21 suites) | All pass, including the contrast, keyboard and plain-words tests |
| `tests/agents-app-results.test.js` after the move in `394365226` | 16 of 16 pass |

**The failing suites:**

- Eight fail the same 17 tests on the base commit `69e015f24` on this PC: `api-doc`, `build-info`, `demo-team-seed`, `knowledge-storage-read`, `process-guards`, `role-prompts`, `upload-routes-order`, `visual-core`.
- The other two, `knowledge-file-extract` and `knowledge-file-ingest`, never start, because a native library crashes Node.

The frontend was not touched in step 6.

## How Harmit runs it

1. **The results-and-teaching check:** from `agents-app/`, `E2E_MONGODB_URL=mongodb://127.0.0.1:27120 node spikes/results-teach/run.js`. It uses about 4 jobs.
2. **The try-out alone:** `node scripts/try-out.js --model haiku`.
3. **In the app:**
   - **First start:** start with a fresh data folder to see the sleeping team.
   - **A finished job:** Results.
   - **The last seven days:** Today.
   - **Next to the clock:** click the tray icon.
   - **Ask from anywhere:** the shortcut set in Settings.

## Differences from the plan

- **No "sign out of Claude" button.** Signing out of Claude is left to Claude's own program.
- **The pop-up offers Later and Look first** instead of the picture's "Save as draft"; questions don't carry per-action yes words yet (step 5).
- **Screen 09 shows seven-day bars per agent**, not the hour-by-hour line in the picture.
- **Program files** such as `.exe` are shown in their folder, not opened.
- **Removing a PC:** the help page says to uninstall the app through Windows Settings, because the web app has no screen yet for removing a computer.
- **The help page's docs build** wasn't run (`docs-site` has no packages installed here). Its links were checked by hand.

## New packages

None.

## Needs a person

- Every text read by the non-technical tester.
- A person's check of keyboard use, contrast and a screen reader on all 18 screens. The tests check only what a script can.
- The real Windows behaviour of the notification buttons, the global shortcut, the lock screen, and where the tray window sits by the clock.
- The people test of week 12, and the pilot.
- Anthropic's written answer.

## Open questions

1. **Removing a computer from the web app:** should there be a screen for it before the pilot?
2. **Yes button wording:** this is shared with step 5's question 2.
3. **A person's own Anthropic API key** passes through to Claude when it is set in their environment (PRD 3.3 keeps that sign-in). Is that the intended rule?
