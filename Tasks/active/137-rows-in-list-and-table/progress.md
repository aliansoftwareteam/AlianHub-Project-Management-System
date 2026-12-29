# Progress: Rows in the List and the Table

## Checklist

- [x] PRD confirmed by Prinsa
- [x] Part 1: List (R1-R7, R10)
- [x] Part 2: Table (R8-R10)
- [x] Checked in the app on a throwaway database
- [x] AC-5: status and assignee edits were checked in the Table; priority and epic edits take the same path and were not tried
- [x] Merged to staging in PR 1923 (build 15.3.0-beta.7, 2026-12-29)

## Log

- 2026-12-28: PRD written and approved.
- 2026-12-28: Both views run on the Board's `useLanes` and `useLaneDrop`. An empty group in the List is a small button that takes a drop, which R3 did not foresee.
- 2026-12-28: Found and fixed while testing: a drop on such a button missed, because the lifted row shrank its group; a new "Group by" drew the Table's rows twice (300 tasks, two switches: 9.0 s, now 3.2 s); a list and its rows looked alike in the Table.
- 2026-12-28: Known: the Table shows no archived tasks, with rows or without.
