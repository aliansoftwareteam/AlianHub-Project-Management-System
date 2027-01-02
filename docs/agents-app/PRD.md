# AlianHub Agents: PRD

AlianHub Agents is a Windows app that runs a person’s AlianHub agents on their own computer, as a team: one lead and the helpers below it. The person watches them work, talks to them, and says yes before anything is sent to a client. The work runs on the person’s own Claude plan, so AlianHub needs no AI key for it.

This document says what each part must do and how to check it. Comments in the code point to its numbers, such as F12 or 11.2. [SCREENS.md](SCREENS.md) says how each screen looks and behaves, and [SETUP.md](SETUP.md) what a server needs.

## Problem and users

Clients send one-line requests. One person turns each line into a plan, the work and a check, and starts an AI by hand every time.

AlianHub has agents today, but they run on the server with the workspace’s AI key. Using your own Claude plan is possible, but AlianHub’s own guide says the first set-up takes about 20 minutes. It needs Git, a command window and a token copied by hand (`docs-site/ai/claude-code-developer.md`).

### Who it is for

| Person | What they need | In version 1 |
| --- | --- | --- |
| Someone who runs client work | Give one line, get finished work back, stay in control | Yes |
| A colleague without technical knowledge | Set it up without a command window, and read only plain words | Yes |
| An AlianHub owner or admin | Decide who may use it, see what agents did, cut off a lost laptop | Yes, in AlianHub’s web app |
| A client or guest | Never sees a draft, a private file or an agent’s notes | Protected, not a user |

### What it will not do

- Send anything to a client by itself.
- Run another person’s work on your computer or your plan.
- Replace AlianHub’s web app. Tasks, projects and agents are still managed there.
- Measure or rank people.

## Scope

Version 1 proves one thing: a team of agents can finish office work on a normal Windows PC, safely and without technical help. Everything that needs a command line or the open web waits.

| Area | Version 1 | Later |
| --- | --- | --- |
| Computer | Windows 10 (1809 or newer) and Windows 11 | Mac, then Linux |
| AI | Claude, with the person’s own plan | ChatGPT, then Google AI and GitHub Copilot |
| What agents use | Files in one folder, AlianHub, and apps connected in AlianHub | Web browser, writing and testing code |
| What starts a job | A task given to an agent, an @mention, or a message in the app | A client email, a set time, the end of a meeting |
| Where you say yes | In the app, or in AlianHub’s Inbox |  |
| AlianHub server | Hosted and self-hosted, from the first release that supports the app |  |
| Language | English, with all text kept apart from the code | AlianHub’s other languages |

In version 1, “Web browser”, “ChatGPT”, and the email, time and meeting wake-ups show as “Later” and can’t be switched on.

## Main journeys

### First start

1. Anna downloads the app and opens it. Her team is asleep, and she wakes them up.
2. She connects AlianHub, her Claude plan and one folder. Each sign-in happens in its own official window.
3. Her agents are already there. Her own are on, shared ones are off.
4. She gives them a try-out job with sample text, so nothing real can go wrong.

### A job from start to finish

1. Sam at Acme asks for coupon codes. Anna gives the task to her team in AlianHub, or types it in the app.
2. The lead reads it and gives parts to the helpers. Anna can watch, or leave it.
3. The team has a question. A message pops up, and she answers it there or opens the full text.
4. The result is on the task, the files are in her folder, and the app shows who did what.
5. She tells them what to do better next time.

### Talking in the middle of a job

1. Anna asks “What’s everyone doing?” and gets an answer at once.
2. She tells the writer to keep it short. The app says the lead will pass it on at the next step.
3. The next version is shorter, and she can see that her words were used.

### Making a team

1. Anna writes what the team should do, in her own words.
2. The app suggests a lead and helpers. She removes one and renames another.
3. She chooses what each may do, and which apps each may use.
4. If she is not an owner or admin, the team waits for their approval. AlianHub already works this way for new agents.

### When work has to wait

1. Claude’s plan is used up until 21:00. The team rests and the app says so.
2. At 21:00 the team carries on in the same conversation, without anyone pressing a button.

### How a job moves

A job ends only as done, stopped or failed:

