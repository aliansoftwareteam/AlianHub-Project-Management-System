---
id: 145
title: Moving in from another tracker keeps more of each task
status: active
priority: medium
depends_on: []
created: 2026-12-31
---

# 145 — Moving in from another tracker keeps more of each task

## Goal

A team that moves its work in through the ClickUp importer, or by shaping another tracker's export as ClickUp rows, keeps who made each task, when, and how urgent it was, and can check over the API that nothing is missing.

## Scope

- The import reads `Date Created` and `Creator`. The date is kept on every task it creates. The creator is kept under the rule comments already follow: only when an owner or admin imports, and only for a member who can open the project and the list.
- The burndown of a list that then holds work older than it can show still ends today, and the sprint report still counts an imported task as added to the sprint.
- `urgent` stays urgent in a workspace that has a priority of that name. Elsewhere it is High, as today.
- `GET /api/public-v1/tasks` answers `hasMore`, and pages through a project with `cursor` and `nextCursor`.

## Out of scope

- Files behind attachments, time entries, dependencies and cycles.
- A date or creator changed by an update of a task that is already here.
- An importer for another tracker by name.

## Acceptance criteria

- [x] A task and a subtask keep their created date; one that is still to come is ignored, one that cannot be read is named.
- [x] A member's import puts no task under a colleague's name.
- [x] An update leaves the creator and the created date alone.
- [x] The burndown of a list with a task from last year ends today.
- [ ] `urgent` follows the workspace's priorities, and a later update moves tasks imported before the priority existed (`feat/clickup-import-urgent-priority`).
- [ ] Walking a project by `cursor` returns every task once, also when tasks are edited during the walk (`feat/public-api-task-paging`).
