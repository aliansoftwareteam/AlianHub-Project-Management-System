# Progress: AlianHub Agents — bring in a skill from Claude Code

## Checklist

- [x] Harmit says OK to this plan and its previews
- [x] The file reader, with tests
- [x] The box, the list and the filled form, with tests
- [x] Pictures of the built screens, matching the previews
- [x] Docs
- [x] Pictures shown to Harmit

## Last step

Done. A skill can come in from a Claude Code `SKILL.md`, built, checked and pictured on the local demo. Nothing is pushed.

## Blockers

None.

## Log

### 2026-12-26
- Harmit: "Plan it", then "create Proper UI of all the screens and show me preview".
- Checked Claude Code's skill format in its docs and in the Agent Skills spec:
  - the header is optional;
  - `when_to_use` goes with the description;
  - the file has no size limit, only advice to stay under 500 lines.
- So many real skills will be longer than 4,000 characters. The plan flags them and keeps the limit. Longer skills are named as a task of their own.
- Drew every screen into the running app on the local demo: 11 previews in `resources/`. Preview 10 needed a real save, so a test skill, "Meeting notes", was saved in the demo and retired afterwards.
- Harmit: "Build it". Moved the task to active.
- Built the reader, `agents-app/main/helpers/claudeSkills.js`, with 29 tests (d0c75d54c).
- Built the box, the list, the filled form and its notes, with 15 screen tests (121c5cc4a).
- Harmit: "commit local only do not push the code". Every commit stays on the local branch.
- Pictured every state from the built app on the local demo, in `resources/built/`.
  - Claude Code's folder and Windows' picker pointed at scratch files. Nothing was written to a real `.claude` folder.
  - The pictures show the folder as the previews' made-up `C:\Users\sam\.claude\skills`, so no real path is in them.
- The pictures match the previews. Two wordings in 04 differ on purpose:
  - the folder's files come in name order, joined the way the app joins every list ("a, b, and c");
  - "when you start the skill" replaces "when you run the skill", because the app's words never say "run".
- Picturing found two problems, both fixed (529e02252):
  - a long folder path ran past the panel instead of wrapping;
  - a file's reason could sit below the window. The panel's bottom 8px is under the window's edge until the page scrolls. The reason now scrolls into view, clear of that edge.
- A skill brought in from `meeting-notes\SKILL.md` saved in the demo's AlianHub and showed in the web's skill library as "Words · runs on the PC" (`resources/built/web-skill-from-claude-code.png`). Each picture run saved one and retired it afterwards.
- Checks: app tests pass (45 suites, 640 tests), and app lint is clean. AlianHub's server and web are unchanged, so their checks weren't rerun.
- No new npm packages.
- Harmit: "Close task 143". Every acceptance item is met. Moved the task to `done/`.
