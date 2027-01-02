# Progress: AlianHub Agents

## Checklist

- [x] The app, a person's computers, Claude and the folder (F1 to F4)
- [x] Jobs on the computer, agents and teams (F5 to F7)
- [x] The team at work, one agent up close, and talking to the team (F8 to F10)
- [x] Questions, what an agent may do, stop and carry on, and waiting (F11 to F14)
- [x] Results, the small windows, settings, connectors and records (F15 to F19)
- [x] Edit an agent, ready-made teams and master rules, in the app and in AlianHub
- [x] Skills in words: written in the app or in AlianHub, or brought in from Claude Code
- [ ] Merged into `staging`
- [ ] The checks below that need a person
- [ ] A certificate to sign the installer, and the first release (`agents-v0.1.0`)
- [ ] The help page `docs-site/ai/alianhub-agents.md` shown, once people can download the app

## Checks that need a person

- Install on a clean Windows 10 and a clean Windows 11 PC, without administrator rights (1.1).
- Restart the PC, pull its network cable, and lock it while a question comes in (1.4, 2.2, 16.4).
- A PC that never had Claude Code, a free Claude account, and an API key in place of a plan (3.1, 3.3, 3.4).
- Sign in to an AlianHub on the internet.
- A network check of what leaves the PC (3.2, 17.4).
- A screen reader on every screen.

## Last step

Built and tested. The pull request into `staging` is open: [PR 1977](https://github.com/aliansoftwareteam/AlianHub-Project-Management-System/pull/1977).

## Blockers

None.

## Log

### 2026-12-21 to 2026-12-22

- Tried the plan first on a real Windows PC: live steps from Claude Code, one pass per agent, and a folder that agents are kept in. Each way out of the folder that was tried is now a test (`tests/agents-app-fence.test.js`).
- Built F1 to F19.

### 2026-12-22 to 2026-12-26

- New look: light and plain, with a moving face for each agent.
- The app uses what AlianHub has already: its Inbox, skill library, ready-made teams and connectors.
- Master rules hold every agent, on the server and on a computer.

### 2026-12-31

- Tried the update from 15.5.0, the way back, and the update again, on one computer.
- Ran one job with one agent and one with a whole team, from the app.

### 2027-01-01

- Went through the whole pull request before the merge. Taken out: the experiments, the speed test, private notes, and names and internal numbers in the tests.
- Read the new code again and repaired what was found. What matters most:
  - Only an agent's owner can give work to an agent on their computer. Before this, others could start jobs there, on the owner's Claude plan.
  - A job's pass works over MCP only. It stops working when its agent is paused or deleted, and when the computer is removed.
  - Making a team with new agents works. It always failed on a real server. A team's lead is one of the person's own agents; a shared one can help.
  - After a job read an email, a form, a guest's words or a connected app, its changes wait for a yes.
  - A question that was sent back for a change stays in the AI inbox, with what the person asked for.
  - The folder guard starts without Git for Windows too, and holds for a file named with `@` in a task.
  - Pause, stop, sign-out and sleep also hold while a job is starting, and the end of a talk isn't lost.
  - A person who was taken out of the workspace is signed out of the app.
  - The app asks for an update when Claude Code is older than 2.1.353, the version the guard was tried with.
- Compared every new function, component and constant with what AlianHub already has. Real repeats now use the shared one: the server's id, role, name and job helpers, and the web's empty state, dates and refusal texts. The app's two windows and its main process share one file, `renderer/shared.js`. Code copied from the time tracker stays a copy, so that app is not touched.
