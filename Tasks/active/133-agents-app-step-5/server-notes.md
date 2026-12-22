# Step 5 server — notes for the app

Every answer is `{ status, statusText, data }`. Errors are `{ status: false, statusText, message, code? }`. Every route below is for a signed-in person only: a token of any kind gets 403. Tests: `tests/agent-computer-talk-questions.test.js`.

## F10.5 — talk kept on the run

- `POST /api/v2/agents/runs/:id/talk` with body `{ from: 'person' | 'agent', agentId?, text, computerId? }` answers `{ turn }`.
  - `turn = { from, agentId | null, agentName, text, at }`.
  - Only the run's owner may call it (in practice, their PC). Anyone else gets **404**, and that includes a workspace owner or admin.
  - `text` is 1–4000 characters after trimming. Otherwise 400 `code: 'text'`.
  - A bad `from` gives 400 `code: 'from'`.
  - `from: 'agent'` needs an `agentId`. The `agentId` must be the lead or a helper of this job. Either problem gives 400 `code: 'agent'`. A person's turn may also name the agent it is for.
  - If `computerId` names a PC other than the one that took the run, the answer is 409.
  - The server keeps the last 200 turns.
- `GET /api/v2/agents/runs/:id/talk` answers `{ runId, turns: [turn…] }`, oldest first. Only the run's owner may call it. Anyone else gets 404.
- Socket note `{ kind: 'run.talk', companyId, runId, agentId }` goes to the owner's sockets after each turn.
- **Not done:** AlianHub's agent chat (`chatAgents`) does not show these turns yet. Its threads are comment tasks, and a person's comment there makes a server agent answer. Showing the turns would mean a new kind of comment that is read but not answered, which is a larger change. The web can use `GET /runs/:id/talk`.

## F10.2 — a free helper's own talk

Tests: `tests/agent-computer-free-talk.test.js`.

- `POST /api/v2/agents/:agentId/talks` with body `{ computerId, text }` answers `{ run, agent }`.
  - `run` has the shape of a job from `GET /runs/waiting`, with `trigger: 'talk'`, `status: 'running'`, `computerId` = this PC, no task, no team and no helpers. It is already taken by this PC.
  - `agent = { _id, name, description, model }`. The app uses `description` as the helper's own instructions.
  - Then the PC calls `POST /runs/:id/passes` as for any job. It gets one pass (`role: 'lead'`): this agent's own, with its own actions and projects.
  - The turns go to `POST /runs/:id/talk` as for a job.
  - The PC ends the talk with `POST /runs/:id/state`: `done` with `result`, or `failed` with `reason`. Its pass ends with it. A `done` talk posts nothing on any task: the answer is `comment: { posted: false }`, and the result stays on the run.
  - `text` is 1–4000 characters. Otherwise 400 `code: 'text'`. It is kept on the run as the talk's first words.
  - Errors:
    - The agent is not the caller's own, not a computer agent, or deleted: 404.
    - The PC is someone else's: 404. A removed PC: 410. No `computerId`: 400.
    - The agent is switched off on this PC: 403 `code: 'agent_off'`.
    - The agent is in any running computer run, as lead or helper, or already in a talk: 409 `code: 'agent_busy'`.
    - Anything `runs.canStart` refuses (the agent is paused or not approved, AI is off, the daily limit is reached…): 409, with its `code` if it has one.
    - A token of any kind: 403 (`agent.computer.run`, like the other PC routes).
- A running talk counts in the busy rule. A team job with the talking agent in it waits (409 `agent_busy` on take) until the talk ends.
- A talk is never offered in `GET /runs/waiting`, so the job loop does not pick it up.
- Audited as `agent.talk_started`, with the agent and the PC.

## F11 — questions

### `GET /api/v2/agents/questions?computerId=<this PC>`

The answer is `{ questions: [q…] }`: the pending proposals filed by jobs this PC took, oldest first, at most 100.

```
q = { proposalId, runId, agentId, agentName,
      text,            // the title, then every comment/message body in full, joined by blank lines; nothing cut off
      title, why,
      where: { kind: 'task', name, taskId, key } | { kind: 'project', name, projectId } | { kind: 'app', name, appKey } | { kind: null, name: '' },
      undoable,        // true: AlianHub's own reversible change; false: anything sent to a connected app (or rated not reversible)
      createdAt }
```

- With no `computerId` the answer is 400. Someone else's PC gives 404. A removed PC gives 410.
- Proposals now store `computerId` and `undoable`. The server sets both on a job's MCP proposals and on the held result. Proposals filed before this change have no `computerId`, so they are not listed.

### Answering

