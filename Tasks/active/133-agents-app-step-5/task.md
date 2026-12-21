---
id: 133
title: AlianHub Agents, step 5 — talk and approve (weeks 9–10)
status: active
priority: high
depends_on: [132]
created: 2026-12-21
---

# AlianHub Agents, step 5 — talk and approve

Spec: [docs/agents-app/PRD.md](../../../docs/agents-app/PRD.md) (F9, F10, F11, F18 and the feature plan's "Weeks 9–10"). Screens 05, 05b, 06, 07, 07b, 12, 15, 16, 17. Builds on [132](../132-agents-app-step-4/task.md).

Harmit said "just do it" for the overnight run, so this PRD is not waiting for approval.

## Goal

The person can run a whole job from the app: talk to the team, answer its questions, see one agent up close, and choose the apps each agent may use.

## Scope

### F10 — talking to the team (app, server)

- The "Talk to your team" panel (screen 05): a message to the lead at any time goes into the open conversation (stdin) and is answered (10.1).
- A free helper (not working in a job) gets its own conversation with the person: a separate short Claude session as that helper, with only its own pass and rights (10.2).
- A message for a busy helper goes through the lead, and the panel says so at once ("The lead will pass it on at the next step") (10.3).
- "What's everyone doing?" and "Pause" are answered by the app itself from its own state, without Claude, so they work while the plan is used up (10.4).
- The same conversation in AlianHub's chat with that agent, to this person only (10.5, Should): the app posts each turn to the server (`POST /api/v2/agents/runs/:id/talk`), stored on the run, visible only to the run's owner; the existing agent chat shows it; another member or an admin gets 404.

### F11 — what needs you (app, server)

- Screen 07: one question at a time, full text, who asks, where it goes (11.1); Yes, Change it, No (11.2). "Change it" sends the person's words back to the agent; the new version comes as a **new** question and the old one can no longer be approved (server: the old proposal is closed as superseded).
- Same as AlianHub's Inbox (11.3): uses `POST /proposals/:id/approve` and `/decline`; a socket note `proposal.changed` to the owner's sockets closes it in the app when answered in the Inbox, and vice versa.
- Silence is never a yes (11.4): no timeout approves anything (test: a question is still open after a simulated week).
- Always ask before a comment on a task a guest can read (11.5), even when comments are "By itself" — enforced in `policy.decide` on the server.
- Say before the yes whether it can be undone (11.6): AlianHub changes yes, connected apps no — from the action's rating.

### F9 — one agent up close (app)

- Screen 06: the agent's text as it is written (`--forward-subagent-text`), what it has opened, its steps so far (9.1). Stop this agent alone with `stop_task` and the lead decides how to go on (9.2, Should).

### F18 — apps they can use (app, server)

- Screen 12: the apps connected in AlianHub (existing connectors), which agents may use each (18.1); a switch per app per agent that changes the agent's connector permissions in AlianHub (18.2) through the existing connector-for-agents routes; every connected app is reached through the AlianHub server — nothing signs in to Google or Slack on the PC (18.3). "Web browser" shows as "Later" and can't be switched on.

### Screens 15–17 groundwork

The tray window and pop-up messages are step 6; here the question and talk logic is written so they can reuse it.

## Out of scope

Results and teaching (F15), small windows (F16), first start (F17).

## Acceptance

- Tests: talk stored and private to the owner; superseded question can't be approved; Inbox ↔ app sync notes; guest-readable comment always proposed; no timeout approves; app answers "What's everyone doing?" without Claude; per-agent app switch changes the server and the next action follows it.
- A real job (haiku): a message mid-job is used; a question is answered Yes in the app and disappears from the Inbox. At most ~40 jobs.
- Root lint 0; `npm test` only base-commit failures; frontend checks green if touched.
- `docs/agents-app/STEP-5-REPORT.md`; progress ticked; small Conventional Commits.
