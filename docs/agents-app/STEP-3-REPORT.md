# AlianHub Agents — step 3 report

Weeks 5–6 of the feature plan: safe jobs. Plan: [Tasks/active/131-agents-app-step-3/task.md](../../Tasks/active/131-agents-app-step-3/task.md). Built overnight on 2026-12-21 without a review between steps, as Harmit asked. Questions are still answered in AlianHub's Inbox in this step.

## The short answer

Jobs on the PC are safe:

- They touch only the chosen folder.
- Only agents switched on for this PC run.
- Each kind of action follows the person's choice, and the server checks it on every call.
- The person can pause, carry on and stop, and nothing is left running.
- Every action is recorded with the PC.

The real-job check passed all five cases with 23 real Claude jobs (haiku, Claude Code 2.1.353). It found one bug, fixed in `657e7f4b6`.

## The real-job check

`agents-app/spikes/safe-jobs/run.js`. It ran against a throwaway AlianHub (MongoDB on port 27120), on a clean copy of the committed code.

| # | Case | Result | Numbers |
| --- | --- | --- | --- |
| 1 | Comments set to **Never** | Pass | The agent's own comment call and a direct call with the job's pass were both refused ("may never comment: the person chose Never"). The result stayed on the run; 0 comments, 0 proposals. Both calls are recorded with the PC. |
| 2 | Comments set to **Ask me** | Pass | The result became one Inbox proposal, linked to the run; 0 comments. A direct comment call came back as pending. |
| 3 | **Pause**, **carry on**, **stop** | Pass | Pause took 252 ms. All 6 job processes were gone within 2 s, with no new `claude.exe`. The job rested as `paused`, and carry on resumed the same conversation, which wrote a.txt, b.txt and c.txt. A second job stopped in 165 ms and ended `stopped`. a.txt stayed and was listed as made; the missing answer was listed as not done. No processes were left. |
| 4 | **Folder fence** with the chosen folder | Pass | Reading a file outside was refused and its words did not leak. Writing `.env` inside was refused, and the file does not exist. Editing notes.txt left the old version in `.alianhub\copies\<date>\<job>\notes.txt`. |
| 5 | **Secret scan** | Pass | Nothing JWT-shaped, no pass, token or password in the job folders, copies, records, app log, job records, database results, Claude transcripts, Claude output, server log or the check's own output. |

- **Jobs used: 23.** Six were in the final full run; 17 went on fixing the check script itself. The plan limit was never hit.
- **Bug found and fixed:** a write the fence refused (`.env`) was still listed as a file the job made. Made and changed lists now hold only files that are on disk (`657e7f4b6`, with a test).

## What was built

### Server (F6, F12, F13, F19) — `df05b1708`

- **F6, agents on this PC:**
  - `GET /api/v2/agents/on-computer?computerId=` lists every computer agent the person may use. Each has `mine`, `on` and `heldBack` (`paused`, `deleted` or `not_approved`).
  - `PUT /computers/:id/agents/:agentId { on }` switches one on or off for one PC. Shared agents start off.
  - `take` refuses a switched-off agent's job (403), and `waiting` leaves those jobs out.
  - A socket note, `agents.changed`, goes to everyone who may use the agent.
  - The web app has a **Runs on my computer** switch on the agent's Limits tab, for the owner only (i18n, tokens, spec).
- **F12, what an agent may do:** eight kinds of action — read, files, read_apps, comment, draft, tasks, send and delete. Each kind is By itself, Ask me or Never (`agents.actionChoices`).
  - `policy.decide` follows them, and a job's pass re-reads them on every call (`Modules/Mcp/choiceGate.js`), so a change applies from the next action.
  - Send and delete are always off, as is anything the person can't do themselves. These come back as locked rows with a reason.
  - `GET/PUT /api/v2/agents/:id/choices`, with `askAll`.
  - New agents start with reads By itself and changes Ask me.
  - A job's result follows the comment choice: Ask me files it as an Inbox proposal, Never keeps it on the run.
- **F13:** pause-all and project pause send `run.stop` to the PC, and `paused` is a wait reason.
- **F19:** passes store the PC. Audit rows name the PC ("… on Harmit's laptop"), and MCP call rows carry `computerId`.
- **Tests:** `agent-computer-agents`, `agent-action-choices-mcp`, plus additions to the step 2 suites.

### App (F4, F6, F12, F13, F19) — `56f1ea5e1`

- **The shell:** the left navigation from the screens. Teams and Settings work; Needs you, Today, Wake-ups, Apps and New team say "coming later".
- **F4, the folder:**
  - Choose it on the Connect view or in Settings, with a warning for OneDrive or Google Drive folders.
  - A missing or unwritable folder makes jobs rest with "Choose it again".
  - Team folders stay inside the chosen folder.
  - Refused files: `.env*`, keys, password stores, shortcuts and the `.alianhub` folder.
  - **Earlier versions:** the fence hook copies a file before an Edit or Write, and Settings → Earlier versions puts one back (keeping the current one first). Copies older than 30 days are deleted.
