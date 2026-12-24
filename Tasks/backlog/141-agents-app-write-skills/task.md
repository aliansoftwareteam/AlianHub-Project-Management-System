---
id: 141
title: AlianHub Agents — write a skill in the app
status: backlog
priority: medium
depends_on: [139]
created: 2026-12-24
---

# AlianHub Agents — write a skill in the app

On 24 December Harmit said the app could let people add skills too. Task 139 left this out ("Writing new skills in the app. AlianHub's skill library does that.").

## What AlianHub has today

- **A skill library.** It holds the skills built into AlianHub and the workspace's own (`/api/v2/agents/skills`). AlianHub's web has a page for it, with an editor.
- **A workspace skill is built for AlianHub's own server runs.** It must have a prompt template, the JSON shape of the answer and at least one action, such as commenting on the task. The web's editor asks for all of these.
- **A job on the PC uses three parts of a skill:** its name, what it's for and its instructions (task 139). It leaves out the answer shape and the actions, because Claude Code does the work itself there.
- **Who may write a skill:** a person whose role lets them write skills.
  - An owner's or admin's skill is on at once.
  - Anyone else's stays off until an owner or admin approves it in AlianHub.
  - Owners and admins change any skill. Anyone else changes only their own, and the change waits for approval.

So a skill written in the app needs only words. AlianHub can't store a skill that is only words today.

## Goal

From the app you can write a skill in plain words, give it to your agents and change it later. It is saved in AlianHub's skill library, under AlianHub's rules, so it is the same skill in both places.

## Scope

**1. A skill of words (AlianHub's server)**

- The library gets a second kind of skill, a words skill. It has three parts:
  - a name, up to 80 characters;
  - what it's for, up to 1,000;
  - how to do it, up to 4,000.
- AlianHub makes its key from the name, adding -2, -3 when that key is taken.
- It needs no template, answer shape or actions.
- **A words skill runs only on the PC.**
  - Only agents that run on a person's PC can have one. AlianHub refuses it for an agent that runs on its server.
  - AlianHub's own runs never start one.
- **A words skill that looks like it holds a password, a key or a token is refused,** and AlianHub says which part. Today AlianHub checks for these only in skills that read outside sites.
- **The rest stays as it is for every skill:**
  - who may write and change one;
  - approval for anyone who isn't an owner or admin;
  - the audit entry;
  - the notice to owners and admins.
- **A skill change reaches the app at once**, like agent and team changes do today: written, changed, approved, declined or retired.

**2. A Skills page in the app**

- The rail gets Skills, between Connectors and Settings.
- It lists AlianHub's library in three groups:
  - **Your workspace's skills.**
  - **Waiting for approval.** A declined skill shows here too, with the reason, so its writer can fix it.
  - **Built into AlianHub.**
- Each skill shows its name, what it's for and how many of your agents have it, such as "2 agents".
- **A skill's own page shows:**
  - what it's for;
  - how to do it, for a words skill. A skill made in AlianHub's editor says so and has "Open in AlianHub" instead.
  - your agents, with a switch each, as on Connectors. A switch saves the agent through AlianHub, with Edit's rules:
    - up to 20 skills an agent;
    - only agents you may change;
    - a skill that is off or still waiting can't be switched on, and the app says why.

**3. Write or change a skill in the app**

- **Where you start one:**
  - "New skill" on the Skills page;
  - "New skill" under an agent's skills in Edit.
- **The form:** Name, What it's for and How to do it, each with the characters left.
- **When an owner or admin saves one,** it is on at once. Started from Edit, it comes back switched on for that agent; save the agent as usual.
- **When anyone else saves one,** the app says: "Saved. An owner or admin approves it in AlianHub before an agent can use it." It shows under Waiting for approval, and its switches stay off until then.
- **A words skill you may change** has Change and Retire.
  - A change by anyone but an owner or admin waits for approval. Agents keep using the skill as it was until then.
  - Retire works as in AlianHub: agents that have the skill stop using it.
- **When your role can't write skills,** there's no New skill, and a line says who can.
- **When AlianHub refuses a skill,** the reason shows next to the part it is about.

**4. AlianHub's web**

- The skill library tags a words skill "Words · runs on the PC".
- Opening one shows a short editor with its three parts, not the full one.
- "New skill" on the web asks which kind to make:
  - words only, for agents on a PC;
  - full, for AlianHub's own runs.
- On an agent's Skills tab, a words skill can't be switched on for an agent that runs on AlianHub's server. A line says "Runs only on the PC", as live apps say on its Connectors tab.
- Approving or declining a words skill in AlianHub's Inbox works as for any skill.

## Out of scope

- AlianHub's full skill editor in the app. Full skills are written in AlianHub.
- Loading a skill from a Claude Code `SKILL.md` file. It fits well, since it has a name, a description and instructions, and could come next.
- Trying a skill out in the app. That would need a real Claude job.
- Approving skills in the app. Owners and admins approve them in AlianHub, as today.
- Words skills on AlianHub's own server runs.
- Push, tags, PRs. `time-tracker-app/`.

## Decisions taken

- **Stored only in AlianHub,** through its skill routes. The app keeps no skills of its own.
- **A words skill runs only on the PC.** AlianHub's server runs need an answer shape and actions, and a words skill has neither. Task 140 used the same rule for live apps.
- **Up to 4,000 characters for how to do it.** Each agent's share of a job is capped at 12,000 characters (task 139). This leaves room for a few skills next to the agent's description and its role.
- **A words skill counts as low risk.** It adds no action. What an agent may do is still set by its own choices, the master rules and AlianHub's check on every call.
- **No real Claude jobs.** Tests check the job's words as text.

## Acceptance

- [ ] Commits: this file; each server change with its tests; the app's screens; the web's changes; the docs.
- [ ] Server tests cover, for a words skill:
  - its limits and its key;
  - refusing one that looks like it holds a password, key or token;
  - who may write and change one, approval for members and the audit entry;
  - refusing it for an agent on the server, and AlianHub's own runs never starting it;
  - its words in a job on the PC;
  - the live notice to the app.
- [ ] App tests cover:
  - the Skills page's groups and counts;
  - New skill from the page and from Edit;
  - the reason next to a refused part;
  - the waiting state;
  - the switches per agent;
  - Change and Retire only on skills you may change;
  - no New skill without the right.
- [ ] Web tests cover the tag, the short editor, the choice on New skill and the line for agents on the server.
- [ ] A skill written in the app shows in AlianHub. A skill written or approved in AlianHub shows in the app.
- [ ] Every new screen and state is pictured, in the app and in AlianHub.
- [ ] Backend lint and tests, app tests and lint, and the frontend checks pass (i18n with the backfill run, style tokens, build).
- [ ] `docs/API.md` and `docs/api/openapi.json` are not regenerated in this branch (Rule 4).
