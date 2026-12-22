# Progress: Task Planning — Saturday is missing from the planning calendar

## Checklist

- [x] Reproduce and find the cause
- [x] Fit the seven days in the panel; stop hiding the scrollbar
- [x] Show the due date's own week after it changes
- [x] Keep the due day open when the due date is stored at midnight
- [x] Unit tests
- [x] User guide
- [x] Check in a running app, including Save

## Last step

Fixed on `fix/task-planning-saturday-hours`, checked in a running app and by the owner's manual test. PR open into `staging`.

## Blockers

None.

## Log

### 2026-12-21
- Reproduced by drawing the real component and styles in Chrome with the clock at 30 October 2026: view 577px, table 722px, Saturday and Sunday cut off.
- After the fix the table is 577px wide and hours typed on Saturday 31 October reach the save list. At phone width it scrolls sideways.
- Running app against an empty local database: due date 31 October, 4 hours typed on Saturday, Save succeeded and the row was stored for that day.
- Tests: `frontend/tests/unit/estimateHourTableDueWeek.spec.js`. Its layout, midnight and due-date-change cases fail on the old code.
