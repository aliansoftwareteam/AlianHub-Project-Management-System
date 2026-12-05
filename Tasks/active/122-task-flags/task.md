---
id: 122
title: Flag a task with a reason (Jira-style)
status: active
priority: medium
depends_on: []
created: 2026-12-05
---

# 122 — Flag a task with a reason (Jira-style)

Source: GitHub issue #1849, "[FEAT] - flags with comments from jira".

## Goal

A person can flag a task that is stuck or in trouble and say why. A flagged task stands out in List, Board and Table at a glance, without building a tag filter, and one click in the toolbar shows only flagged tasks.

## Today

- Tasks have no flag. Teams use a tag, then have to filter for it among other tags.
- The `⚑` glyph in List's priority cell means "no priority" (`ListPriorityCell.vue`); the new mark must not be confused with it.

## Scope

**Data (`utils/mongo-handler/schema.js`, tasks)**
- `flagged` (Boolean, default false), `flagReason` (String), `flaggedBy` (user id), `flaggedAt` (Date).

**Server: one task action `updateFlag` (`Modules/Tasks/helpers/taskMongo/`)**
- Body: the task, `flagged` true/false, optional `reason` (trimmed, at most 500 characters).
- Flag on: sets the four fields. Flag off: clears them.
- Writes a history entry ("flagged this task: <reason>" / "removed the flag"), emits the task `update` socket event with the changed fields, companyId-scoped.
- Registered like `updatePoints`: permission in `Config/taskWritePermissions.js`, body spec in `taskWriteFields.js`, agent guard, and the tests that list every action.
- Permission: `task.task_status` (flagging is a workflow signal, like changing the status). No new permission key, so no role migration.

**Comment**
- Flagging with a reason also posts the reason as a task comment by the person ("⚑ Flagged: <reason>"), through the existing comment endpoint, so the conversation carries it. Unflagging posts no comment.

**Web app**
- Task ⋯ menu (List and Board, `taskMenu.js`): "Add flag" / "Remove flag".
- Task detail header: a flag toggle button beside the favourite star; shows the reason on hover when flagged.
- "Add flag" opens a small dialog with an optional reason box and Flag / Cancel. "Remove flag" needs no dialog.
- Flagged task: a light red background (`--danger-bg`) and a red flag mark (`--danger`) next to the title, in List rows, Board cards and Table rows, subtasks included. The mark's tooltip shows the reason and who flagged it.
- Project toolbar: a "Flagged" pill (same pattern as "Agent work") that limits the views to flagged tasks; remembered with the view's other filter state.
- Real-time: other open screens update through the existing socket path.
- All text through i18n (`en.js`, then `npm run i18n:backfill`); colours from tokens only.

**Agents (MCP)**
- `task.get` and `tasks.search` rows include `flagged` and the reason.
- `task.update` accepts `flagged` (and a reason) as an editable field, held to `task.task_status`, with a preview line and undo, by running the same `updateFlag` handler.

## Out of scope

- Bulk flag / unflag from the bulk bar.
- A flag column, group-by or sort on flag; a flag condition in the advanced filter builder or saved filters.
- Notifications to watchers when a task is flagged.
- Home / My Tasks, Calendar, Gantt and Workload views.

## Acceptance criteria

- [ ] From a List row or Board card ⋯ menu, a person with the status right flags a task with or without a reason; without the right, the item is hidden and the server refuses.
- [ ] The flagged task shows the red tint and flag mark in List, Board and Table, and in another open browser without reload.
- [ ] Hovering the mark shows the reason; a reason also appears as a task comment; history shows the flag and unflag.
- [ ] The task detail header toggles the flag the same way.
- [ ] The "Flagged" toolbar pill shows only flagged tasks and survives reload.
- [ ] An agent sees `flagged` and the reason in `task.get` / `tasks.search`, and can set it through `task.update` (previewed, undoable).
- [ ] Existing tests, `npm run i18n:check` and `npm run style:check` pass; new tests cover the action's permission, body spec and history.
