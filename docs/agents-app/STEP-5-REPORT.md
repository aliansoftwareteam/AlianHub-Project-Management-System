# AlianHub Agents — step 5 report

Weeks 9–10 of the feature plan: talk and approve. Plan: [Tasks/active/133-agents-app-step-5/task.md](../../Tasks/active/133-agents-app-step-5/task.md). Built overnight on 2026-12-21 without a review between steps, as Harmit asked.

## The short answer

**The person can now run a whole job from the app:**

- talk to the lead, a busy helper and a free helper;
- answer questions with Yes, Change it or No, kept in step with AlianHub's Inbox;
- watch one agent up close;
- choose the apps each agent may use.

The real-job check passed all eight cases with 14 real Claude jobs (haiku, Claude Code 2.1.353). It found one real bug: a question from a PC job could never be approved once the job had ended. That is now fixed in `d14816df8`.

## The real-job check

`agents-app/spikes/talk-approve/run.js`. It drives the app's own modules (`createTalk`, `createQuestions`, `createFreeTalk`, `createJobLoop`) from Node against a throwaway AlianHub (MongoDB on port 27120), on a clean copy of the committed code.

| # | Case | Result |
| --- | --- | --- |
| 1 | **A message mid-job** (10.1, 10.3) | Pass. Words to the lead went in at once (`sent`). Words for a busy helper got `passOn` and the "The lead will pass it on" line at once. The result used both. All of it was one Claude process, with no restart. |
| 2 | **"What's everyone doing?" and "Pause"** (10.4) | Pass. No Claude process was started for either. The first listed each agent's line; Pause paused the team and said so. |
| 3 | **Yes in the app leaves the Inbox** (11.2, 11.3) | Pass, after the fix below. Both questions had the full text, who asks, where it goes and "can be undone". Yes in the app approved and posted the comment, and the question left the Inbox and a second app view. A question approved in the Inbox left the app's list from the note alone. |
| 4 | **Change it** (11.2) | Pass. The words reached the running job, the old question became superseded (approving it: 409), and the agent's new version arrived as a new question. After a job has ended, the app says the words can't reach the agent. |
| 5 | **A comment a guest can read** (11.5) | Pass. With comments By itself on a project a guest can open, both the agent's comment and the result became questions, with the guest reason. No comment was posted. |
| 6 | **A free helper talks as itself** (10.2) | Pass. The answer came as that helper. The talk was its own short job, used only that helper's own pass, posted no comment and ended done. A follow-up continued the same conversation. |
| 7 | **The conversation is private** (10.5) | Pass. The owner sees the turns; another member and an admin get 404. |
| 8 | **Secret scan** | Pass. 9 Claude transcripts plus the job folders, records, logs and results. |

- **Jobs used: 14.** There were four runs: case 1 alone, cases 3–6, a re-run of cases 3 and 4 after the fix, and a final full run of 6 jobs.
- **Bug found and fixed (`d14816df8`):** approving a question that a PC job had filed was refused once the job ended ("the token that filed this proposal has been revoked"). A job's pass ends with the job, so most questions could never be approved. The pass that filed a question now still counts while it hasn't expired and its agent exists. The person, their rights and the write scope are still checked.
- **Seen, not fixed:**
  - **Questions expire with their pass.** A pass lasts 7 days, so a job's question can't be approved after a week, though it rightly stays open.
  - **Haiku once used the wrong comment tool.** It called `comment_create` instead of `task_comment` and was refused, as that agent wasn't allowed it. Naming the tool fixed it; the job's instructions could name it too.

## What was built

### Server (F10, F11, F18) — `50330852d`, `2e219b59e`

- **Talk (10.5):**
  - `POST /api/v2/agents/runs/:id/talk { from, agentId?, text }` stores a turn on the job. Turns are up to 4,000 characters, and the job keeps the last 200.
  - `GET /runs/:id/talk` gives them to the job's owner only. Another member, or a workspace owner or admin, gets 404.
  - A socket note, `run.talk`, goes to the owner.
- **A free helper's own conversation (10.2):** `POST /api/v2/agents/:agentId/talks { computerId, text }` makes a short job of that agent, already taken by the PC (`trigger: 'talk'`).
  - The PC gets that agent's own pass through `/runs/:id/passes`, and ends the talk with `/runs/:id/state`.
  - A talk never posts a comment.
  - Refusals: an agent switched off on that PC (403), busy in a running job (409 `agent_busy`), another person's agent (404), a removed PC (410).
  - Audit key `agent.talk_started`.
- **Questions (F11):** `GET /api/v2/agents/questions?computerId=` lists open questions of the person's PC jobs, oldest first. Each has the full text, who asks, where it goes and `undoable`.
  - **Change it (11.2):** `POST /proposals/:id/change { words }` closes the old question as `superseded`, after which approve, decline and change answer 409. It sends `proposal.change` with the words to the PC.
  - **Inbox and app the same (11.3):** `proposal.changed { proposalId, status, runId }` goes to the owner's sockets on every create or status change, whether from the Inbox, the app, chat or a standing approval.
  - **Silence is never a yes (11.4):** no sweep approves anything. A test keeps a question open through a simulated week.
  - **Guests (11.5):** `policy.decide` asks first for any comment on a task a guest can read, even when comments are By itself. It holds an agent on a PC, and an agent on the server once its owner has made choices for it; other agents on the server comment as before. A job's result and a pass's comment calls follow the same rule. If the guest check fails, it asks.
  - **Undo (11.6):** each new question stores `undoable`. It is false for anything sent to a connected app or rated as not reversible.
  - **Questions from a job's pass:** they now carry the job and the PC, and a plain title ("Writer wants to comment on a task: …"). The step 3 check found both missing.
