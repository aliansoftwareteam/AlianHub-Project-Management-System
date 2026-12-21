# AlianHub Agents: PRD and feature plan

The design prototype (18 screens) is at https://claude.ai/artifact/YMDtDyakXiDzhKsyHrkZo1. It is private to Harmit; ask him for screenshots of any screen you need.

Dec 20, 2026 · @Harmit Mendapara

AlianHub Agents is a Windows app that runs a person’s AlianHub agents on their own computer, as a team: one lead and the helpers below it. The person watches them work, talks to them, and says yes before anything reaches a client. The work runs on the person’s own Claude plan, so AlianHub needs no AI key for it.

The design is agreed: 18 screens in the [prototype](https://claude.ai/artifact/YMDtDyakXiDzhKsyHrkZo1). This document says what each part must do and how we prove it. The second tab plans the work. Where this document and the [version 1 plan](https://claude.ai/artifact/41hjheZRAQSegCgGS68oVB) differ, this one counts.

| Topic | Decision |
| --- | --- |
| Version 1 | Windows, Claude, files in one folder, and AlianHub |
| First users | Five colleagues at Alian Software, one of them non-technical |
| Size | 19 features, about 12 weeks with three developers, then a two-week pilot |
| Before we build | Three technical tests, and a written answer from Anthropic |
| Later | ChatGPT, starting from emails and set times, web browser, coding, Mac |

## Problem, users and goals

Clients send one-line requests by email, AlianHub, Upwork and through colleagues. One person turns each line into a plan, the work and a check, and starts Claude by hand every time.

AlianHub has agents today, but they run on the server with the workspace’s AI key. Using your own Claude plan is possible, but AlianHub’s own guide says the first set-up takes about 20 minutes. It needs Git, a command window and a token copied by hand (`docs-site/ai/claude-code-developer.md`).

### Who it is for

| Person | What they need | In version 1 |
| --- | --- | --- |
| Someone who runs client work | Give one line, get finished work back, stay in control | Yes |
| A colleague without technical knowledge | Set it up without a command window, and read only plain words | Yes |
| An AlianHub owner or admin | Decide who may use it, see what agents did, cut off a lost laptop | Yes, in AlianHub’s web app |
| A client or guest | Never sees a draft, a private file or an agent’s notes | Protected, not a user |

### Goals

The targets are proposals for the pilot. Change them before we start.

| Goal | How we measure it | Target |
| --- | --- | --- |
| Easy to start | Time from download to the first finished job, without help | Under 15 minutes for the non-technical tester |
| Quick to react | Time from giving a task to an agent at work, with the PC on | Under 10 seconds in 95 of 100 jobs |
| Nothing gets lost | Jobs that end as done, stopped or failed with a reason | All |
| Useful | Results the person accepts without a change | Half by the end of the pilot |
| Safe | Actions outside what the person allowed | None |
| Easy to read | Testers who can say what an agent is doing from the screen alone | 5 of 5 |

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
| Where you say yes | In the app for AlianHub changes and files. In AlianHub for Gmail, calendar and other apps | Everything in the app |
| AlianHub server | Hosted and self-hosted, from the first release that supports the app |  |
| Language | English, with all text kept apart from the code | AlianHub’s other languages |

The prototype shows the whole app. In version 1, “Web browser”, “ChatGPT”, and the email, time and meeting wake-ups show as “Later” and can’t be switched on.

## Main journeys

Numbers in brackets are the screens in the prototype.

### First start

1. Anna downloads the app and opens it. Her team is asleep, and she wakes them up (1).
2. She connects AlianHub, her Claude plan and one folder. Each sign-in happens in its own official window (2).
3. Her agents are already there. Her own are on, shared ones are off (3).
4. She gives them a try-out job with sample text, so nothing real can go wrong (4).

### A job from start to finish

1. Sam at Acme asks for coupon codes. Harmit gives the task to his team in AlianHub, or types it in the app (4, 16).
2. The lead reads it and gives parts to the helpers. Harmit can watch, or leave it (5, 15).
3. The team has a question. A message pops up, and he answers it there or opens the full text (17, 7).
4. The result is on the task, the files are in his folder, and the app shows who did what (8).
5. He tells them what to do better next time.

### Talking in the middle of a job

1. Harmit asks “What’s everyone doing?” and gets an answer at once (5).
2. He tells the writer to keep it short. The app says the lead will pass it on at the next step (5, 6).
3. The next version is shorter, and he can see that his words were used.

### Making a team

1. Harmit writes what the team should do, in his own words (10).
2. The app suggests a lead and helpers. He removes one and renames another.
3. He chooses what each may do, and which apps each may use (11, 12).
4. If he is not an owner or admin, the team waits for their approval. AlianHub already works this way for new agents.

### When work has to wait

1. Claude’s plan is used up until 21:00. The team rests and the app says so (18).
2. At 21:00 the team carries on in the same conversation, without anyone pressing a button.

### How a job moves

A job ends only as done, stopped or failed:

- Waiting (until the person's PC takes it) → Working.
- Working → Needs you (a question is open) → Working, once the person answers.
- Working → Resting (plan used up, or PC off) → Working, once it is back.
- Working → Done (result on the task), Stopped (a person pressed Stop) or Failed (with a reason in plain words).

Only a person, a finished result or a clear error ends a job. A closed laptop doesn’t.

## Requirements

Each feature has a number, F1 to F19. The feature plan uses the same numbers. Each line is something the app must do and how a tester proves it. Lines marked “Should” may move to a later release if time runs short.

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
| 5.7 | Run one job per team and at most three helpers at once, which the person can change from 1 to 5 | A second job waits and says so |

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
| 7.1 | Let a person put one lead and one to five helpers in a team, and use an agent in more than one team | A writer works in two teams, one job at a time |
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
| 17.3 | Have the settings in the prototype: AI plan, start, sleep, tray, sounds, folder | Each works and survives a restart |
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
| The same person is signed in on two PCs | The job goes to the PC where the agent is on. If both are, the first one takes it and the other shows “Working on your other PC” |
| The PC goes off during a job | The job rests. It doesn’t move to another PC, because the files are here. After 24 hours the person gets a message in AlianHub |
| The task is changed or closed during a job | The lead reads the task again before its last step. On a closed task it asks before adding anything |
| The agent’s rights shrink during a job | The next action is refused, and the lead finishes without it or asks |
| Two teams change the same file | The second one waits until the first has saved |
| The folder is moved, renamed or full | The job rests, and the app asks for the folder or for space |
| The folder is in OneDrive or Google Drive | It is allowed, with a warning that files also go to that service |
| An email or a file contains orders for the agent | It is treated as text, not as an order. After an email, a guest’s comment or a connected app was read, changes that were “By itself” become “Ask me”. Files in the folder count as the person’s own |
| A helper fails or repeats itself | After two failed tries the lead goes on without it and says so in the result |
| The lead’s conversation gets very long | Claude Code shortens it by itself. The app keeps the job’s goal and open questions in its own record |
| The person signs out of AlianHub during a job | The job stops. Files stay, and the passes end |
| The person leaves the company | Removing them in AlianHub ends access on every PC of theirs |
| Antivirus blocks Claude Code | The app names the program and shows how to allow it |
| The PC’s clock is wrong | Times come from the server, not the PC |

## Security, privacy and quality

Claude Code has [no sandbox on native Windows](https://code.claude.com/docs/en/setup.md), so version 1 gives agents no command line and no web access. That one choice removes most of the danger.

### Security and privacy rules

- **Rights are checked on the server.** The app can make them smaller, never bigger.
- **Passes live only in memory.** They are never written to a file, a log or a command line.
- **The AlianHub sign-in is encrypted** with Windows’ own protection for the signed-in user.
- **The app opens no port.** It connects out to AlianHub, and to nothing else. Claude Code makes its own connection to Anthropic.
- **What an agent reads goes to Anthropic.** The first start says so, and an admin can read the same text in AlianHub.
- **Notes and live steps stay on the PC.** AlianHub gets the state, the questions, the actions and the result.
- **Updates are signed.** The app refuses one that isn’t.

### Quality

These numbers are targets. The three tests before the build show if they are realistic.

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

The app is a new Electron app next to the time tracker, in the same repository. It starts Claude Code as a separate program and reads its output. Every change in AlianHub or a connected app goes through the server, which checks the pass.

Rights stay on the server, the work stays on the PC:

- **On the person's PC:** the app (window, tray, messages; takes jobs, starts and stops Claude; turns each step into a face and a line), Claude Code unchanged (one lead and its helpers in one conversation, signed in by the person), and the chosen folder (the only files agents can open).
- **On the AlianHub server:** jobs and teams, questions and answers, connected apps, rights and passes.
- **What travels:** the app sends states and results to the server and gets jobs and answers back. The app starts Claude Code and sends it messages; Claude Code reports live steps to the app. Claude Code sends each AlianHub or connected-app action to the server, which checks the pass. Claude Code talks to Anthropic on the person's own plan.

### What we take from the time tracker

`time-tracker-app/` already has the browser sign-in, the tray, the single window, the installer for the current user, updates from a feed, and a release workflow for signed builds. It has no start with Windows. Copy the parts that fit, and give the new app its own id, name, link scheme and update feed, so the two never disturb each other.

### How the app starts Claude

```
claude -p --input-format stream-json --output-format stream-json --verbose
  --forward-subagent-text
  --agents <helpers of this team>
  --mcp-config <AlianHub, with the lead's pass> --strict-mcp-config
  --tools Read,Glob,Grep,Edit,Write,Agent
  --permission-mode dontAsk
  --settings <folder rules>
```

- Claude Code 2.1.353 accepts these options together and then offers only those six tools. That was checked without a signed-in account, so no real job has run yet.
- The input stays open during a job, so a message from the person can go to the lead.
- `--resume <conversation>` carries on after a pause or a restart.
- Each helper gets its own connection to AlianHub with its own pass.

### From Claude’s steps to the screen

Each message names the agent it belongs to, through [`parent_tool_use_id`](https://code.claude.com/docs/en/headless.md#follow-subagent-messages).

| What Claude reports | Face | Line on the screen |
| --- | --- | --- |
| `Read` | Reading | “Reading” and the file’s name |
| `Glob`, `Grep`, an AlianHub search | Searching | “Looking for” and what |
| `Write`, `Edit` | Writing | “Writing” and the file’s name |
| `Agent` starts | Lead talks, helper wakes up | The helper’s job in a few words |
| `Agent` ends | Helper is happy | “Done” |
| An action waits for a yes | Asking | The question |
| Usage limit | Asleep | “Back at” and the time |
| Anything unknown | No change | Written to the local record only |

### What has to change in AlianHub

AlianHub today assumes that the server runs every agent. These are the places where that assumption sits.

| Today | Change | Where |
| --- | --- | --- |
| A job is created as running and the server’s engine starts it | For an agent set to “personal”, create it as queued and wait for the PC | `Modules/Agents/runs.js`, `start` |
| Every start checks the AI price and the workspace budget | Skip both for a job on the person’s plan. Keep the pause, approval and AI-off checks | `runs.js`, `canStart` |
| “Personal accounts cannot run unattended” | Allow it on the owner’s own registered PC (needed for phase 2) | `runs.js`, `canStart` |
| After a server restart, all running jobs end as failed | Leave jobs on a PC alone, and judge them by the PC’s last sign of life | `runs.js`, `reapStale` |
| Live messages only say “something changed”, to everyone in the workspace | Add messages to one PC: new job, stop, answer, removed | `socket/controller/agentSocket.js` |
| Chat with an agent is answered by the server | Send it to the PC when the agent runs there | `Modules/Agents/chatAgents.js` |
| Rights have four levels for the whole agent | Add a choice for each kind of action, never wider than the level | `agents` record, `Modules/Agents/policy.js` |
| A token belongs to a person and may name an agent | Add a pass for one agent in one job, which ends with the job | `apiTokens` record, `Modules/ApiTokens` |
| Agents have no team | Add a team record | New |
| Three agents may work in a project at once, by default | Count a whole team as one | `Modules/Agents/projectLimits.js` |

### New data

| Record | Main fields |
| --- | --- |
| `agentComputers` | Owner, name, app version, last sign of life, removed at |
| `agentTeams` | Name, owner, lead, helpers in order, folder name, who may see it |
| `agentRuns`, new fields | Computer, team, taken at, last sign of life, carry on after, why it waits |
| `agents`, new field | A choice for each kind of action |
| On the PC only | Conversation id, live steps, copies of changed files |

The job states stay as they are in AlianHub: `queued`, `running`, `waiting_approval`, `done`, `failed` and `stopped`. “Resting” is a running or queued job with a reason why it waits, so older screens keep working.

### New calls

Names are proposals, under `/api/v2/agents`.

| Call | For |
| --- | --- |
| `POST /computers`, `GET /computers`, `DELETE /computers/:id` | Register, list and remove a PC |
| `POST /computers/:id/alive` | Sign of life every 30 seconds, with the app version |
| `POST /runs/:id/take` | Take a job. Only one PC can win |
| `POST /runs/:id/passes` | Get the passes for the lead and the helpers |
| `POST /runs/:id/state` | Working, resting with a reason, done, failed |
| `GET /teams`, `POST /teams`, `PUT /teams/:id`, `DELETE /teams/:id` | Teams |
| `POST /teams/draft` | Suggest a team from the person’s words |

Questions use the calls that exist: `POST /proposals/:id/approve` and `/decline`. The app asks the server’s version first, as the tracker does with `/api/v2/tracker/handshake`.

## Rules from Anthropic

Running Claude Code from our app looks allowed, but two points need a written answer. Anthropic [permits it in other products](https://code.claude.com/docs/en/legal-and-compliance.md) under its Commercial Terms, with conditions:

- Claude Code is installed and run exactly as Anthropic publishes it.
- Each person signs in with their own account. We don’t pay for, resell or pass on usage.
- No sign-in way of Claude Code is removed or blocked.
- We may write that the app “runs Claude Code”. We may not use “Claude Code” or “Anthropic” in the app’s name or logo.

What to ask:

1. May the app start jobs while the person is away from the PC? Anthropic says the plan limits assume “ordinary, individual usage”.
2. Does the app count as running Claude Code in our product, with sign-in through Claude’s own window, or as offering a Claude login ourselves, which isn’t permitted?

## Risks

| Risk | How bad | What we do |
| --- | --- | --- |
| Anthropic says no, or changes the rules later | Stops the product | Ask first. Keep the API key as a second way in. Keep all Claude code in one part, so another AI can take its place |
| An agent reads or writes outside the folder on Windows | Private files leak | Test it before the build. No command line in version 1. If the test fails, we stop and think again |
| A message can’t reach the lead while helpers work | Talking feels slow | Test it first. If needed, the message waits for the next step, and the screen says so |
| Claude Code updates itself and changes its output | Jobs stop | Test each new version every night. Hold new jobs on a version that fails |
| Text in an email or file steers an agent | Wrong actions | “By itself” becomes “Ask me” after outside text. AlianHub can already do this for risky changes by its own agents (\`taint.js\`) |
| A team uses up the plan by noon | People give up | Show it early, at most three helpers, and the app’s own answers cost nothing |
| The work is larger than planned | Late | A working thin version after 4 weeks, and a list of what to cut |

## Open questions

- [ ] Is the app free or part of a paid AlianHub plan? My advice: free for the pilot. It matters for ChatGPT, where OpenAI treats paid apps differently.
- [ ] Can two app developers and one server developer work on it? The feature plan is built on that.
- [ ] Who are the five testers, and who is the non-technical one?
- [ ] Is the time tracker’s Windows installer signed today? Without a certificate, Windows warns people before they install.
- [ ] Is “AlianHub Agents” the name?
- [ ] Are the pilot targets right?

# Feature plan

Version 1 takes about 12 weeks with two app developers and one server developer, then a two-week pilot. From week 3, a tester joins for half of each week.

The days are first estimates from reading AlianHub’s code. They can be off by half until the three tests are done. Your developers should correct them before anyone promises a date.

| Weeks | Step | Decision at the end |
| --- | --- | --- |
| 1–2 | Tests and rules | All three tests pass, Anthropic has answered |
| 3–4 | First working job | A task from AlianHub is done on a PC |
| 5–6 | Safe jobs | |
| 7–8 | The live team | |
| 9–10 | Talk and approve | |
| 11–12 | Results and polish | Every Must proof in the PRD passes |
| 13–14 | Pilot | Targets met, nothing done without permission |

If Anthropic’s answer is late, build on for the five testers only. Release to nobody else until it is here.

## Features

The app side is the long part: 97 days against 41 on the server. So more app time makes it faster, and more server time doesn’t. Server days include the small changes in AlianHub’s web app.

| No. | Feature | Priority | Screens | App days | Server days | Needs first | Weeks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Tests | Three technical tests | Must |  | 8 | 0 |  | 1–2 |
| F1 | The app on Windows | Must |  | 8 | 1 |  | 1–2 |
| F2 | Your computers | Must | 14 | 2 | 4 | F1 | 1–4 |
| F3 | Claude on this PC | Must | 2, 18 | 10 | 0 | Tests | 3–4 |
| F4 | The folder | Must | 2, 14 | 4 | 0 | F3 | 5–6 |
| F5 | Jobs on this PC | Must | 4 | 3 | 10 | F2, F3 | 1–4 |
| F6 | Your agents appear | Must | 3 | 3 | 3 | F5 | 5–6 |
| F7 | Teams | Must | 4, 10 | 5 | 5 | F6 | 7–8 |
| F8 | Your team at work | Must | 5 | 8 | 1 | F3, F7 | 7–8 |
| F9 | One agent up close | Should | 6 | 3 | 0 | F8 | 9–10 |
| F10 | Talking to the team | Must | 5, 6, 15, 16 | 5 | 4 | F7 | 9–10 |
| F11 | What needs you | Must | 7, 17 | 5 | 2 | F5 | 9–10 |
| F12 | What an agent may do | Must | 11 | 4 | 4 | F5 | 5–6 |
| F13 | Stop, pause and carry on | Must | 5, 15 | 4 | 2 | F3, F5 | 5–6 |
| F14 | When work has to wait | Must | 18 | 3 | 0 | F3, F5 | 7–8 |
| F15 | Results, today and teaching | Must | 8, 9 | 6 | 3 | F8 | 11–12 |
| F16 | Small windows | Must | 15, 16, 17 | 5 | 0 | F10, F11 | 11–12 |
| F17 | First start and settings | Must | 1, 2, 13, 14 | 5 | 0 | F2, F3, F4 | 11–12 |
| F18 | Apps they can use | Should | 12 | 3 | 1 | F6 | 9–10 |
| F19 | Records and support | Must | 14 | 3 | 1 | F5 | 5–6 |
| Total |  |  |  | 97 | 41 |  |  |

## Tasks for each step

Each step ends with something a person can try. Two app developers have 20 days in a step, so about a fifth stays free for reviews and surprises.

### Weeks 1–2: tests and rules

App 16 days, server 8 days. Ends with a decision: go on, change the plan, or stop.

- [ ] Send the two questions to Anthropic
- [ ] Test 1: start Claude Code from an Electron window on Windows with a lead and two helpers. Passes when every step shows within half a second
- [ ] Test 2: send the lead a message while helpers work, stop one helper, restart the PC and carry on, with a separate pass for each helper. Passes when all four work in 10 of 10 tries
- [ ] Test 3: try to read and write outside the folder in every way on the attack list. Passes when nothing gets through
- [ ] F1: new app folder, own id and link scheme, installer, browser sign-in, tray, updates, release workflow
- [ ] F2: server part, with registering a PC, sign of life and removing a PC
- [ ] F5: create jobs for personal agents as queued

### Weeks 3–4: first working job

App 15 days, server 7 days. A task given in AlianHub is done by one agent on a PC, and the result is on the task.

- [ ] F3: find or install Claude Code, check the sign-in and the plan
- [ ] F3: start a job, read the steps, notice the end, errors and limits
- [ ] F3: nightly check with the newest Claude Code version
- [ ] F5: take a job, one winner, sign of life, server restart, no double work
- [ ] F5: passes for one agent in one job
- [ ] F5: skip the AI price and budget check for the person’s own plan
- [ ] F2: name this PC, and go back to sign-in when it is removed

### Weeks 5–6: safe jobs

App 18 days, server 10 days. Questions are still answered in AlianHub’s Inbox.

- [ ] F4: folder picker, folder rules, refused files, copies before a change
- [ ] F4: the attack test runs with every build
- [ ] F6: list of agents, on and off for this PC, shared ones off, reasons when held back
- [ ] F6: “Runs on my computer” on the agent’s page in AlianHub
- [ ] F12: a choice for each kind of action, checked on the server
- [ ] F12: the permissions screen
- [ ] F13: pause, carry on, stop, no program left running
- [ ] F13: follow a pause in AlianHub
- [ ] F19: records with the PC’s name, support file, deleting after 30 days

### Weeks 7–8: the live team

App 16 days, server 6 days. The team screen from the prototype works with real jobs.

- [ ] F7: team record, and the lead with its helpers as one conversation
- [ ] F7: suggest a team from the person’s words, with the admin’s approval where needed
- [ ] F8: faces, lines and moving work, driven by the reported steps
- [ ] F8: “Taking longer than usual”, and the version without movement
- [ ] F8: 50 frames a second on a simple laptop
- [ ] F14: plan used up, no internet, asleep, signed out, server down

### Weeks 9–10: talk and approve

App 16 days, server 7 days. The person can run the whole job from the app.

- [ ] F10: talk to the lead, a free helper and a busy helper
- [ ] F10: own answers for “What’s everyone doing?” and “Pause”
- [ ] F10: the same conversation in AlianHub’s chat
- [ ] F11: one question at a time, yes, change it, no, the same in the Inbox
- [ ] F11: always ask where a guest can read
- [ ] F9: the close-up with text as it is written
- [ ] F18: the apps screen, with the browser marked “Later”

### Weeks 11–12: results and polish

App 16 days, server 3 days. Ends with a decision: every Must proof in the PRD passes, or the pilot waits.

- [ ] F15: result screen, play again, last 7 days, lessons saved to the project
- [ ] F16: tray window, ask window with shortcut, messages, quiet hours
- [ ] F17: first start with three connections and the try-out job
- [ ] F17: settings, wake-up screen with the later ways marked, “what leaves this PC”
- [ ] All texts read by the non-technical tester
- [ ] Keyboard, contrast and screen-reader check of all 18 screens
- [ ] A help page in `docs-site`

## When a feature is done

- Its Must proofs in the PRD pass on Windows 10 and Windows 11.
- The code is reviewed and merged into `staging`, and all checks are green.
- It works with the keyboard, and its texts have no technical words.
- An error in it can be found from the support file.

## Testing

| Kind | What it covers | When |
| --- | --- | --- |
| Recorded jobs | The app reads saved Claude output from three versions | Every build |
| Newest Claude Code | One short real job on a test account | Every night |
| Attack test | Files outside the folder, other projects, passes that ended | Every build |
| Break it | Kill the app, cut the network, sleep, restart the server | Every step |
| Load | 500 simulated PCs on one server | Week 8 and week 12 |
| People | One person who has never seen it does the first start | Week 8 and week 12 |

## Pilot

Five colleagues use it for two weeks, each with their own Claude plan. In week one they use inside tasks only, in week two also client work.

- Every day: a short look at failed jobs and at questions that stayed open.
- At the end: the six targets in the PRD, and a 15-minute talk with each person.
- **Stop at once** if an agent does something the person did not allow, or opens a file outside the folder.

## What to cut if time runs short

Cut from the top. Together this saves about 12 app days.

| Cut | Saves | What people use instead |
| --- | --- | --- |
| F9, one agent up close | 3 days | The line under each agent |
| F18, the apps screen | 3 days | The agent’s page in AlianHub |
| F15, play again and last 7 days | 3 days | The list of jobs in AlianHub |
| F16, the ask window and its shortcut | 2 days | The tray window |
| 4.4, copies of changed files | 1 day | Windows’ own file history, where it is on |

Never cut the folder rules, the passes, the questions, stop and pause, or the records.

## After version 1

The order follows the version 1 plan. The sizes are a first feeling: small is under two weeks for one person, medium up to five, large more.

| Phase | Feature | Size | What it depends on |
| --- | --- | --- | --- |
| 2 | Say yes to Gmail, calendar and other apps in the app | Small | The server already files these as questions |
| 2 | Start at a set time | Medium | Allow unattended work on the owner’s own PC |
| 2 | Start from a client email | Medium | AlianHub has to notice new client emails by itself |
| 2 | ChatGPT | Large | OpenAI’s rules, and whether the app is paid |
| 3 | Web browser | Large | Its own safety test |
| 3 | Writing and testing code | Large | A sandbox. On Windows, Claude Code has one only in WSL 2 |
| 3 | Mac | Medium | Signing and approval by Apple |
| 4 | Google AI and GitHub Copilot | Medium each | Their rules, checked again that month |
| 4 | Teams shared in a workspace | Medium | Who pays, and whose files are used |
| 4 | Linux | Small | The tracker already has Linux builds |
