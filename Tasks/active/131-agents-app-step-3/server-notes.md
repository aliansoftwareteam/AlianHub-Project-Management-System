# Step 3 server — notes for the app

All answers are `{ status, statusText, data }`; errors `{ status: false, statusText, message }`. Every route below is for a signed-in person only (a token of any kind gets 403).

## F6 — your agents

`GET /api/v2/agents/on-computer?computerId=<this PC>` → `{ agents: [agent…] }`

```
agent = { _id, name, description, role, ownerId, mine, on, heldBack }
heldBack = 'paused' | 'deleted' | 'not_approved' | null
```

- Lists every agent with `runsOn: 'computer'` the person may use (own, shared with them or their team, or `visibility: 'everyone'`), oldest first.
- `on` is this PC's own switch. Unset: own agents on, shared ones off.
- A deleted agent stays listed (with `heldBack: 'deleted'`) only if it is the person's own, or this PC had switched it on.
- No `computerId` → 400. Not the person's PC → 404. PC removed → 410.

`PUT /api/v2/agents/computers/:id/agents/:agentId` body `{ on: true | false }` → `{ agent }` (same shape).

- `on` not a boolean → 400. An agent the person may not use, or not set to run on a computer → 404. Not the person's PC → 404; removed → 410.

`POST /runs/:id/take` now answers **403** `This agent is switched off on this computer.` when the run's agent is off for that PC. `GET /runs/waiting` leaves out queued runs of agents that are off for that PC (its own `running` runs stay).

Shared agents: a run is still the agent owner's (step 2's rule). The switch on a shared agent is stored and listed, but no run of someone else's agent reaches this PC yet.

## F12 — what an agent may do

Kinds: `read`, `files`, `read_apps`, `comment`, `draft`, `tasks`, `send`, `delete`. Choices: `self` | `ask` | `never`.

`GET /api/v2/agents/:id/choices` (the agent's owner, or a workspace owner/admin) → 

```
{ agentId, agentName, isDefault, kinds: [{ kind, choice, locked, lockedReason, lockedWords }] }
lockedReason = 'only_you_send' | 'never_delete' | 'no_right' | 'not_given' | 'not_offered' | null
```

- Always 8 rows in the order above. A locked row shows `choice: 'never'`; `lockedWords` is plain English for the screen (the app should use its own translated words keyed by `lockedReason`).
- `send` and `delete` are always locked. `no_right`: the owner holds none of the kind's actions in AlianHub. `not_given`: the agent's `allowedActions` names none of them. `not_offered`: nothing of the kind is on in the workspace (e.g. no connected apps → `read_apps`). `files` is never locked by the server; the app's fence enforces it.
- `isDefault: true` means the agent has no stored choices (made before step 3): it follows today's rules, shown as `self`.

`PUT /api/v2/agents/:id/choices` (owner only, else 403) with either body:

- `{ choices: { comment: 'ask', tasks: 'never' } }` — any subset; the rest keep their value.
- `{ askAll: true }` — "Ask me about everything": every unlocked kind that changes something (`comment`, `draft`, `tasks`) to `ask`; reads keep their choice.

→ same answer as GET. 400 for an unknown kind or choice, an empty body, or a locked kind set to anything but `never` (`code: 'locked', kind`). After a save the owner's sockets get `agents.changed` with the `agentId`.

New agents made in AlianHub start at `{ read: 'self', files: 'self', read_apps: 'self', comment: 'ask', draft: 'ask', tasks: 'ask' }`.

### How the server follows a choice

- Over MCP with a job's pass, the agent is read again on every call, so a change applies from the next call.
  - `never` → the call is refused, audited. Reason: `<agent> may never <kind words>: the person chose "Never" for it.` For `send`/`delete`: `… : Only you can send.` / `… : AlianHub doesn't let agents delete anything.` (only for agents that have stored choices; older agents keep today's rules there).
  - `ask` on a change → filed as a proposal for the Inbox; the tool answers `{ ok: false, pending: true, proposalId, … }`.
  - `ask` on a read → refused: `… a read cannot wait for a yes, so it was not done. Tell the person.`
  - `self` → today's rules (level, never-list, allowedActions, the person's rights, the project's rule).
- The job's result (`state: 'done'`) follows the `comment` choice:
  - `self` → `comment: { posted: true, commentId }`
  - `ask` → `comment: { posted: false, proposed: true, proposalId, reason }`
  - `never` → `comment: { posted: false, reason }`. The run is `done` with its `result` in every case.
- Server-run agents get the same rules in `policy.decide`, from the agent read at the start of the run.

## F13 — stop, pause and carry on

- `run.stop` (step 2's note) is sent for a person's stop, an agent's pause, pause-all, and a project pause. Each one also takes the passes back.
- `POST /runs/:id/state` takes `{ state: 'resting', reason: 'paused' }` (with or without `resumeAt`). `working` lifts it.

## F19 — the PC in every record

- A pass now holds `computerId` and `computerName`. Each MCP activity row has `computerId` next to `agentId`, `runId` and `tool`.
- Each audit row of an action made with a pass, and of the posted result, has `meta.computerId`, and its `actorName` ends with ` on <PC name>` (e.g. `Anna via Claude Code on DESK-A`).

## Socket

Event `agentsChanged`:

- `{ kind: 'agents.changed', companyId, agentId }` — an agent the person may use (before or after the change) and that runs on a computer was created, changed (incl. `runsOn`, sharing, name), paused, resumed, approved, deleted, or rolled back; or the person switched it on/off on one of their PCs, or saved its choices. Re-read `GET /on-computer`.
- `{ kind: 'agents.changed', companyId, agentId: null }` — pause-all; sent to every socket of the workspace.
