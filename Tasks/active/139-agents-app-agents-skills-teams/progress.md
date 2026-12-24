# Progress: AlianHub Agents — agents and teams the AlianHub way: edit agents, skills, ready-made teams, master rules

## Checklist

- [x] Harmit says OK to this plan
- [ ] Build, test and commit locally, part by part
- [ ] Pictures shown to Harmit

## Last step

Parts 1–4 are built and committed locally: changing an agent, skills on agents and teams, what reaches the work, and ready-made teams. Next: part 5, master rules.

## Blockers

None.

## Log

### 2026-12-23
- Task created from Harmit's first review of the app, after reading AlianHub's code for each point.

### 2026-12-24
- Harmit said "Build all three", with my two picks: a Teams tab in AlianHub plus "Open in AlianHub" buttons, and master rules as words plus enforced limits.
- Parts 1 and 2, change an agent and see its skills: the server tells the app what each agent can do and who may change it (`26d6c2b05`). The app gets Edit on the agent's page, skills on Your agents, and "What this team can do" (`c3c6f04ba`).
- Part 3, what reaches the work: the server sends each agent's description, role playbook and skills with its job, capped at 12,000 characters, cutting the longest texts first (`71177d815`). A role's own skill is not sent twice, as it is made from the playbook the agent already reads. The app hands the lead's to Claude Code as a system instructions file and each helper's in its agent file, with the project's taught rules; both files are removed when the job ends (`a7f4d6ab7`).
- Part 4, ready-made teams: AlianHub serves its 130 roles by kind of company and team (`419b426ae`). Saving a team makes each new agent with its role, its playbook's summary as the description, and the role's skill when the person may give it. A member with no skill right gets the agents without skills, and the library is left alone. New team in the app shows the 37 teams of two roles or more, and fills in the draft from a card (`694d85f0b`).
- Known limit, unchanged by this task: the app sets no lowest Claude Code version. The job flags it uses were checked on Claude Code 2.1.353; an older one stops with an "unknown option" error that the app does not yet put into plain words.
