# Progress: AlianHub Agents — first review: a real chat, the Inbox name, the Claude row and the lead's colour

## Checklist

- [x] Harmit says OK to this plan
- [x] Build, test and commit locally, part by part
- [ ] Pictures shown to Harmit

## Last step

Task 138 is built and committed locally, in the order task.md asks. The pictures go to Harmit with tasks 139 and 140. Next: task 139.

## Blockers

None.

## Log

### 2026-12-23
- Task created from Harmit's first review of the app, after reading AlianHub's code for each point.

### 2026-12-24
- Harmit said "Build all three", with my two picks: a Teams tab in AlianHub plus "Open in AlianHub" buttons, and master rules as words plus enforced limits.
- Built and committed locally, one commit per part:
  - `b40d6cb60` the chat helper (`chatText.js`) and its tests;
  - `0f766dec2` the talk panel as a chat;
  - `5725b0962` one kept conversation per team, and the earlier turns given to the next job;
  - `93af97048` the Inbox's name and "Open in AlianHub";
  - `5ceb65f16` the Claude row;
  - `09c7ea77f` the lead's colour;
  - the docs.
- Checked: lint and the app tests (35 suites, 455 tests) pass. The lead's colour test fails on the old code and passes now. Pictures of the chat, the Inbox, the tray window and every Claude row state were taken with made-up data; no real Claude job was run.
- An agent that leads one of your teams is now blue in every window, also when it helps in another team, because every face goes through the same check. That keeps one look per agent, as task 137 asks.
- The talk box takes up to 4,000 characters, but AlianHub takes at most 2,000 characters for a new team job, so a longer message sent while no job runs is refused with the usual message. This was so before; left as it is.
