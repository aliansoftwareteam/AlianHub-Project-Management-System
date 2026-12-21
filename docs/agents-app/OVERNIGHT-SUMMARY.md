# AlianHub Agents — overnight summary

The night of 2026-12-20 to 2026-12-21. Harmit asked for every remaining step of the feature plan (weeks 3–12) to run overnight without a review between steps.

- **Branch:** all work is on the local branch `feat/agents-app-step-1`.
- **Nothing left this PC:** nothing was pushed or tagged, and no PR was opened.
- **Not touched:** `staging`, `main` and `time-tracker-app/`.
- **Data:** only throwaway databases on port 27120.

Each step has a full report in `docs/agents-app/STEP-N-REPORT.md`, a plan in `Tasks/active/<id>-agents-app-step-N/task.md` and a ticked `progress.md`. Every proof in the PRD, with how it was checked, is in [PROOFS.md](PROOFS.md).

## Per step

| Step | Weeks | Done | Real-job check | Real jobs |
| --- | --- | --- | --- | --- |
| 2 | 3–4 | A PC takes, runs and finishes a job; each job gets its own pass, which ends with it; job loop, install and sign-in checks | 4 of 4 (plain job, kill and carry on, server restart mid-job, two PCs one winner) | 17 |
| 3 | 5–6 | By itself / Ask me / Never per action, pause / carry on / stop, the chosen folder and copies before change, records, a support bundle; "Runs on my computer" switch in the web app | 5 of 5 | 23 |
| 4 | 7–8 | Teams, a lead and helpers as one conversation each with its own pass, the live team screen, waiting reasons; 500-PC load simulation | 5 of 5; **a helper tried the lead's tools 14 times, refused 14 times** | 21 |
| 5 | 9–10 | Talk to the team, a free helper's own conversation, Needs you in step with the Inbox, Change it, guest rule, one agent up close, apps per agent | 8 of 8, after one fix | 14 |
| 6 | 11–12 | Finished job, play again offline, lessons, seven days, tray and ask windows, Windows messages, quiet hours, first start, try-out, settings, help page, contrast / keyboard / plain-words tests | 7 of 7, plus the last five open proofs | 11 |

**Real Claude jobs overnight: 86**, all haiku with one-line prompts, none over a step's limit. Step 1 used 119 earlier. The plan was never used up.

## Bugs the real jobs found, all fixed

- **Dropped job notice:** a job notice arriving while the PC was already checking was lost (`83f194713`).
- **Refused files listed:** a write that was refused was listed as made (`657e7f4b6`).
- **Team folder:** the team's folder was never sent to the PC (`befd81310`).
- **Unknown log line:** Claude Code's `background_tasks_changed` line was logged as unknown (`6f58fc272`).
- **Questions without their job:** they had no job or PC, and their titles weren't plain (fixed in step 5's server, `50330852d`).
- **Approving after a job ended:** a question from a PC job could never be approved once the job ended (`d14816df8`).
- **Reads waiting for a yes:** "Ask me for everything" made reads wait for a yes, so an agent couldn't read (fixed before commit in `df05b1708`).

## Tests

- **Last full run:** on `6fd22df50`, 34,066 pass and 17 fail in 10 suites.
- **The failing suites:**
  - Eight fail the same 17 tests on the base commit `69e015f24` on this PC: `api-doc`, `build-info`, `demo-team-seed`, `knowledge-storage-read`, `process-guards`, `role-prompts`, `upload-routes-order`, `visual-core`.
  - Two, `knowledge-file-extract` and `knowledge-file-ingest`, crash Node in a native library before they start.
- **Root lint:** 0 errors after every step.
- **i18n:** `i18n:check` is complete.
- **Frontend:** touched only for the "Runs on my computer" switch and a few words; `style:check` and frontend lint are clean on the changed files.
- **New packages:** one, `socket.io-client` (step 2, for the PC's live notes).

## Not done

- **Needs a person:**
  - the non-technical tester's reading of every text;
  - the people tests of weeks 8 and 12;
  - a person's keyboard, contrast and screen-reader check of the 18 screens;
  - 50 frames a second on a laptop without a graphics card;
  - the real Windows behaviour of the notification buttons, shortcut, lock screen and tray window;
  - a real load test with real PCs;
  - the pilot;
  - Anthropic's written answer.
- **Not built:**
  - showing a job's conversation inside AlianHub's own agent chat, which needs a new comment kind;
  - per-action wording on the Yes button;
  - getting "Change it" words to the agent after its job has ended;
  - a web screen for removing a computer.
- **Rule 4:** `npm run api:doc` (and `version:log`) belong in the docs PR into `staging`; `docs/API.md` is stale for the new routes until then.
- **Signing:** stays a placeholder (step 1 question 4).

## Open questions for Harmit

1. **Push and PR:** the branch is ready for your review; nothing has been pushed.
2. **Rate limit:** `GLOBAL_RATE_LIMIT_PER_MIN` (1,000 a minute per address) would refuse an office of 500 PCs behind one address. Should PC calls have their own limit per person? It wasn't changed, because it is a security setting.
3. **Takes under a burst** (about 3 s with 100 at once) and **server memory staying near its peak** after the load: worth a look before the pilot?
4. **The helper limit:** should "at most N helpers at once" be enforced by the app, not only told to the lead?
5. **Atomic takes:** taking two jobs of the same team at the same instant isn't fully atomic.
6. **New agents left behind:** agents made for a team stay if saving the team then fails.
7. **AlianHub's agent chat:** should a job's conversation show there, or is a link enough?
8. **Yes wording:** should each kind of action carry its own yes words?
9. **Reading apps:** a job's pass can no longer read an app that isn't ticked for the agent (safer). Is that the rule you want?
10. **Questions expire after a week:** a job's question can't be approved after 7 days, when its pass expires.
11. **A person's own Anthropic API key** passes through to Claude when it is set in their environment (PRD 3.3).
12. **Removing a computer:** should the web app have a screen for it before the pilot?
13. **Earlier choices:**
    - what happens to a removed PC's running jobs;
    - whether run passes count as `ai_external_clients`;
    - the nightly check on a build machine;
    - shared agents on a member's PC;
    - the guest check missing batch changes and public shares;
    - linking a superseded question to its new version.

    Each is in its step report.
