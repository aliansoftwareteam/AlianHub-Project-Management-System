---
id: 140
title: AlianHub Agents — every app connected in AlianHub, usable by the agents
status: active
priority: high
depends_on: [138]
created: 2026-12-23
---

# AlianHub Agents — every app connected in AlianHub, usable by the agents

Harmit asked on 23 December why the app shows only a few apps when AlianHub has more than 40. On staging AlianHub knows 45 apps, the same as on this branch.

## What's true today

- **Two kinds of app.** Two apps have their tools built into AlianHub: Google and Slack. The other 43 are MCP apps, among them Gmail, Google Docs, Sheets and Slides, Notion, GitHub, HubSpot, Canva and Zapier. AlianHub lists their tools live, from each person's own connection, and AlianHub's AI chat (Ask) uses them.
- **MCP apps are left out.** The server leaves every MCP app out of the list agents get (`Modules/Agents/agentConnectors.js:134`). It also refuses to switch one on for an agent (line 56). AlianHub's own agent page shows the same short list.
- **Even Google and Slack don't reach a desktop job.** A job's pass is made without the connector grants (`Modules/Agents/runPasses.js:47`, `grants: []`), so switching an app on in the app changes nothing yet. I found this while checking Harmit's question. Steps 3 to 6 missed it.

## Goal

Agents can use every app their person has connected in AlianHub, desktop jobs included. The rules are the same as in Ask: reads run when the connection allows them, and changes ask first in the Inbox. The app's list matches AlianHub's Connectors page.

## Scope

**1. The list, under AlianHub's name: "Connectors"**

The app's Apps page becomes Connectors, the name AlianHub uses in its side bar and on its agent page.

- It lists every app AlianHub offers: 45 today, plus the workspace's own MCP servers. Names and icons match AlianHub's Connectors page.
- Apps are in two groups:
  - **Connected by you:** these can be switched on for each agent.
  - **Not connected yet:** each has a "Connect in AlianHub" button, which opens AI › Customize › Connectors.
- A connected app shows:
  - its tools as AlianHub lists them, each marked "Reads" or "Changes";
  - which agents may use it, with a switch per agent.
- The web browser stays "Later".

**2. MCP apps for agents (server)**

- The list agents get includes MCP apps, with their tools from the owner's own connection.
- An agent can be given a whole MCP app, or only its reads.
- AlianHub's MCP endpoint offers a desktop job the tools of the apps its agent may use:
  - **Reads** go through AlianHub's existing tool runner for agents. It checks the run, the agent's switches and the connection's own setting for each tool.
  - **Changes** are filed as questions. They land in AlianHub's Inbox and the app's Inbox, and are sent only after a yes.
- The apps' keys and tokens never reach the PC. AlianHub calls the app.
- A tool whose shape changed since it was last seen is not offered, as today. Tool names are made safe for Claude.
- AlianHub's own agent page, on its Connectors tab, gets the same longer list.

**3. Google and Slack reach desktop jobs**

- A job's pass gets the connector grants for the apps its agent may use. No other apps.

## Out of scope

- Making new connections. That stays in AlianHub.
- The Marketplace tool apps (Image, Developer, Text, Data files) on `feat/marketplace-tool-apps`. That branch is not in staging.
- The web browser for agents.
- Push, tags, PRs. `time-tracker-app/`.

## Decisions taken

- **An app's texts are untrusted.** Tool descriptions and answers from an MCP app reach Claude only as data, never as instructions. The master rules (task 139) stay on top.
- **Changes always ask first,** whatever the agent's level, until AlianHub can tell safe changes apart. AlianHub stores only "reads only" from the app's own hints today.
- **The app needs no new way in.** Its folder fence already lets jobs reach AlianHub's tools, and each helper has its own pass, so switches stay per agent.

## Acceptance

- [ ] Commits: this file; the server changes, each with its tests; the Connectors page; the docs.
- [ ] Server tests, with a fake MCP app run inside the test and no real accounts:
  - the list includes MCP apps;
  - an MCP app can be switched on for an agent;
  - a desktop pass reads through it;
  - a change becomes a question and is sent after a yes;
  - a pass whose agent may not use the app can't call it;
  - a changed tool is refused;
  - Google and Slack work through a desktop pass.
- [ ] The Connectors page is pictured: connected, not connected, and the switches per agent.
- [ ] Backend lint and tests, app tests and lint, and the frontend checks if AlianHub's agent page changes.
