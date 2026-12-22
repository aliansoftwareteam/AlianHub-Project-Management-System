# Progress — the clean look, and the two open items

## 2026-12-22

- Task and mockup committed.
- **Look:** every colour is a custom property in one `:root` block of `agents-app/renderer/styles.css`; the main and small windows open on the same page colour. Tabler outline icons (MIT, licence in the file) are drawn from `agents-app/renderer/icons.js`. Every screen and small window uses the light cards, hairlines, one accent, one primary button per view, letter avatars and status pills with an icon and a word. Weights are 400 and 500, as in the mockup.
- **Team at work:** helpers sit under the lead on connectors; green dots run out to a busy helper, grey dots come back. Still with animations off and after 3 minutes without a step.
- **Fix 1, comment filler:** the real check showed that every job, not only a "Change it" job, opened its comment with words about the task ("I've written the sentence below. The task asked for nothing else…"). The rule now sits in every job's instructions: the final message is posted word for word, so it is only the answer, with nothing before or after it.
- **Fix 2, talk in a one-agent job:** the tray's ask goes to the running job, solo or team (`askTeamId`), and hides the team picker while a job runs; the window's Open resets the team being looked at; the Teams page shows the running one-agent job as a card; the talk panel names that agent.
- **Real jobs (claude-opus-5-5), 4 of 5 used:** `agents-app/spikes/clean-look-fixes/run.js`.
  - Run 1 (3 jobs): the "Change it" job's posted comment was "La mer murmure ses secrets aux rochers à chaque vague." (one line, no filler). In the one-agent job the tray's words, sent with another team picked, were routed to the job (`sent`), reached the agent and shaped its answer; no team job was given.
  - Run 2 (1 job, after the rule moved into every job): the one-agent job's posted comment was "At noon the clear sky glows a deep, endless blue." — the answer alone, ending as the tray's message asked.
  - Secret scans passed on both runs.
- **Screenshot check:** 44 pictures of all 32 windows, at 1100×760 and some at 1366×768, from the real pages with made-up data and no server. App console: no errors or warnings. It found three slips in the new look, now fixed: "Always off" had lost its lock, the undo line used an eye icon, and a chip or button that wraps had no room above and below its words. Rows now keep their switches and Rename/Remove buttons in columns, and the pop-up's text box shows whole lines.
- **Checks:** text contrast at least 4.5:1 on all 1,183 text items in the 32 windows; keyboard focus ring shown with real Tab presses; frame probe 120.1 frames a second with six agents (slowest frame 21.4 ms); 27 app suites, 347 tests; lint clean. The full test run fails only the 10 suites that fail on this Windows PC without this work too (17 tests, path and setup issues in server code).
- **Left as they were** (not part of the look): the pop-up repeats the question's title in its text and has no "can't be undone" line; Today shows two "Open this job" buttons that differ only to a screen reader; Settings shows quiet hours in the computer's 12-hour format; "Start the team" sits below the first view of Meet your agents.

### Review fixes (the six small things found on review, all fixed)

- **Comment rule:** a job's final message names the files it made or changed, in a line or two, and still has no opening about the task or the change, no account of its steps and no closing. Real job 5 of 5 (claude-opus-5-5, 7 s, through the app's own runner and wording, no server): it made `thanks.txt` and ended with only "I made thanks.txt with a two-line thank-you note to Sam:" and the note.
- **Pop-up by the clock:** the text box starts after the title (the helper moved to `TeamView.questionBody`, shared with Needs you), and a line under it says whether the change can be undone, with the warning icon when it can't; the Yes button points to it. The pop-up is 356 px tall (was 320) so the window itself does not scroll.
- **Today:** each of a day's jobs is "Open the 16:03 job"; in the list of this computer's jobs the spoken name starts with the button's words.
- **Meet your agents:** "Start the team" stays at the foot of the window while the page scrolls, like Connect's button.
- **Times:** 24 hours everywhere, as on the agreed screens. Quiet hours are a list of half hours (a saved time between them keeps its place); Today and Earlier versions show 24-hour times.
- **Apps:** "Every app is reached through AlianHub…" shows once, under the page title.
- **Checks:** 29 app suites, 360 tests; `npm run lint` 0 errors, none of its warnings in the app or its tests; the full run passes 1,346 of 1,356 suites and fails only the same 10 suites (17 tests) that fail on this Windows PC without this work; conventions 34 of 34; 44 pictures of all 32 windows again, no console errors or warnings.
