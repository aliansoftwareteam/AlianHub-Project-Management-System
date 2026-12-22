---
id: 129
title: Task Planning — Saturday is missing from the planning calendar
status: active
priority: medium
depends_on: []
created: 2026-12-21
---

# 129 — Task Planning: Saturday is missing from the planning calendar

## Goal

A task due on Saturday 31 October 2026 can have working hours planned for that Saturday. The planning calendar shows the whole week, Monday to Sunday.

## Reported

1. Open Task Planning on a task and set Start Date and Due Date to Saturday 31 October 2026.
2. The user planning calendar shows days up to Friday 30 October only, so no hours can be added for Saturday.

## Cause

- The calendar did draw Saturday and Sunday, but its table was 722px wide in a panel with 577px of room, and its scrollbar was hidden by CSS. Saturday and Sunday sat outside the visible area with nothing to show they were there.
- Two faults beside it: a changed due date could list seven days starting from the due date under a Monday to Sunday range, and a due date stored at exactly midnight locked the due day itself.

## Scope

- `frontend/src/components/molecules/EstimateHourTable/`: table width, scrollbar, the week shown after a due date change, and the due day staying open.
- Unit tests and the user guide.

## Out of scope

- The API: `PUT /api/v1/estimatedTime` has no weekday rule.
- The week shown when the panel opens: still the current week.
- Shading of days off: Saturday and Sunday stay shaded for a Monday to Friday company, and still take hours.

## Acceptance criteria

- [x] All seven days are visible in the desktop panel without scrolling.
- [x] Hours can be typed on Saturday 31 October when the task is due that day.
- [x] Days after the due date stay closed.
- [x] Changing the due date shows the Monday to Sunday week that holds it, matching the range above.
- [x] On a phone the table scrolls sideways to Sunday.
- [x] Checked in a running app, including Save.
