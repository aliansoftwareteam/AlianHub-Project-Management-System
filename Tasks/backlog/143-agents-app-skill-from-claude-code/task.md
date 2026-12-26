---
id: 143
title: AlianHub Agents — bring in a skill from Claude Code
status: backlog
priority: medium
depends_on: [141]
created: 2026-12-26
---

# AlianHub Agents — bring in a skill from Claude Code

On 26 December Harmit asked for this plan. Task 141 named it as a next step ("Loading a skill from a Claude Code `SKILL.md` file"). Harmit also asked for proper screens, with previews, before any code. They are in `resources/`.

## What there is today

- **Claude Code keeps each skill in a folder, as a `SKILL.md` file.**
  - It can start with a header between two `---` lines. Claude Code reads `name`, `description` and `when_to_use` from it, and settings of its own, such as `allowed-tools` and `model`.
  - The rest of the file is the instructions, in Markdown. Claude Code suggests keeping the file under 500 lines.
  - The header is optional. Without one, the name comes from the folder and the description from the first line of text.
  - Your own skills are in `C:\Users\<you>\.claude\skills\<skill>\SKILL.md`. A project keeps its skills in its own `.claude\skills\` folder, and a plugin in its `skills\` folder.
  - The same file is an open format (Agent Skills) that other agent tools read too, so a skill made for one of them can come in the same way.
- **A skill in words (task 141) has three parts:** a name (up to 80 characters), what it's for (up to 1,000) and how to do it (up to 4,000).
- **Today a person copies the three parts across by hand.**

## Goal

In the app's skill form you choose one of your Claude Code skills, and the three parts fill in from its `SKILL.md`. You check them and save as usual, so the skill lands in AlianHub's library under AlianHub's rules.

## Scope

**1. Start from Claude Code** (preview 01)

- The skill form gets a box at the top: "Have it in Claude Code? Bring in its SKILL.md: the name, what it's for and how to do it." with **Choose a Claude Code skill**.
- The box is there wherever the form opens:
  - New skill on the Skills page;
  - New skill in an agent's Edit;
  - Change on a words skill you may change.

**2. Choose a Claude Code skill** (previews 02, 06 and 07)

- It opens in place of the form, with Back.
- It lists the skills in your Claude Code folder, `C:\Users\<you>\.claude\skills\`. Each shows its name, its folder and what it's for.
- A skill whose name matches one already in AlianHub's library says "In your library".
- A folder without a `SKILL.md` is left out, and a line names it.
- **Pick a SKILL.md somewhere else…** opens Windows' file picker, for a project's or a plugin's skills, or another tool's.
- When the folder has no skills, or isn't there: "No skills here yet", with the same picker.

**3. The form, filled in** (previews 03, 04, 05, 08 and 09)

- **Name:** the file's first heading, when the instructions start with one ("# PDF processing guide"). Otherwise its `name` in words: `release-notes` becomes "Release notes". Without a header, its folder's name in words.
- **What it's for:** its `description`, and its `when_to_use` on a new line when it has one. Without a description, the first line of the instructions, as Claude Code does.
- **How to do it:** the rest of the file, as written, without that first heading.
- **A note at the top** names the file, such as `meeting-notes\SKILL.md`, and says to check the words, then save.
  - It has **Choose another**.
  - It has **Undo** when the file replaced words that were there, on Change or after typing.
- **The note also says, only when it applies:**
  - which header settings were left out, such as `allowed-tools` and `model`: they only work in Claude Code, and here an agent's own settings decide what it may do;
  - that the skill's folder has other files, named, and agents won't have them, since only `SKILL.md`'s words come in;
  - that the words use what Claude Code fills in when it runs a skill (`$ARGUMENTS`, `${CLAUDE_SKILL_DIR}` and the like) or a `` !`command` `` line: an agent sees them as written, and no command runs;
  - that only the person could start the skill in Claude Code (`disable-model-invocation`): here, agents that have it use it when the work fits;
  - that a skill with this name is already in your library: saving makes a second one, so to change that one instead, open it, choose Change and bring the file in there;
  - that the file has no header, so the name and what it's for came from its folder and its first line.
- **A part longer than its limit is never cut** (preview 04b).
  - Its reason shows at once, such as "This is 6,276 characters. Shorten it to 4,000."
  - The count says "2,276 over" instead of "0 characters left".
  - Save stays refused until it fits, as today.
- **Saving works as in task 141** (preview 10):
  - an owner's or admin's skill is on at once;
  - anyone else's waits for approval;
  - AlianHub refuses words that look like a password, key or token, with the reason next to the part.

**4. What the app reads**

- Only a `SKILL.md` you choose, and the ones in your Claude Code folder when the list opens. It reads them in the app's main process, up to 256 KB each.
- It runs nothing and copies nothing from a skill's folder. For the note, it only lists the names of the folder's other files.
- **When it can't use a file**, it says why, and nothing in the form changes (preview 07):
  - its header has no closing `---` line;
  - it is empty;
  - it is over 256 KB;
  - it isn't text, or can't be opened.

## Out of scope

- AlianHub's web. Its short editor could bring in a file the same way later.
- Several skills at once.
- The other files in a skill's folder. Only `SKILL.md`'s words come in.
- Keeping a skill in step with its file. To update it, choose Change and bring the file in again.
- Saving a skill as a `SKILL.md` for Claude Code, the other way round. It could come next.
- **Longer skills.** Claude Code reads a skill's instructions only when it uses the skill, so its files can be long. A job on the PC could do the same, with each skill as its own file in the job's folder. Then a words skill could be longer than 4,000 characters. That changes how a job is put together (task 139), so it is a task of its own.
- A project's skills, plugins' skills and other tools' skills in the list. "Pick a SKILL.md somewhere else…" reaches them.
- Dropping a file on the form.
- Push, tags, PRs. `time-tracker-app/`.

## Decisions taken

- **Only in the app.** Claude Code's skills are files on the PC, where the app runs.
- **Nothing new in AlianHub's server.** A skill brought in is a words skill like any other, sent only when you save.
- **Claude Code's own rules for reading the file.** A file without a header is fine, and `when_to_use` belongs with what it's for.
- **Keep 4,000 characters for how to do it.** Each agent's share of a job is 12,000 characters (task 139). A longer file is flagged, not cut, so nothing is lost without you seeing it.
- **No new npm package.** The app reads the few ways a header writes these lines: plain, quoted, or over several lines with `>` or `|`.
- **The screens are designed first.** The built screens must match the previews in `resources/`.
- **No real Claude jobs.**

## Previews

In `resources/`, drawn into the running app on the local demo:

- 01 New skill, start from Claude Code
- 02 Choose a Claude Code skill
- 03 Brought in, check and save
- 04 A long skill, with notes
- 04b A long skill, too long to save
- 05 Same name, and only you could start it
- 06 No Claude Code skills yet
- 07 A file it cannot use
- 08 From an agent in Edit
- 09 Change, brought in again
- 10 Saved, ready to give to agents (unchanged from task 141)

## Acceptance

- [ ] Commits: this file and its previews; the file reader with its tests; the form and the list with their tests; the docs and the pictures.
- [ ] Reader tests cover:
  - each way a header writes `name`, `description` and `when_to_use`;
  - no header, and a header with no closing line;
  - the name from the heading, from `name` and from the folder;
  - what it's for from the first line;
  - left-out settings, `disable-model-invocation`, Claude Code's fill-ins and `!` lines;
  - the folder's other files;
  - a part over its limit;
  - an empty file, a file over 256 KB and one that isn't text.
- [ ] Screen tests cover:
  - the box in all three places;
  - the list, with "In your library" and a left-out folder; no skills; the file picker;
  - the filled form with each note; Choose another; Undo;
  - Back and Cancel leaving the form as it was;
  - the reason and the "over" count for a long part;
  - a skill brought in and saved.
- [ ] A skill brought in from a `SKILL.md` saves in AlianHub and shows in its skill library on the web.
- [ ] Every new screen and state is pictured from the built app and matches its preview.
- [ ] App tests and lint pass. New strings are in the app's locale files.
- [ ] AlianHub's server and web are unchanged, so their checks don't change. Run them if anything there does.
