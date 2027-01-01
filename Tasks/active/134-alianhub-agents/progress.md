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
- Sign in to an AlianHub on the internet. So far every AlianHub was on the same PC.
- A network check of what leaves the PC (3.2, 17.4).
- A screen reader on every screen.

## Last step

Built and tested. The pull request into `staging` is open: [PR 1977](https://github.com/aliansoftwareteam/AlianHub-Project-Management-System/pull/1977).

## Blockers

None.

## Log

### 2026-12-21 to 2026-12-22

- Tried the plan first on a real Windows PC: live steps from Claude Code, one pass per agent, and a folder that agents can't leave. Each way out of the folder is now a test (`tests/agents-app-fence.test.js`).
- Built F1 to F19.

### 2026-12-22 to 2026-12-26

- New look: light and plain, with a moving face for each agent.
- The app uses what AlianHub has already: its Inbox, skill library, ready-made teams and connectors.
- Master rules hold every agent, on the server and on a computer.

### 2026-12-31

- Tried the update from 15.5.0, the way back, and the update again, on one computer.
- Ran one job with one agent and one with a whole team, from the app.
