# Progress: AlianHub Agents — write a skill in the app

## Checklist

- [x] Harmit says OK to this plan
- [ ] Words skills in AlianHub's server, with tests
- [ ] The app's Skills page, and New skill there and in Edit
- [ ] AlianHub's web: the tag, the short editor and the line for agents on the server
- [ ] Pictures shown to Harmit

## Last step

Building the words skill in AlianHub's server.

## Blockers

None.

## Log

### 2026-12-24
- Harmit: "we can add skill in app as well if we want".
- Read AlianHub's skill routes, the skill validator and record, its web editor, and how a job on the PC gets an agent's skills (task 139).
- Finding: a workspace skill must have a prompt template, an answer shape and at least one action, for AlianHub's own runs. A job on the PC uses only the name, what it's for and the instructions. So the plan adds a words skill that only agents on a PC use.

### 2026-12-25
- Harmit: "Build it". Moved the task to active.
