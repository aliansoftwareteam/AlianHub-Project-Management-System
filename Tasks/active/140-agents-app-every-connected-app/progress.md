# Progress: AlianHub Agents — every app connected in AlianHub, usable by the agents

## Checklist

- [x] Harmit says OK to this plan
- [x] Build, test and commit locally, part by part
- [x] Pictures shown to Harmit

## Last step

All three parts are built, committed locally and pictured. Waiting for Harmit's review.

## Blockers

None.

## Log

### 2026-12-23
- Task created from Harmit's first review of the app, after reading AlianHub's code for each point.

### 2026-12-24
- Harmit said "Build all three", with my two picks: a Teams tab in AlianHub plus "Open in AlianHub" buttons, and master rules as words plus enforced limits.
- Part 2, MCP apps for agents (server):
  - The list agents get has every app the workspace offers (`207aa6c2b`): Google and Slack, the MCP apps with their tools from the person's own connection, and the workspace's own MCP servers as one app. Apps not connected yet are listed too, without tools.
  - An agent can be given a whole MCP app or only its reads, from the app and from AlianHub's agent page. A new tick on an MCP app is refused unless the agent works on its owner's PC, because only a desktop job can use one; ticks it already holds are kept.
  - AlianHub's MCP endpoint offers a desktop job the tools of the apps its agent may use (`66eaf61f2`). Their names are made safe for Claude: `app_` and the tool's key, at most 40 characters, with a short hash when a name is cut or two keys would share one.
    - Reads go through the tool runner agents already use. Each one checks the run, the agent's ticks, its "read apps" choice and the connection's own setting. The answer is marked as the app's own text, to use as data and never as instructions.
    - Changes are filed as questions in the Inbox, whatever the agent's level, and sent once after a yes, exactly as approved. "Never" refuses them.
    - A tool not ticked, an app taken away during the job and a tool whose shape changed are refused.
    - A job's pass gets the connector grants only when its agent has an app ticked, so Google's and Slack's tools reach a desktop job the same way. Their older tools are not offered to passes, so each tool shows once.
  - Once a job has read a connected app, its own changes in AlianHub wait for a yes too, even those its agent may make alone (`52021db02`), as what the app answered could carry instructions.
- Part 1, the Connectors page in the app (`7339318c5`): every app AlianHub offers, with the same pictures as AlianHub's Connectors page, in four groups: always there, connected by you, not connected yet, later. A connected app shows its tools, each marked as a read or a change, and a switch per agent, with "Let it only read" for an app that can change things. An app not connected yet opens its page in AlianHub. A box finds an app by name.
- AlianHub's agent page (`c0997bbb7`): its Connectors tab names an MCP app's tools by their own names and lists the apps not connected yet apart, each with a link to its page. For an agent on the server it says an MCP app is only for an agent on its owner's computer.
- Tests, with a fake MCP app run inside the tests and no real accounts:
  - `tests/agent-job-apps.test.js`, new, 17 tests: the listing, safe names, a read through the owner's connection, a change filed and sent after a yes, the refusals, the "read apps" choice, the run's cap and the hold after a read.
  - Google and Slack through a desktop pass, in their own test files. The F18 and connector tests were changed for the new rules.
  - Breaking the server on purpose: 12 of 12 changes were caught. In the app: 6 of 6.
  - The app's Connectors page: 18 tests. AlianHub's agent page: 3 more.
- Pictures: the Connectors page in the app, from its test data (Notion connected with its switches per agent and its tools, Canva not connected yet), and the Connectors tab of an agent on AlianHub's demo server. With nothing connected, that tab showed each of the 36 apps on a row of its own; they are now a compact list of links (`b982a1073`).
- The demo server names every app AlianHub knows, as an install with no app keys would: 36 of the 45 are offered. Google, Gmail, Google Docs, Sheets, Slides and Tasks, Slack, Dropbox and HubSpot need the instance's own app keys.
- Checks: the full backend suite has 34,841 tests passing; the 17 that fail are in the 10 suites that failed before this work. Backend lint has no errors, and the app's tests and lint pass. The frontend checks for the changed files pass, and the frontend builds.
