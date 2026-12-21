# Step 2 server — notes for the app

## Deviations from task.md

None in paths, methods or codes. Additions the app needs to know:

- `POST /runs/:id/passes` and `POST /runs/:id/state` also take `computerId` in the body (same as take). If the app leaves it out, the server finds the PC from the signed-in session it registered with; 400 when it cannot.
- A pass lasts at most 7 days. A run resting longer than that needs `POST /runs/:id/passes` again before it goes on (that call revokes the earlier passes).
- The MCP endpoint refuses a pass sent with an `X-Agent-Run` header that names another run. The app doesn't need to send the header.

## Answers (all `{ status, statusText, data }`; errors `{ status: false, statusText, message }`)

- Run view, used everywhere: `{ _id, agentId, agentName, status, trigger, taskId, projectId, task: { _id, key, name } | null, note, computerId, startedAt, takenAt, lastSeenAt, waitReason, resumeAt, finishedAt, result }`. `note` is the mention text that started the run, if there was one.
- `POST /runs/:id/take` → 200 `{ run, taken: true }`. Taking it again from the same PC → 200 `{ run, taken: false }`. Another PC won → 409 with `takenBy: '<PC name>'`. The run has ended → 409 with `takenBy: null`. Not the person's run → 404. Not the person's PC → 404. PC removed → 410. No computerId → 400.
- `GET /runs/waiting?computerId=` → `{ runs: [view…] }`: queued, not taken, oldest first, plus this PC's own `running` runs.
- `POST /runs/:id/passes` → `{ passes: [{ agentId, role: 'lead', token, prefix, expiresAt }], mcpUrl }` (`Cache-Control: no-store`). Another PC took the run, or it is not taken yet, or it has ended → 409.
- `POST /runs/:id/state`:
  - `working` / `resting` → `{ run }`.
  - `done` → `{ run, comment: { posted: true, commentId } | { posted: false, reason } }`. The run is done even if the comment was refused. A second `done` → 200 `{ run, repeated: true }`, and `run.result` is the first result.
  - `failed` → `{ run }`. A second `failed` → 200 `{ run, repeated: true }`.
  - `done` after `failed` (or the other way round), or any state on a stopped run → 409. A bad state, reason, resumeAt or an empty result → 400.
- `PATCH /computers/:id { name }` → `{ computer }`. A name that is empty after trimming or longer than 60 characters → 400.

## Socket

Event `agentsChanged`, sent only to the owner's sockets:

- `{ kind: 'run.waiting', companyId, runId, agentId }`
- `{ kind: 'run.stop', companyId, runId, computerId }`: a person stopped the run, or pause-all / project pause stopped it.
- `{ kind: 'computer.removed', companyId, computerId }`: also sent next to the existing `{ kind: 'computer' }` note.
