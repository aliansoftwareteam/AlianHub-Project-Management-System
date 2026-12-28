# Progress: Rows in the List and the Table

## Checklist

- [x] PRD confirmed by Prinsa
- [x] Part 1: List (R1-R7, R10)
- [x] Part 2: Table (R8-R10)
- [x] Checked in the app on a throwaway database
- [ ] AC-1: a saved view was checked in the List for the owner; not in the Table, and not for a second person
- [ ] AC-5: a status edit was checked in the Table; assignee, priority and epic edits were not

## Log

- 2026-12-28: PRD written and approved.
- 2026-12-28: Both views run on the Board's `useLanes` and `useLaneDrop`. An empty group in the List is a small button that takes a drop, which R3 did not foresee.
- 2026-12-28: Found and fixed while testing: a drop on such a button missed, because the lifted row shrank its group; a new "Group by" drew the Table's rows twice (300 tasks, two switches: 9.0 s, now 3.2 s); a list and its rows looked alike in the Table.
- 2026-12-28: Known: the Table shows no archived tasks, with rows or without.
