---
id: 134
title: AlianHub Agents — run a person's agents on their own computer
status: active
priority: high
depends_on: []
created: 2026-12-21
---

# AlianHub Agents — run a person's agents on their own computer

- [PRD.md](../../../docs/agents-app/PRD.md): what each part must do, F1 to F19, with its proof
- [SCREENS.md](../../../docs/agents-app/SCREENS.md): how each screen looks and behaves
- [SETUP.md](../../../docs/agents-app/SETUP.md): what a server needs, and how people get the app

## Goal

A Windows app that runs a person's AlianHub agents on their own computer, through Claude Code and on their own Claude plan, as a team: one lead and the helpers below it. AlianHub needs no AI key for it, and nothing is sent to a client without the person's yes.

## Scope

- **The app** (`agents-app/`): sign in to AlianHub, connect Claude and one folder, take this computer's jobs, show the team at work, talk to it, answer its questions, and show what each job made.
- **The server** (`Modules/Agents`, `socket`): a person's computers, jobs that wait for one, a pass for each agent in a job, teams, questions, lessons, master rules, skills in words, and the connected apps an agent may use. Every right is checked here, never in the app.
- **AlianHub's web**: where an agent runs, the person's computers, the Teams tab, master rules, and writing a skill in words.

Agents that exist today don't change. They work on the server until their owner moves them to a computer.

## Out of scope

Mac and Linux, another AI than Claude, a web browser or a command line for agents, and jobs started by an email, a set time or a meeting. The PRD's "Scope" lists them as later.

## Acceptance criteria

- [ ] Every requirement in the PRD that isn't marked "Should" is met, and its proof was seen.
- [ ] An AlianHub without the app works as before.
- [ ] People can download the app, and it updates itself.
