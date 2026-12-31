# Progress: AlianHub Agents, the five remaining items

- [x] task.md written ("just do it")
- [x] 1 Job conversation in the agent chat (`4bd37a81b`)
- [x] 2 Yes wording per action (`579c6b2c6`)
- [x] 3 Change it after the job ended (`e1db0d025`)
- [x] 4 Remove a computer in the web app (`edcc72d65`)
- [x] 5 Meet your agents in view (`982878e2d`)
- [x] Real check, lint, i18n, style, tests

## Log

- 2026-12-22: task.md written.
- 2026-12-22: Items built by two agents on separate files and committed one per item.
- 2026-12-22: Found along the way: the runs list and a run's details sent the job's conversation, which an admin could read (fixed in item 1); change jobs waiting for a removed PC would stay queued forever (item 3 ends them).
- 2026-12-22: Checks on a clean copy of `982878e2d`: lint 0 errors, i18n:check and style:check pass (baseline unchanged), 220 related suites with 5,811 tests pass, 22 web specs pass.
- 2026-12-22: Real check (`agents-app/spikes/remaining-five/run.js`): all five items pass with 6 haiku jobs; no product bug.
- Open: a change job's comment can carry filler words from the model (the person sees it before Yes); the talk panel sends to the lead only in team jobs.
