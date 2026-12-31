# Progress: AlianHub Agents — agents and teams the AlianHub way: edit agents, skills, ready-made teams, master rules

## Checklist

- [x] Harmit says OK to this plan
- [x] Build, test and commit locally, part by part
- [x] Pictures shown to Harmit

## Last step

All six parts are built, committed locally and pictured. Waiting for Harmit's review.

## Blockers

None.

## Log

### 2026-12-23
- Task created from Harmit's first review of the app, after reading AlianHub's code for each point.

### 2026-12-24
- Harmit said "Build all three", with my two picks: a Teams tab in AlianHub plus "Open in AlianHub" buttons, and master rules as words plus enforced limits.
- Parts 1 and 2, change an agent and see its skills: the server tells the app what each agent can do and who may change it (`d6f5198a9`). The app gets Edit on the agent's page, skills on Your agents, and "What this team can do" (`5e867a25f`).
- Part 3, what reaches the work: the server sends each agent's description, role playbook and skills with its job, capped at 12,000 characters, cutting the longest texts first (`d5c0acb0e`). A role's own skill is not sent twice, as it is made from the playbook the agent already reads. The app hands the lead's to Claude Code as a system instructions file and each helper's in its agent file, with the project's taught rules; both files are removed when the job ends (`b731468a8`).
- Part 4, ready-made teams: AlianHub serves its 130 roles by kind of company and team (`96b2466b9`). Saving a team makes each new agent with its role, its playbook's summary as the description, and the role's skill when the person may give it. A member with no skill right gets the agents without skills, and the library is left alone. New team in the app shows the 37 teams of two roles or more, and fills in the draft from a card (`37707bdb4`).
- Part 5, master rules. The server keeps one set per workspace: up to 4,000 characters of words and a limit per kind of action, read by members and changed by owners and admins only, never through an API token, with each change in the audit log (`1231454cd`).
  - The limits hold at the one place every agent change is asked about (`projectPolicy.ask`), so they cover jobs, Ask AI, agent chat and routes alike. "Never" refuses even an approved change; "Ask first" files it for a yes.
  - Reads are held on MCP calls, run reviews and agents' REST reads. A read cannot wait for a yes, so reads offer only Allowed or Never (`06573d28a`).
  - The words open AlianHub's own agent calls, and every job's passes carry them with each agent's limit on files.
  - AI › Setup › Accounts has a card for them (`fd023be5f`).
  - A change was not passed on live, because the socket relay let only "claim" and "policy" through. It is now, and reading the rules also gives the words as an agent reads them (`609541b04`).
- Part 5 in the app (`9e29975cd`, `c1ac75b04`):
  - The words open the instructions of the lead and every helper, in jobs, a helper's own talk and the try-out.
  - Files are on for an agent only when its pass says "self", since a job cannot stop to ask. A helper whose files are off loses the file tools. The fence gets a map of who may open files and refuses the rest; Claude Code's own helpers follow the lead, and a map that cannot be read lets nobody in. With nobody allowed, no file tool is offered.
  - Jobs no longer load this PC's own Claude Code settings or CLAUDE.md files (`--setting-sources ""`). Checked by starting Claude Code with no prompt: a hook given with `--settings` still runs, so the fence keeps working. CLAUDE.md files are left out as Claude Code documents for empty setting sources; that part was not seen in a real job, as none was run.
  - Settings shows the rules: owners and admins change and save them, everyone else reads them with who changed them last and when. They are read again when they change in AlianHub, unless the person is part way through an edit.
  - The try-out reads the rules with the person's own sign-in. Without a sign-in, or when they cannot be read, it runs without them: it has no AlianHub pass and works only on a sample note in its own folder.
  - Tests: 30 on the server's rules, 1 on the live relay, 6 on the web card, 27 in the app. Breaking each piece on purpose: 17 of 17 server changes and 24 of 24 app changes were caught.
- Part 6, connected with AlianHub:
  - The team list gives each team its last job: its status, words, task and when. One query finds them, using a new index on a team's runs (`feb780f03`).
  - AlianHub's AI Agents page gets an Agents tab and a Teams tab (`31c94a077`). Teams lists the person's own teams from the app, each with its lead and helpers (each opens the agent's page), skills, state and last job. It reads them again when a team or its job changes. `?tab=teams` opens it. Teams are still made and changed in the app.
  - The app opens an agent's settings and each app's page in AlianHub (`d6586c24c`). The Inbox already had its button. The web browser has no page in AlianHub yet, so it gets none.
  - Both ways (`ee6efe08d`): each app call for agents, skills, teams, master rules, apps and the Inbox is checked against the route AlianHub mounts, the one Express would pick. Each note AlianHub sends to the owner's computer, and a change to the master rules, is checked to be one the app passes on.
- Pictures of AlianHub's side, from the demo server: the master rules card on AI › Setup › Accounts and the Teams tab. On the Teams tab each agent's name showed larger than the team's own name; the rows now use the card's text size (`2c3c32988`).
- Known limit, unchanged by this task: the app sets no lowest Claude Code version. The job flags it uses were checked on Claude Code 2.1.353; an older one stops with an "unknown option" error that the app does not yet put into plain words.