- Yes: `POST /api/v2/agents/proposals/:id/approve`. No: `POST /api/v2/agents/proposals/:id/decline`. These are the same routes the Inbox uses, with the same rules.
- "Change it": `POST /api/v2/agents/proposals/:id/change` with body `{ words }` answers `{ proposalId, status: 'superseded', runId, agentId }`.
  - The old proposal becomes `status: 'superseded'`, keeps `changeWords`, and is audited.
  - After that, approving or declining it gives **409**, and so does sending "Change it" again.
  - Then the PC gets the socket note `{ kind: 'proposal.change', companyId, proposalId, runId, agentId, words }`. The app should send the words to that agent (the lead's stdin, or the helper through the lead). The agent's new version arrives as a **new** proposal. Nothing links it to the old one.
  - `words` is 1–2000 characters. Otherwise 400 `code: 'words'`.
  - A proposal from someone else's job gives 404, and that includes a workspace admin.
  - A proposal that did not come from a PC job gives 400 `code: 'not_computer_run'`.

### Keeping the app and the Inbox the same

- Socket note `{ kind: 'proposal.changed', companyId, proposalId, status, runId }` goes to the run owner's sockets.
- It is sent whenever a proposal that has a `computerId` is created (`pending`) or changes status (`applying`, `approved`, `edited`, `declined`, `superseded`, `failed`, `undone`), whether the change came from the Inbox, the app, the chat or a standing approval.
- Any status other than `pending` means the question is closed in the app.

### Silence is never a yes

There are two sweeps. `proposals.reapStuck` only turns `applying` into `failed`. `computerRuns.markSilent` only marks runs as offline. Neither approves anything, so no exemption was needed. A test runs both a week later and checks that the question is still `pending` and still listed.

### Always ask where a guest can read

- `policy.decide({ …, guestReadable })` turns any comment it would have done by itself into `propose`, with the reason `a guest can read this task, so a comment on it always waits for the person's yes`. The server agents' graph and agent chat work out `guestReadable` (from `Modules/Agents/guestReach.js`) for comment changes only.
- A job's result from `POST /runs/:id/state` with `state: 'done'` is filed as a proposal when a guest can read the task, even if comments are set to "By itself". The answer is `comment: { posted: false, proposed: true, proposalId, reason }`.
- When a job's pass makes an MCP comment call on a guest-readable task, the call is filed as a proposal (`{ ok: false, pending: true, proposalId }`). This covers single calls only: a `tasks.batch` call is not checked yet.
- "A guest can read" means an active guest seat can open the task's project. If that check fails with an error, the server treats the task as guest-readable and asks.

### Job proposals over MCP

These are filed from a run pass. They now carry `runId` and `computerId`. The title is a plain sentence: `<Agent> wants to <action label, lower case>[: <task name>]`, for example `Writer wants to comment on a task: Write the intro`. The agent name has no " (MCP)" after it. Personal tokens and OAuth clients keep the old title.

## F18 — apps

- `GET /api/v2/agents/apps` answers:

```
{ agents: [{ agentId, name }],                      // the person's own runsOn: 'computer' agents, oldest first
  apps: [{ key, name, status, later: false, agents: [{ agentId, name, on, partly }] }…,
         { key: 'web_browser', name: 'Web browser', status: 'later', later: true, agents: [… on: false] }] }
```

  - `apps` lists what `GET /api/v2/agents/connectors` offers to this person. `status` is the connector's own status (`ok`, not connected, and so on).
  - `on` means the agent has at least one tool of the app ticked.
  - `partly` means some, but not all, of the app's tools are ticked.

- `PUT /api/v2/agents/:agentId/apps/:appKey` with body `{ on: true | false }` answers `{ app: { key, agentId, name, on, partly }, waiting, pendingRevision }`.
  - The change is saved through `PUT /api/v2/agents/:id`, so every rule of an agent edit holds.
  - `on: true` ticks every tool the app offers.
  - Switching **off** takes effect at once for anyone. Taking apps away only narrows the agent, so it now passes like a narrowed audience.
  - When a member switches an app **on** for an approved agent, the change waits for an Owner or Admin: the answer is `waiting: true` with `pendingRevision`, and `on` stays false until it is approved. For an Owner or Admin it takes effect at once.
  - Errors:
    - `on` is not a boolean: 400 `code: 'on'`.
    - `web_browser` with `on: true`: 400 `code: 'later'`. Switching it off answers 200 and changes nothing.
    - The agent is not found, not a computer agent, or deleted: 404.
    - The caller is not the agent's owner (a workspace admin included): 403.
    - The app is not offered: 404 `code: 'app'`.
    - The app has no tools to tick: 409 `code: 'no_tools'`.
- The next action follows the switch. On every MCP call, a job's pass now checks the agent's connector ticks for connector tools, both reads and writes. A tool that is not ticked is refused and audited, with the message `This agent is not allowed to use <App>. Tick it in the agent's settings.` Before this change, passes could read connected apps without ticks.
- The `agentsChanged` note `{ kind: 'agents.changed', agentId }` is sent after a live save, as for any agent edit.

## Socket notes added (event `agentsChanged`, owner's sockets only)

| kind | fields |
|---|---|
| `run.talk` | `runId, agentId` |
| `proposal.changed` | `proposalId, status, runId` |
| `proposal.change` | `proposalId, runId, agentId, words` |

## yesKind — which "Yes, …" the button says

Every question in `GET /api/v2/agents/questions` and every proposal in the Inbox's `GET /api/v2/agents/proposals` now has a field **`yesKind`**, a string, always one of:

`comment` | `status` | `assign` | `task_create` | `task_update` | `draft` | `send` | `delete` | `files` | `other`

- It comes from the proposal's change actions (`Modules/Agents/yesKind.js`): `task.status.*` → `status`; `task.assign`, `task.assignees.set` → `assign`; `task.create`, `task.add`, `subtask.*` → `task_create`; other `task.*` changes → `task_update`; comments (task, doc, chat) → `comment`; drafts and doc writes → `draft`; a connected app's write → `send` (or `draft` when the tool is a draft); anything deleting → `delete`; `pdf.*` → `files`.
- A proposal whose changes are of different kinds, or that has no changes, or an action not known → `other`.
- A job's held result (the comment it would post) is `comment`.
- Words (web Inbox, `en.js` `AgentInbox.yes_<kind>`): comment "Yes, post the comment", status "Yes, change the status", assign "Yes, assign it", task_create "Yes, create the task", task_update "Yes, update the task", draft "Yes, save the draft", send "Yes, send it", delete "Yes, delete it", files "Yes, change the files", other "Yes, do it". An unknown value must fall back to "Yes, do it".
