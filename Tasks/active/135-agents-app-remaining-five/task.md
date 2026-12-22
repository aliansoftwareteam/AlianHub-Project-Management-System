# AlianHub Agents — the five remaining items

Harmit asked (2026-12-22, through the step 1 session) to build the five items the overnight run left out, on `feat/agents-app-step-1`. "Just do it": no OK needed before building.

## Goal and scope

1. **Job conversation in AlianHub's agent chat:** the job's conversation shows in AlianHub's own agent chat as a read-only thread, visible to its owner only, with a link to the finished job's details. Nothing can be posted from it.
2. **Yes wording per action:** each question carries its action kind, and the app and the Inbox both show "Yes, post the comment", "Yes, change the status" and so on, through i18n. "Yes, do it" is the fallback.
3. **"Change it" after the job has ended:** starts a short new job on the same PC for the same agent, with the original request plus the change. What it wants to do still arrives as a new question. If the PC is off, the job waits like any other, and the app says so.
4. **Removing a computer in the web app:** agent settings list the person's computers (name, last seen, app version), with Remove behind a confirm that says what happens to its queued jobs.
5. **First start:** once all three things are connected, "Meet your agents" is visible without scrolling (seen hidden at 1086×753). A minimal change only: no restyle.

## Out of scope

Any visual restyle of the app (Harmit is being asked what look he wants). Push, tags, PRs.

## Acceptance

- One small Conventional Commit per item; tests for new server code; lint, `i18n:check`, `style:check` and the related tests green (base-commit failures excepted).
- Real check with haiku jobs, at most about 15: item 3 end to end, item 1's thread filled by a real job, item 2's label on a real question.
- Report: each item's commit, tests and what a real job checked.
