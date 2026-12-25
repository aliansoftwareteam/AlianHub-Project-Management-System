# Progress: AlianHub Agents — write a skill in the app

## Checklist

- [x] Harmit says OK to this plan
- [x] Words skills in AlianHub's server, with tests
- [x] The app's Skills page, and New skill there and in Edit
- [x] AlianHub's web: the tag, the short editor and the line for agents on the server
- [x] Pictures shown to Harmit

## Last step

Built, checked and pictured on the local demo. Waiting for Harmit's review. Nothing is pushed.

## Blockers

None.

## Log

### 2026-12-24
- Harmit: "we can add skill in app as well if we want".
- Read AlianHub's skill routes, the skill validator and record, its web editor, and how a job on the PC gets an agent's skills (task 139).
- Finding: a workspace skill must have a prompt template, an answer shape and at least one action, for AlianHub's own runs. A job on the PC uses only the name, what it's for and the instructions. So the plan adds a words skill that only agents on a PC use.

### 2026-12-25
- Harmit: "Build it". Moved the task to active.
- Server: words skills, with their limits, key, secret check, approval, audit and the PC-only rule (9f52d3290). A skill change reaches the web and the app at once (46a456e74).
- App: the Skills page, with New skill on the page and in Edit, Change and Retire (c7448f42a).
- Web: the "Words · runs on the PC" tag, the short editor, the choice on New skill, the PC-only line on an agent's Skills tab, and an Inbox approval that opens the skill (5a0e2b5b5).
- Picturing the real app found four small faults, fixed with tests (23ad6f6e3): Save showed the old words for a moment; Retire showed the next skill while the retired one was still listed; a skill's panel kept the form's scroll; faces of agents without the skill were dimmed.
- The full test run found the agent manifest test still expecting the shape from before `form`. Updated, with a new test for a words skill (fc3c9aa51).
- Two-way check on the demo: the skill written in the app shows in AlianHub's library; approving a waiting skill in AlianHub moves it in the app at once.
- Checks:
  - App: 43 suites, 596 tests pass. App lint is clean.
  - Backend: lint has 0 errors (454 warnings, as before). Unit and conventions tests: the 8 suites that still fail (17 tests) all failed before this task too: the API docs left stale under Rule 4, git and Windows quirks, role playbooks, the demo seed, and the upload, process and visual checks). `instruction-guard-patterns` failed once under load and passes alone.
  - Web: 783 of 798 test files pass. The other 15 fail on this Windows checkout, not because of this task: one fails only under load and passes alone; ten pass once the files they read have LF line endings, as CI checks them out; four compare `\` paths with `/` ones, or import a `D:\` path as a module.
  - Web, earlier: `npm run i18n:check` and `npm run style:check` pass, after `npm run i18n:backfill`; `npm run build` passes.
- Pictured as an owner only. The member and reader states are covered by tests.
