# Progress: Moving in from another tracker keeps more of each task

## Checklist

- [x] Creator and created date, and the burndown and hourly ordering job that read the date: `feat/clickup-import-creator-and-date`
- [x] Urgent priority: `feat/clickup-import-urgent-priority`
- [x] Paging of the token API's task list: `feat/public-api-task-paging`
- [ ] Merged into staging

## Last step

Three pull requests open, one per checklist line. They do not depend on each other.

## Blockers

None.

## Log

### 2026-12-31

- Task created. Each part is its own pull request; this folder travels with the first.
- Reviewed: a creator must also be able to open a private list, and an old created date no longer pushes today off the burndown.
- Reviewed again: the sprint report took a task imported mid-sprint for one moved in from elsewhere, because it read the created date.