- **Apps (F18):** `GET /api/v2/agents/apps` lists the apps connected in AlianHub and which agents may use each.
  - `PUT /api/v2/agents/:agentId/apps/:appKey { on }` changes the agent's app permission through the existing connectors-for-agents logic.
  - A job's pass is refused any app tool the agent doesn't have ticked, from the next call.
  - The web browser comes back marked `later: true` and can't be switched on.
- **Tests:** `tests/agent-computer-talk-questions.test.js` (21) and `tests/agent-computer-free-talk.test.js`.

### App (F9, F10, F11, F18) — `65f921da3`, `2e219b59e`

- **Talk panel, screen 05 (F10):** To [Lead, or each helper], "What's everyone doing?", "Make it shorter", and a text box.
  - **To the lead mid-job:** the words go into the open conversation.
  - **To a busy helper:** the words go through the lead, and the panel says at once that the lead will pass them on.
  - **To a free helper:** a short Claude session of its own as that helper, with only its own pass (`main/jobs/freeTalk.js`). A follow-up within 5 minutes continues it.
  - **"What's everyone doing?" and "Pause"** are answered by the app from the job's own record, without Claude.
  - **Turns** are posted to the job's conversation in AlianHub.
- **Needs you, screens 07 / 07b (F11):** one question at a time in full, who asks, where it goes, and whether it can be undone, shown before the yes. Then Yes / Change it / No, with a count on the left rail.
  - A question that is answered or closed elsewhere disappears.
  - Change words are sent only once.
  - No timer anywhere.
- **Screen 05b:** the asking agent shows its question on the team screen.
- **Close-up, screen 06 (F9):** the agent's full text as written, what it opened, and its steps so far.
  - "Tell X something".
  - "Stop X" asks first, stops only that helper (`stop_task`), and tells the lead to decide how to go on.
- **Apps, screen 12 (F18):** the connected apps plus the AlianHub and folder tiles, a switch per agent, and "Web browser — Later". A line says every app is reached through AlianHub.
- **Main-process modules for the step 6 small windows:** `main/jobs/talk.js` (`createTalk`), `questions.js` (`createQuestions`), `closeUp.js` (`createCloseUp`) and `freeTalk.js` (`createFreeTalk`).
- **Tests:** `tests/agents-app-talk-questions.test.js` (21) and `tests/agents-app-free-talk.test.js`.

## Checks

Run on a clean copy of the committed code at `9b53e4fb3` (all of step 5), with `--maxWorkers=2`.

| Check | Result |
| --- | --- |
| `npm run lint` (root) | 0 errors, warnings only |
| Backend tests (`unit` + `conventions`) | 34,130 pass, 17 fail in 8 suites |
| App tests (`tests/agents-app-*`) | All pass |
| Step 5 tests: talk, questions, free talk, approval after a job ends | All pass |
| `npm run i18n:check` | Complete; the one new audit word is backfilled in every locale |

- **The 8 failing suites** fail the same 17 tests on the base commit `69e015f24` on this PC: `api-doc`, `build-info`, `demo-team-seed`, `knowledge-storage-read`, `process-guards`, `role-prompts`, `upload-routes-order`, `visual-core`.
- **`api-doc`** is also stale for the new routes. Rule 4 leaves `npm run api:doc` to the docs PR into `staging`.
- **The frontend** was not touched, apart from that one audit word.

## How Harmit runs it

1. **The talk-and-approve check:** from `agents-app/`, `E2E_MONGODB_URL=mongodb://127.0.0.1:27120 node spikes/talk-approve/run.js`.
2. **In the app:**
   - **Talking:** during a job, use the panel on the right of Teams.
   - **Questions:** Needs you on the left rail.
   - **Close-up:** click an agent's name on the team screen.
   - **Apps:** Apps on the left rail.

## Differences from the plan

- **The job's conversation in AlianHub's own agent chat (10.5, Should) is not shown there.** A person's comment in that chat makes a server agent answer, so it needs a new kind of comment. The conversation is stored on the job, for its owner only, and the web can read it with `GET /runs/:id/talk`.
- **The Yes button says "Yes, do it".** The question data has no wording for each kind of action, so "Save as draft" from the picture is not possible yet.
- **Change words after a job has ended** can't reach the agent. The app says so, and the server keeps the words with the old question.
- **Nothing links a superseded question to its new version.**
- **The guest check doesn't cover** batch task changes or publicly shared tasks.
- **Questions filed before this step** have no PC, so they don't show in the app's list. They are still in the Inbox.
- **Removing an app** from an agent now applies at once, for members too. Adding one as a member still waits for an owner or admin.
- **A job's pass now needs the app ticked** to read a connected app, too. Before step 5 it could read without the tick.
- **A free helper's instructions** are its description; agents have no instructions field.
- **Each message to a free helper is its own short job** on the server. The conversation carries on through Claude's session.
- **A solo job of the agent a person is talking to** could start during the talk; the busy rule only waits on team jobs.

## New packages

None.

## Needs a person

- Whether the talk panel's words read naturally to a non-technical person (week 12).

## Open questions

1. **AlianHub's agent chat (10.5):** should the job's conversation show in the agent's chat, with a new comment kind that agents don't answer, or is a link to the job enough?
2. **Yes button wording:** should each kind of action carry its own yes words ("Save as draft", "Post the comment")?
3. **Reading apps:** passes can no longer read an app that isn't ticked for the agent. Is that the intended rule? It is the safer one.
4. **Rule 4:** `npm run api:doc` in the follow-up docs PR, for the new routes.
