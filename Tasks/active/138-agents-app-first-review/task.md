---
id: 138
title: AlianHub Agents — first review: a real chat, the Inbox name, the Claude row and the lead's colour
status: active
priority: high
depends_on: [137]
created: 2026-12-23
---

# AlianHub Agents — first review: a real chat, the Inbox name, the Claude row and the lead's colour

Harmit reviewed the app on 23 December. It was signed in to a local demo AlianHub with a made-up Website team (Maya leads Ravi, Lina, Arjun and Sara). This task covers the points that need only the app. Task 139 covers agents, skills, ready-made teams and the master prompt. Task 140 covers the apps. Both also need AlianHub's server.

## Goal

The team chat reads like a chat. The app uses AlianHub's own names. The Claude row in Settings always shows where you stand and what to press. A team's lead is blue everywhere.

## Scope

**1. A chat that reads like a chat**

This covers the talk panel on the team screen, a helper's own talk, and One agent up close.

What Harmit saw when he sent "Hi", "introduce your self" and "what team can do":
- The replies came back as raw text with `**` and `-` marks.
- Replies longer than 500 characters were cut off with "…".
- Every message started a new job, so earlier messages disappeared and the team forgot them.
- The helpers listed tool names such as `projects_list`.

What changes:
- **Bubbles.** Your messages sit on the right, in a filled bubble. Each agent's messages sit on the left, with its face and name. When one agent sends several messages in a row, its face and name show once. The app's own notes are small and centred. Each message shows its time.
- **Formatted words.** These show as formatting, not as marks: bold, italics, headings, bullet and numbered lists, quotes, code, tables and links.
  - A small helper of our own turns the text into page elements. The text never goes in as HTML, so nothing in a message can run code or change the page. No new package.
  - Only web links (http and https) are links, and they open in the browser. A picture in a message shows as a link, so nothing is fetched from the web.
- **Whole replies.** A reply is never cut off. The short line under a face stays one line, without formatting marks.
- **One conversation per team.** Your messages and the team's replies stay in the panel after a job ends, and after a restart. They are kept on this computer for 30 days, like recordings. A thin line marks where each job started.
- **The team remembers.** A message sent while no job runs starts a job that is given the last turns of the conversation. Follow-ups like "make it shorter" or "and the second one?" then work.
- **Agents talk like people.** They answer in plain words, and keep it short unless you ask for more. They never name tools, ids or folders unless you ask. The lead answers small talk such as "Hi" itself, without starting the helpers.

**2. "Needs you" becomes AlianHub's Inbox**

"Needs you" shows the same records as AlianHub's Inbox, tab "Needs your approval", but only the ones filed by jobs on this computer. Yes and No use the same routes, and an answer in either place clears it in both (PRD 11.3). Only the names differ.

- The side bar and the page say "Inbox". The list's heading is "Needs your approval". When it's empty, it says "Nothing waits for your approval". All three are AlianHub's own words.
- The tray window, the pop-up, notifications and the counts say "need your approval" instead of "need you".
- The page gets a button, "Open in AlianHub". It opens the same tab in AlianHub (`#/<company>/inbox?tab=approval`), where questions from AlianHub's other agents are too.

**3. The Claude row in Settings**

What Harmit saw: once Claude was signed in, the row only said "Signed in with your own plan." It had no button and no plan name. Screen 14 shows a button.

| Where you stand | The row says | The button |
| --- | --- | --- |
| Signed in | "Signed in with your Claude Max plan." | Sign out |
| Signed out | "Not signed in. Your agents can't work until you sign in." | Sign in to Claude (the main button) |
| A plan without Claude Code | "This Claude account's plan doesn't include Claude Code." | Use another account |
| Signing in | "Finish signing in in Claude's own window." | Check again |
| Claude Code missing | "Claude Code isn't installed on this computer." | Install Claude Code |

- The plan's name comes from Claude Code itself (`claude auth status`): Pro, Max, Team or Enterprise. When it doesn't say, the row says "your own plan".
- Sign out asks first. It signs Claude Code out for this Windows user, so the question says that Claude Code in a terminal is signed out too.

**4. A team's lead is blue everywhere**

What Harmit saw: Maya leads the Website team, but she is pink in Your agents and blue on the team card. An agent now counts as a lead in every list when it leads one of your teams, not only when AlianHub marks its role.

## Out of scope

- Editing agents, skills, ready-made teams, the master prompt and how the app stays in step with AlianHub (task 139).
- The apps (task 140).
- The backup. Harmit said it's fine for now.
- Push, tags, PRs. `time-tracker-app/`.

## Decisions taken

- **The chat helper covers what Claude writes:** headings, emphasis, lists one level deep, quotes, code, tables, rules and links. Anything else shows as plain text.
- **Memory is a short summary of the conversation in the job's instructions.** The app doesn't resume Claude's own session, because each job has its own passes.
- **No real Claude jobs.** The chat is checked with Harmit's three replies from 23 December and with made-up replies. A real check happens only if Harmit asks for one.

## Acceptance

- [ ] Commits, in this order:
  - this file;
  - the chat helper and its tests;
  - the talk panel;
  - the kept conversation and the memory;
  - the Inbox's name;
  - the Claude row;
  - the lead's colour;
  - the docs.
- [ ] Harmit's three replies from 23 December show with bold words and real lists, not cut off.
- [ ] The chat helper is tested for:
  - each kind of formatting;
  - broken or mixed marks, which show as text;
  - HTML and `<script>`, which show as text;
  - a `javascript:` link, which is not a link;
  - a picture, which is never fetched;
  - a 10,000-character reply, which shows whole.
- [ ] After a restart, the team's conversation is still there. Entries older than 30 days are gone.
- [ ] A second message, sent while no job runs, gives the new job the earlier turns. Checked in the job's instructions.
- [ ] No "Needs you" is left in the app's words. "Inbox" and "Needs your approval" are used as in AlianHub.
- [ ] Every row of the Claude table is pictured.
- [ ] Maya is blue in Your agents.
- [ ] App tests and lint pass. `docs/agents-app/screens/README.md` describes the chat and the Claude row.

## Resources

- On this PC, the app's recordings of Harmit's three talks on 23 December. Only the reply texts are used, as test data.
- `docs/agents-app/screens/05 Your team at work.png` and `14 Settings.png`.