- Waiting (until the person's PC takes it) → Working.
- Working → Needs you (a question is open) → Working, once the person answers.
- Working → Resting (plan used up, or PC off) → Working, once it is back.
- Working → Done (result on the task), Stopped (a person pressed Stop) or Failed (with a reason in plain words).

Only a person, a finished result or a clear error ends a job. A closed laptop doesn’t.

## Requirements

Each feature has a number, F1 to F19. Each line is something the app must do and how to check it. Lines marked “Should” matter less.

### F1. The app on Windows

| ID | The app must | Proof |
| --- | --- | --- |
| 1.1 | Install from one file, for the current user, without administrator rights | A standard user installs and opens it on a clean Windows 10 and Windows 11 PC |
| 1.2 | Sign in to AlianHub through the web browser, as the time tracker does | No AlianHub password is in the app’s files or logs |
| 1.3 | Work with hosted and self-hosted AlianHub, and say plainly when a server is too old | It opens against both, and refuses an old server with the version it needs |
| 1.4 | Start with Windows, with a switch to turn that off, and run only once | After a restart it is in the tray. Opening it twice shows the same window |
| 1.5 | Update itself between jobs, never during one | An update offered in the middle of a job installs after the job |

### F2. Your computers

| ID | The app must | Proof |
| --- | --- | --- |
| 2.1 | Register this PC in AlianHub under a name the person can change | The PC is in the person’s list in AlianHub’s web app |
| 2.2 | Show in AlianHub if the PC is on | Pull the network cable: it shows as off within 2 minutes |
| 2.3 | Lose all access at once when the PC is removed in AlianHub | The next action is refused and the app goes back to sign-in within 10 seconds |
| 2.4 | Respect the workspace setting for personal accounts | With that mode switched off by an admin, no job starts and the app says who can change it |

### F3. Claude on this PC

| ID | The app must | Proof |
| --- | --- | --- |
| 3.1 | Find Claude Code, or run Anthropic’s own installer after the person agrees | It works on a PC that never had Claude Code |
| 3.2 | Open Claude’s own sign-in, and never read, store or pass on that sign-in | Check files, logs and network traffic after a sign-in |
| 3.3 | Leave all of Claude Code’s sign-in ways available, an API key too | Both ways work. This is one of [Anthropic’s conditions](https://code.claude.com/docs/en/legal-and-compliance.md) |
| 3.4 | Say plainly when the person’s plan has no Claude Code | With a free account it names the plans that work |
| 3.5 | Keep working when Claude Code updates itself | Recorded output from three versions is read correctly, and an unknown message is skipped, not a crash |
| 3.6 | Ask for an update when Claude Code is older than the version the folder’s guard was tried with | With an older version no job starts, and one button updates it |

### F4. The folder

| ID | The app must | Proof |
| --- | --- | --- |
| 4.1 | Let the person choose one folder for all agents, and a folder inside it for a team | A team that is limited to “Acme” can’t open “Northwind” |
| 4.2 | Keep every read and write inside that folder | The attack test passes: `..`, shortcuts, linked folders, network paths, other drives |
| 4.3 | Never open keys and password files, even inside the folder | `.env`, key files and password stores are refused |
| 4.4 | Keep a copy before an agent changes or replaces a file, for 30 days (Should) | The person puts the old version back with one button |

### F5. Jobs on this PC

| ID | The app must | Proof |
| --- | --- | --- |
| 5.1 | Take only jobs for agents that this person switched on here | Another person’s PC never gets the job |
| 5.2 | Start within 10 seconds when the PC is on | Measured over 100 jobs, 95 of them in time |
| 5.3 | Use a separate pass for each agent in a job, with its own actions, projects and apps | A pass used for another project, another action or after the job is refused |
| 5.4 | Never do the same job twice | Kill the app in the middle of a job and start it again: one result, one comment |
| 5.5 | Keep jobs alive when the AlianHub server restarts | Restart the server during a job: the job goes on |
| 5.6 | Show the cost as “your own plan” and leave the workspace budget alone | A workspace with no AI key and no budget can still run the job |
| 5.7 | Run one job at a time on this PC, with at most three helpers at once, which the person can change from 1 to 5 | A second job waits and says so |
| 5.8 | Take work for an agent from its owner only | A task or an @mention from someone else starts nothing on this PC |

### F6. Your agents appear

| ID | The app must | Proof |
| --- | --- | --- |
| 6.1 | Show every agent set to “Runs on my computer” that the person may use | Make one in AlianHub: it appears within 10 seconds, without a restart |
| 6.2 | Switch the person’s own agents on, and keep shared ones off until they say yes | A newly shared agent shows as off and starts nothing |
| 6.3 | Hold back an agent that is paused, deleted or not approved, and say why | Each case shows its own reason |
| 6.4 | Keep the on and off switch for this PC only | The same agent on a second PC keeps its own setting |

### F7. Teams

| ID | The app must | Proof |
| --- | --- | --- |
| 7.1 | Let a person put a lead of their own and one to five helpers in a team, and use an agent in more than one team | A writer works in two teams, one job at a time. A shared agent can help in a team, but not lead it |
| 7.2 | Suggest a lead and helpers from the person’s own words, and save nothing until they agree | Close the window before saving: AlianHub has no new agents |
| 7.3 | Start new agents at the most careful level | A new agent asks before its first change |
| 7.4 | Show “Waiting for an admin” when the workspace has to approve the new agents | A member’s team starts only after approval |
| 7.5 | Give each helper only its own rights, even when the lead has more | A helper without task rights can’t change a task for the lead |

### F8. Your team at work

| ID | The app must | Proof |
| --- | --- | --- |
| 8.1 | Show each agent with a face, a name and one line about what it does now | A tester names every agent’s work from the screen alone |
| 8.2 | Move only when Claude reports a step, within half a second | Play back a recorded job next to the screen |
| 8.3 | Say “Taking longer than usual” and stop moving after 3 minutes without a report | Hold back the reports in a test |
| 8.4 | Show the same states without movement when Windows has animations off | All states can be told apart in still pictures |
| 8.5 | Keep working when the window is closed | Close the window in the middle of a job: the result still arrives |

### F9. One agent up close

| ID | The app must | Proof |
| --- | --- | --- |
| 9.1 | Show the text as it is written, what the agent has opened, and its steps so far | It matches the recorded job |
| 9.2 | Stop this agent alone, and let the lead decide how to go on (Should) | The lead gives the part to another helper or asks the person |

### F10. Talking to the team

| ID | The app must | Proof |
| --- | --- | --- |
| 10.1 | Take a message to the lead at any time and answer it | Send one in the middle of a job |
| 10.2 | Give a free helper its own conversation with the person | The helper answers as itself, with its own rights |
| 10.3 | Pass a message for a busy helper through the lead, and say so at once | The next result uses the message |
| 10.4 | Answer “What’s everyone doing?” and “Pause” itself, without using the plan | It works while the plan is used up |
| 10.5 | Show the same conversation in AlianHub’s chat with that agent, to this person only (Should) | An admin can’t open it |

### F11. What needs you

| ID | The app must | Proof |
| --- | --- | --- |
| 11.1 | Show one question at a time, with the full text, who asks and where it goes | Nothing is cut off, also in long texts |
| 11.2 | Offer yes, change it, and no. After “change it”, show the new version as a new question | The old version can’t be approved any more |
| 11.3 | Keep the app and AlianHub’s Inbox the same | Answer in one: it disappears from the other |
| 11.4 | Never take silence as a yes | A question is still open after a week |
| 11.5 | Always ask before a comment on a task that a guest can read | Also when comments are set to “By itself” |
| 11.6 | Say before the yes if it can be undone | AlianHub changes say yes. Connected apps say no |

### F12. What an agent may do

| ID | The app must | Proof |
| --- | --- | --- |
| 12.1 | Offer “By itself”, “Ask me” and “Never” for each kind of action | Each choice is followed in a test job |
| 12.2 | Show “Always off” for what the person can’t do in AlianHub | Remove a right in AlianHub: the row changes |
| 12.3 | Let the server decide, so a changed app gets no extra rights | Send forbidden actions straight to the server: all refused |
| 12.4 | Use a new choice from the next action on | Change it in the middle of a job |
| 12.5 | Set everything to “Ask me” with one button | All changeable rows move |

### F13. Stop, pause and carry on

| ID | The app must | Proof |
| --- | --- | --- |
| 13.1 | Pause everyone within 2 seconds, from the window and from the tray | Measured with three helpers at work |
| 13.2 | Carry on in the same conversation | The team still knows what was said before |
| 13.3 | Keep finished files after a stop, and say what was and wasn’t done | Stop halfway and compare the folder with the message |
| 13.4 | Stop when agents are paused for the project or the workspace in AlianHub | An admin pauses: the PC stops too |
| 13.5 | Leave no program running after a stop or an exit | Task Manager shows none |

### F14. When work has to wait

| ID | The app must | Proof |
| --- | --- | --- |
| 14.1 | Say when the plan is back, and carry on by itself then | A used-up plan in a test job |
| 14.2 | Tell apart: no internet, PC was asleep, signed out, server down | Each has its own text and one button |
| 14.3 | End a job that can’t go on as failed, with a reason in plain words | No raw error text from Claude Code on the screen |

### F15. Results, today and teaching

| ID | The app must | Proof |
| --- | --- | --- |
| 15.1 | Show what was made, where it is, and which agent did what | Every file and task in the list opens |
| 15.2 | Put the result on the task as a comment. Files stay on the PC unless the person shares them | No file is uploaded in a test job |
| 15.3 | Play a finished job again without using the plan | It works without internet |
| 15.4 | Save a lesson as a rule for that project, which the person can read and delete | The next job follows it. After deleting, it doesn’t |
| 15.5 | Show the last 7 days for each agent | The bars match AlianHub’s own list of jobs |

### F16. Small windows

| ID | The app must | Proof |
| --- | --- | --- |
| 16.1 | Show who is working, the open questions and a pause button next to the clock | One click from the Windows taskbar |
| 16.2 | Open the ask window with a shortcut the person can change | When another program uses the shortcut, the app says so |
| 16.3 | Show a message when the team needs a yes, with the same three answers | Answering there closes the question everywhere |
| 16.4 | Stay silent in quiet hours, and hide client text on the lock screen | Lock the PC and send a question |

### F17. First start and settings

| ID | The app must | Proof |
| --- | --- | --- |
| 17.1 | Lead the person through three connections, and remember how far they got | Close it after step 2: it opens at step 3 |
| 17.2 | Offer a try-out job with sample text | It touches no real task or client |
| 17.3 | Have settings for the AI plan, start, sleep, tray, sounds and folder | Each works and survives a restart |
| 17.4 | Say in plain words what leaves this PC | It matches what a network check shows |
| 17.5 | Show what wakes the team, with emails, set times and meetings marked “Later” | The later ways can’t be switched on |

### F18. Apps they can use

| ID | The app must | Proof |
| --- | --- | --- |
| 18.1 | Show the apps connected in AlianHub, and which agents may use each | It matches the agent’s page in AlianHub |
| 18.2 | Switch an app on or off for one agent | The change is in AlianHub, and the next action follows it |
| 18.3 | Reach every connected app through the AlianHub server | No Google or Slack sign-in is on the PC |

### F19. Records and support

| ID | The app must | Proof |
| --- | --- | --- |
| 19.1 | Record each action in AlianHub with the agent, the person and the PC | An admin finds one action in under a minute |
| 19.2 | Make a support file without client text or passes, and show it before it is sent | Search the file for sample client words |
| 19.3 | Delete local records after 30 days, or at sign-out when the person asks | The folder is empty afterwards |

## Edge cases

The rule behind all of them: stop safely, say what happened, lose nothing.

| What happens | What the app does |
| --- | --- |
| The same person is signed in on two PCs | The job goes to the PC where the agent is on. If both are, the first one takes it and the other leaves it alone |
| The PC goes off during a job | The job rests. It doesn’t move to another PC, because the files are here. After 24 hours the person gets a message in AlianHub |
| The task is changed or closed during a job | The team goes on with the task as the lead read it, and the result still becomes a comment on the task |
| The agent’s rights shrink during a job | The next action is refused, and the lead finishes without it or asks |
| Two teams need the same file | The second one waits, because a PC does one job at a time |
| The folder is moved or renamed | The job rests, and the app asks for the folder |
| The folder is in OneDrive or Google Drive | It is allowed, with a warning that files also go to that service |
| An email or a file contains orders for the agent | It is treated as text, not as an order. After an email, a guest’s comment or a connected app was read, changes that were “By itself” become “Ask me”. Files in the folder count as the person’s own |
| A helper fails or repeats itself | After two failed tries the lead goes on without it and says so in the result |
| The lead’s conversation gets very long | Claude Code shortens it by itself. The task and the open questions stay in AlianHub |
| The person signs out of AlianHub during a job | The job stops. Files stay, and the passes end |
| The person leaves the company | Removing them in AlianHub ends access on every PC of theirs |
| Antivirus blocks Claude Code | The job ends as failed, and says that Claude Code couldn’t be started on this computer |
| The PC’s clock is wrong | When a job started and ended comes from the server, not the PC |

## Security, privacy and quality

Claude Code has [no sandbox on native Windows](https://code.claude.com/docs/en/setup.md), so version 1 gives agents no command line and no web access. That one choice removes most of the danger.

### Security and privacy rules

- **Rights are checked on the server.** The app can make them smaller, never bigger.
- **Passes live only in memory.** They are never written to a file, a log or a command line.
- **The AlianHub sign-in is encrypted** with Windows’ own protection for the signed-in user.
- **The app opens no port.** It connects out to AlianHub and to its update feed. When the person presses Install, Anthropic’s own installer comes from claude.ai. Claude Code makes its own connection to Anthropic.
- **What an agent reads goes to Anthropic.** The settings say so, with everything else that leaves the PC.
- **Live steps stay on the PC.** AlianHub gets the state, the questions, the actions, the result, and what the person and the agents write to each other.
- **Updates are signed.** The app refuses one that isn’t.

### Quality

These numbers are targets.

| What | Target |
| --- | --- |
| The window opens | Under 2 seconds |
| Click to visible answer | Under 150 ms, AlianHub’s own budget |
| Live view | 50 frames a second with six agents, on a laptop without a graphics card |
| At rest in the tray | Under 1% processor and under 250 MB memory |
| One AlianHub server | 500 PCs connected at once, without slowing the web app |
| Crash | No job lost. The app is back within 10 seconds |
| Accessibility | WCAG 2.2 level AA, as for the AlianHub web app. Every control works with the keyboard |
| Text | No technical words on any screen: no “token”, “CLI”, “MCP” or “run” |

## Technical design

The app is an Electron app next to the time tracker, in the same repository. It starts Claude Code as a separate program and reads its output. Every change in AlianHub or a connected app goes through the server, which checks the pass.

Rights stay on the server, the work stays on the PC:

- **On the person's PC:** the app (window, tray, messages; takes jobs, starts and stops Claude; turns each step into a face and a line), Claude Code unchanged (one lead and its helpers in one conversation, signed in by the person), and the chosen folder (the only files agents can open).
- **On the AlianHub server:** jobs and teams, questions and answers, connected apps, rights and passes.
- **What travels:** the app sends states and results to the server and gets jobs and answers back. The app starts Claude Code and sends it messages; Claude Code reports live steps to the app. Claude Code sends each AlianHub or connected-app action to the server, which checks the pass. Claude Code talks to Anthropic on the person's own plan.

### How the app starts Claude

```
claude -p --input-format stream-json --output-format stream-json --verbose
  --forward-subagent-text --setting-sources ""
  --agents <the team's helpers>
  --append-system-prompt-file <the master rules, and what the agent is for>
  --mcp-config <AlianHub, with the lead's pass> --strict-mcp-config
  --tools Read,Glob,Grep,Edit,Write,Agent
  --permission-mode dontAsk
  --settings <the folder's rules>
```

- The input stays open during a job, so a message from the person can go to the lead.
- `--resume <conversation>` carries on after a pause or a restart.
- Each helper gets its own connection to AlianHub with its own pass. A pass is in the job's environment, never on the command line.
- `--setting-sources ""` keeps this PC's own Claude Code settings and `CLAUDE.md` files out of a job, so nothing comes before the workspace's master rules.

### From Claude’s steps to the screen

Each message names the agent it belongs to, through [`parent_tool_use_id`](https://code.claude.com/docs/en/headless.md#follow-subagent-messages).

| What Claude reports | The face shows | Line on the screen |
| --- | --- | --- |
| `Read` | Reading | “Reading” and the file’s name |
| `Glob`, `Grep`, an AlianHub search | Searching | “Looking for” and what |
| `Write`, `Edit` | Writing | “Writing” and the file’s name |
| `Agent` starts | The lead talks, the helper wakes up | The helper’s job in a few words |
| `Agent` ends | Done | “Done” |
| A change waits for a yes | Asking you | “Waiting for your approval” |
| Usage limit | Asleep | “Back at” and the time |
| Anything unknown | No change | Written to the app’s log only |
