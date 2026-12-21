# Step 6 server — notes for the app

Every answer is `{ status, statusText, data }`. Errors are `{ status: false, statusText, message, code? }`. The routes below are for a signed-in person only; a token of any kind gets 403. Tests: `tests/agent-lessons-days.test.js`.

## F15.4 — lessons

A lesson is stored as a project rule in AlianHub's existing agent memory (a `project.constraint` row with `source.origin: 'lesson'`). No new collection, no migration. Because it is a memory row:

- server agents in that project read it in their context too, and
- the project's memory card on the web lists it beside the other rules. A workspace owner or admin can retire it there as well. A retired lesson is gone from `GET /lessons` and from the next job.

```
lesson = { _id, projectId, text, agentId | null, teamId | null, madeBy, madeAt, canDelete }
```

`_id` is `<projectId>.<key>`, for example `6f…b01.write-in-british-english`. The key comes from the text. Send it back as it is.

### `POST /api/v2/agents/lessons`

Body: `{ projectId, text, agentId?, teamId? }`. Answers `{ lesson }`.

- The caller must be able to work in the project: open it for writing, and not be a guest. A guest gets 403. A project the caller can open but not write to gives 403. A project they cannot open gives 404.
- `text` is 1–500 characters after trimming. Spaces are squeezed. Anything else gives 400 `code: 'text'`.
- Text that reads as an instruction to the AI ("ignore previous instructions", "system prompt", …) gives 400 `code: 'instruction'`. This is the same guard the rest of memory uses.
- `agentId` must be an agent the caller may use and that runs on a computer. Otherwise 400 `code: 'agent'`.
- `teamId` must be one of the caller's own teams. Otherwise 400 `code: 'team'`.
- Sending both gives 400 `code: 'scope'`. A bad `projectId` gives 400 `code: 'project'`.
- If the same rule is already on record for the project (a lesson, or a rule from the brief or the owner), the answer is 409 `code: 'exists'`. "The same" is decided by the text's key, so case and punctuation do not count.
- A deleted lesson that is taught again starts over as new, and belongs to the person who taught it again.

### `GET /api/v2/agents/lessons?projectId=`

Answers `{ projectId, lessons: [lesson…] }`, oldest first. Anyone who can open the project may read it. Otherwise 404. `canDelete` is worked out for the caller.

### `DELETE /api/v2/agents/lessons/:id`

Answers `{ lessonId, deleted: true }`.

- Allowed for the person who made it, the project's owner (`projectCreatedBy`, or the owner of a personal project), or a workspace owner or admin. Anyone else gets 403.
- An unknown or already deleted id gives 404. So does a project the caller cannot open.

### In the job

The run view returned by `GET /runs/waiting` and `POST /runs/:id/take` now has `lessons: [{ _id, text }]`, oldest first. It holds the run's project lessons:

- every lesson with no agent and no team,
- each lesson for the lead or a helper of this job,
- each lesson for the job's team.

A run with no project gets `[]`. Put them in the lead's instructions. The list is read again on every call, so a lesson deleted before the take is not in it. Other answers that carry a run view (`state`, team jobs) do not have `lessons`.

## F15.5 — the last 7 days

### `GET /api/v2/agents/days?days=7`

`days` is a whole number from 1 to 31. The default is 7. Anything else gives 400 `code: 'days'`.

```
{ timeZone, from: 'YYYY-MM-DD', to: 'YYYY-MM-DD',
  agents: [{ agentId, name, deleted,
             days: [{ date, done, failed, stopped }…],     // one per day, from → to, oldest first
             total: { done, failed, stopped } }] }
```

- `agents` lists the caller's own agents that run on a computer, oldest first. A deleted agent is listed only if it has a job in the window.
- Days use the person's time zone (`Time_Zone` on their user; `UTC` when it is unset or not valid). `to` is today there.
- A job counts on the day it ended (`finishedAt`, or `startedAt` if it has none). Only runs with status `done`, `failed` or `stopped` count.
- The runs are read through the same filter as AlianHub's runs list (`GET /api/v2/agents/runs?agentId=&status=`), including the caller's read scope. So the bars match that list. A job in a project the caller can no longer open is in neither. The test checks this for every agent and status.

## F15.1 — the finished job

`GET /api/v2/agents/runs/:id` (the existing run detail) now also answers `job` when the run runs on a computer and the caller owns its agent. Nobody else gets `job`, and that includes a workspace owner or admin. Everything else in the answer is unchanged.

```
job = {
  runId, status, result | null,
  comment: { taskId, commentId } | null,          // set when the result was posted as a comment
  task: { _id, key, name } | null, projectId | null,
  team: { _id, name } | null,
  computerId | null, computerName,
  startedAt, takenAt, finishedAt, elapsedMs,
  agents: [{ agentId, name, role: 'lead' | 'helper',
             actions:   [{ action, state, entityType, entityId, entityName, at }…],  // the agent's changes (audit rows), oldest first, up to 200
             toolCalls: [{ tool, count }…] }]                                       // its MCP calls with the job's pass, most used first
}
```

- `agents` lists the lead first, then the helpers in the job's order.
- `actions` come from the agent audit rows of the run (`agent.action`). `state` is `applied`, `failed` or `pending`.
- A result held for a yes has `comment: null`. Its proposal is in `GET /questions` and the Inbox.
- Files stay on the PC. The server keeps no list of them.

## Audit words

There is one new route action, `agent.lesson.manage`: "Teach agents a lesson for a project, or delete one". It is in `Modules/Audit/eventWords.js` and `AuditActions` in `en.js`, backfilled to the other locales. `/days` uses `agent.computer.run`.

## Not done

- The web memory card (`ProjectMemoryCard.vue`) has no label for the `lesson` origin yet, so a lesson shows the fallback source label ("agent"). Fixing it takes one entry in `ORIGIN_KEYS` and one `Memory.source_lesson` key.
- `docs/API.md` and `openapi.json` are not regenerated (`npm run api:doc`). Rule 4 leaves that to the docs PR after the merge.