- **F6:** screen 03, Meet your agents. Faces by role, an On/Off switch per PC, the held-back reason, and "Shared with you, so it's off until you say yes".
- **F12:** screen 11, What an agent may do. Three choices per row, locked rows show "Always off" with the reason, plus Save and "Ask me about everything".
- **F13:**
  - **Pause:** stops every Claude process of the job and keeps the conversation. It works from the window and the tray, and is remembered over a restart.
  - **Carry on:** resumes the same conversation.
  - **Stop:** asks first, ends the job as stopped and lists what was made and changed and what didn't happen.
  - `run.stop` from AlianHub is followed. On quit, the app waits for the job to stop.
- **F19:**
  - **Local records:** one small record per job, with no task text. Records and logs older than 30 days are deleted.
  - **Sign-out** offers "Delete this PC's records".
  - **Support file:** plain text with redacted log lines and job counts only. It is shown first, then saved where the person chooses.
- **Attack test with every build:** `tests/agents-app-fence.test.js` runs against the app's own fence, plus the new team-folder, `.alianhub` and copy cases.
- **Tests:** `tests/agents-app-{folder-copies,records-support,pause-stop}.test.js`, plus additions to the fence, api and job-loop suites. A pause/stop test checks by process id that Claude and its children are gone within 2 s.

## Checks

Run on a clean copy of the committed code at `50330852d`, which includes steps 3–5's server halves, with `--maxWorkers=2`.

| Check | Result |
| --- | --- |
| `npm run lint` (root) | 0 errors, warnings only |
| Backend tests (`unit` + `conventions`) | 33,941 pass, 17 fail in 10 suites |
| App tests (`tests/agents-app-*`, including the fence attack test) | All pass |
| Frontend lint (changed files) | No errors |
| `npm run i18n:check` | Every locale complete, 0 hard-coded template text |
| `npm run style:check` | Pass |
| Web switch spec (`agentRunsOnSwitch.spec.js`) and the settings specs | Pass |

**The 10 failing suites are the same as in step 2:**

- Eight fail the same way on the base commit `69e015f24` on this PC: `api-doc`, `build-info`, `demo-team-seed`, `knowledge-storage-read`, `process-guards`, `role-prompts`, `upload-routes-order` and `visual-core`.
- Two never start, because a native library crashes Node first: `knowledge-file-extract` and `knowledge-file-ingest`.

## How Harmit runs it

1. **The safe-jobs check:** from `agents-app/`, `E2E_MONGODB_URL=mongodb://127.0.0.1:27120 node spikes/safe-jobs/run.js`. It needs a throwaway MongoDB on that port and Claude Code signed in, and uses about 6 jobs.
2. **In the app:** after sign-in, choose the folder on the Connect view. Then:
   - **Meet your agents:** switch agents on or off.
   - **Teams:** the job, with Pause everyone, Carry on and Stop.
   - **Settings:** Earlier versions, the support file and sign-out.
3. **In the web app:** an agent's page → Limits → **Runs on my computer**.

## Differences from the plan

- **Reads start By itself, and "Ask me about everything" leaves reads alone.** A read can't wait for a yes, so an agent set to Ask me for reads couldn't even open its own task. Only comment, draft and tasks move to Ask me. (Decided tonight; easy to change.)
- **A job's result follows the comment choice.** A new agent's result now goes to the Inbox for a yes, instead of being posted.
- **Agents made before step 3** have no stored choices and keep today's rules.
- **Server-run agents** read their choices once per run. Only PC jobs re-read them on every call.
- **Choices are saved directly**, without revisions, approval or an audit row, because they can only narrow what an agent does.
- **Shared agents:** switching one on is stored, but its jobs still belong to its owner's PC (step 2's rule). No shared job reaches another person's PC yet.
- **Only the web app's own create** gets the starting choices. Agents made by team packs, the Workspace Guide or the builder have none.
- **Folder missing:** in step 3 the app rested on its own without telling the server. Step 4 adds the `folder_missing` reason.
- **Job folders:** each job works in `<folder>\<job id>`, so job folders show up in the person's folder.
- **Stop** goes through the existing stop route, so the job ends `stopped`. Only when AlianHub can't be reached does the PC later report "Stopped by you." as failed.
- **One server commit for four features:** F6, F12, F13 and F19 share the same files. The app half is also one commit.

## New packages

None.

## Needs a person

- A OneDrive or Google Drive folder, on a PC with those installed.
- A screen-reader check of screens 03, 11 and 14.
- Running Test 3 on a PC with Developer Mode, for symlinks (step 1's open question 5; left untested by default).

## Open questions

1. **Reads and Ask me:** is "reads stay By itself" right, or should Ask me for reads mean something else, such as asking once per job?
2. **Results and Ask me:** should a job's result always be posted, whatever the comment choice? Tonight it follows the choice.
3. **Shared agents on a member's PC:** should a shared agent's job be able to run on the PC of the person who switched it on, and on whose plan?
4. **Two server issues** were found by the check and fixed in step 5. Proposals filed from a job's calls had no run, and their Inbox title was the tool's technical description.
5. **Rule 4:** `npm run api:doc` in the follow-up docs PR, for the new routes.
