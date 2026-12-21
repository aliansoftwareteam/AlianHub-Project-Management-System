# Step 4 server — notes for the app

All answers are `{ status, statusText, data }`; errors `{ status: false, statusText, message, code? }`. Every route below is for a signed-in person only (a token of any kind gets 403). Tests: `tests/agent-teams.test.js`.

## F7 — teams

```
team = {
  _id, name, ownerId, leadId, helperIds,            // helperIds in order, 1–5
  folderName, visibility: 'owner', createdAt, updatedAt,
  agents: [{ _id, name, role: 'lead' | 'helper', heldBack }],   // lead first, then helpers in order
  waitingForAdmin,                                  // true while any agent has heldBack 'not_approved'
  openJobs                                          // queued + running runs of this team
}
heldBack = 'paused' | 'deleted' | 'not_approved' | null
```

- `GET /api/v2/agents/teams` → `{ teams: [team…] }` — the caller's own teams, oldest first; removed ones left out.
- `POST /api/v2/agents/teams` body `{ name, leadId, helperIds, folderName?, newAgents? }` → `{ team, newAgentIds }`.
  - `name` 1–60 characters (spaces squeezed). `folderName` up to 80, without `< > : " / \ | ? *`; empty → made from the name (`Blog team` → `blog-team`).
  - `leadId` and every `helperIds` entry is an agent id, or `new:<key>` for an agent described in `newAgents: [{ key, name, description? }]` (key `[a-z0-9_-]{1,40}`, each once, up to 6). Entries no ref names are not made.
  - Each existing agent must run on a computer, not be deleted, and be one the person may use. An agent may be in several teams.
  - New agents are made through `POST /api/v2/agents` as the person: `runsOn: 'computer'`, `autonomy: 0`, the starting choices (reads `self`, comment/draft/tasks `ask`). A member's new agent waits for an Owner or Admin as any agent does, so the team answers `waitingForAdmin: true` (statusText says so). An owner's or admin's new agent is approved at once.
  - 400 with `code`: `name`, `lead`, `helpers` (0 or more than 5, twice, or the lead among them), `member` (+ `agentId`), `folder`, `new_agents`, `new_ref`, `new_agent` (+ `key`, `made`: ids already made in this call; the person lacks the right to make agents gives that call's own status, e.g. 403).
- `PUT /api/v2/agents/teams/:id` body any of `{ name, leadId, helperIds, folderName, newAgents }` → `{ team, newAgentIds }`. Same checks; `leadId`/`helperIds` sent alone are checked with the other one as stored. Empty body → 400 `code: 'nothing'`. Not the caller's team (or removed) → 404.
- `DELETE /api/v2/agents/teams/:id` → `{ teamId, deletedAt }` (soft). A job already under way goes on. Not the caller's → 404.

### Suggestion — `POST /api/v2/agents/teams/draft` body `{ words }`

Saves nothing; no model. Answer:

```
{ name, folderName, lead: member, helpers: [member…], newAgents: [{ key, name, description }] }
member = { ref, agentId | null, newKey | null, name, description, existing, why: 'fits' | 'role' | 'named' }
```

- Roles found by keywords: planner, researcher, writer, checker. No keyword → planner + researcher + writer. The lead is the planner when asked for, otherwise the first role found; at least one helper (a checker, or a writer when the lead is the checker). Agents the person names (by name, 3+ characters) are used first for a role they fit, else added as helpers. Each role takes one of the person's computer agents whose name/description/role fits it, else a new agent (`existing: false`, `ref: 'new:<role>'`). Up to 5 helpers.
- To save it as is: `POST /teams { name, folderName, leadId: lead.ref, helperIds: helpers.map(h => h.ref), newAgents }`. Renaming a new agent = change its `name` in `newAgents`.
- Empty or > 2000 characters → 400 `code: 'words'`.

### A job for a team

- `POST /api/v2/agents/teams/:id/jobs` body `{ text, taskId? }` → `{ run: view, deduplicated }`. One queued run of the lead, `note` = text. 409 `code: 'awaiting_approval'` while `waitingForAdmin`; 409 with `code` from the start checks (lead paused, project paused…); 400 `code: 'text'`; 404 not the caller's team / task they can't open; 403 lead scoped to other projects or no right to work with agents.
- A task given to the lead (`POST /runs` with the lead, assignment, mention, rules — every start path) also makes the run a team run: the team named, else the oldest live team the agent leads for its owner. An agent that leads no team runs alone as before.
- The run keeps `helperIds` as the team had them when the job was made; later team changes don't touch it.

Run view (step 2's) gains `teamId`, `team: { _id, name } | null`, `helperIds`. In `GET /runs/waiting` each run also has `waitsFor: 'team' | 'agent' | null`.

### One job per team, one team job per agent

- `POST /runs/:id/take` on a team's run answers **409** `code: 'team_busy'` (`takenBy: null`) while another run of the same team is running, and `code: 'agent_busy'` while any of its agents (lead or helper) is in another running team job. The run stays queued; take it again after the other run ends (watch `run.waiting`/`agentsChanged`, or re-read `GET /runs/waiting`).
- `GET /runs/waiting` keeps listing such a run, oldest first (so after the running one), with `waitsFor` set. Two runs of agents working alone still run side by side.
- A team's run counts as one in the project's "N at once", however many helpers.

### Passes — `POST /runs/:id/passes`

`{ passes: [{ agentId, name, role: 'lead' | 'helper', token, prefix, expiresAt }…], mcpUrl, left: [{ agentId, heldBack }] }` — lead first, then helpers in team order. Each pass carries that agent's own `allowedActions`, `projectIds` and choices (the server reads the agent named by the pass on every call), never the lead's. A helper that is paused, deleted, waiting for approval, or switched off on this PC (`heldBack: 'off'`) gets no pass and is in `left`. All passes are taken back when the run ends (done, failed, stopped), and a new call revokes the earlier ones. Solo runs: `left: []`, one `lead` pass (plus the new `name` field).

## F14 — resting

`POST /runs/:id/state { state: 'resting', reason, resumeAt? }` reasons: `plan_limit`, `offline`, `asleep`, `signed_out`, `claude_signed_out` (new), `server_down`, `paused`, `folder_missing` (new). A resting run stays `running` and taken by its PC, so `GET /runs/waiting` lists it for that PC with `waitReason` and `resumeAt`. The server does not wake it; the app carries on at `resumeAt` and sends `working`.

## Socket

Event `agentsChanged`, owner's sockets only: `{ kind: 'teams.changed', companyId, teamId }` after a team is made, changed or removed. Re-read `GET /teams`.
