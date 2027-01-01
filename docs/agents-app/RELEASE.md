# Releasing AlianHub Agents

What has to go live before people can use the desktop app with your AlianHub server, in order.

- **One AlianHub release is needed.** The server and the web pages changed together, so they go live together. AlianHub gets no new packages and no new settings.
- **The app itself needs no release.** Everyone can run it from a local build, see [step 6](#6-give-people-the-app).
- **Agents you have today stay as they are.** They work on the server until their owner moves them to a computer.

## 1. Our branch into `staging`

1. See what is new in `staging`. If it has moved on, merge it into `feat/agents-app-step-1` first. If another pull request has taken database steps 095 or 096 in the meantime, give ours the next free numbers.
2. Open the pull request from `feat/agents-app-step-1`. A title that passes the check: `feat(agents): run agents on your own computer`.
3. Wait until every check is green, 10 to 15 minutes.
4. Choose **Squash and merge** and use this text. It becomes the changelog, which AlianHub shows to everyone under **What's New**. With a merge commit, the changelog would list about 15 small repairs and notes and none of the new features: the release tool skips commits older than the last release.

   ```text
   feat(agents): run agents on your own computer

   AlianHub Agents is a new desktop app for Windows. It runs a person's agents through Claude Code on their own computer, with their own Claude plan. Agents that exist today stay on the server until their owner moves them.

   feat(agents): group agents into teams with a lead and helpers

   feat(agents): set master rules that every agent follows

   feat(ai): write a skill in words for agents on a computer

   feat(ai): show every connected app on an agent's connectors tab

   fix(comments): show an agent's checklist lines as boxes

   fix(agents): stop marking an agent's comments as edited
   ```

5. The merge deploys the staging server by itself, in about 6 minutes (`.github/workflows/main.yml`). Open `/api/v2/tracker/handshake` on it: the answer contains `agentsApp`. Then sign in to it from the app and run one job.

## 2. Make `staging` ready

1. Open a small docs pull request with the output of `npm run version:log` and `npm run api:doc`: `docs/BETA-LOG.md`, `docs/API.md` and `docs/api/openapi.json`. Title: `docs: beta log and API docs before 15.6.0`.
2. Build the Docker image once by hand: on GitHub, **Actions**, **Docker**, **Run workflow**, branch `staging`. It takes about 10 minutes. Without this, the image is built for the first time after the release.

## 3. From `staging` to `main`

More about this is in "Release workflow" in [BRANCHING.md](../../BRANCHING.md).

1. Open the pull request from `staging` to `main`. Title: `chore(release): promote staging to main`.
2. Merge it with **Create a merge commit**. A squash here would hide the changes from the release tool, and no release would come out.
3. The pull request `chore: release main` opens by itself. Check that it says 15.6.0, then merge it. That makes the version tag, the release on GitHub and the Docker image.
4. Bring the new version number back: open a pull request from `main` to `staging`, `chore: sync main back into staging after v15.6.0`, and merge it with a merge commit too.

## 4. Update your server

1. Take a backup and copy it off the server.
2. Update as in [Upgrades](../../docs-site/admin/upgrades.md). With Docker:

   ```bash
   docker compose pull && docker compose up -d
   ```

3. Database steps 095 and 096 run by themselves when the server starts. They only add indexes for two new collections, and took about a second in a trial. With `MIGRATIONS_AUTO=false`, run `npm run migrate`.
4. Open `/api/v2/tracker/handshake` on your server's address. The server is ready when the answer contains `agentsApp`.

## 5. Check these settings

| Setting | Where | Needed |
| --- | --- | --- |
| AI features | **Settings › Instance › Settings**, and **Settings › General** in the workspace | On in both. While AI is off, no job starts. |
| Personal CLI account | **AI › Setup › Accounts**, under **Modes this workspace permits** | Ticked, as it is from the start. While it is off, no job starts on anyone's computer. |
| Connect an AI app by address (`MCP_OAUTH`) | **Settings › Instance › Settings** | **On** or **Off**, not **On, address only**. With that choice a job runs, but its agents can't read or change anything in AlianHub while they work. |
| AI data tools, AI management tools, AI everyday work tools | the same page | Your choice. An update leaves them off on a server that is older than them. Agents can then read and search tasks, comment, change a status, create tasks, log time and read docs: 38 tools. With all three on they have 86. |
| Your proxy | the server | It passes on `/api`, `/mcp` and `/socket.io`, with WebSocket. A proxy that passes everything on needs no change. |

## 6. Give people the app

Everyone needs Windows 10 or 11 and their own Claude plan with Claude Code, or an API key.

Build the installer once, with Node 24:

```bash
cd agents-app
npm install
npm run dist -- --publish never
```

This writes `agents-app/dist/AlianHub-Agents-Setup-0.1.0.exe`. Copy it to the other computers. It isn't signed, so Windows warns about it: **More info**, then **Run anyway**. On your own computer `npm start` in `agents-app` is enough.

Then each person:

1. types the server's address in the app, with `https://`, and signs in;
2. connects Claude and chooses a folder;
3. in AlianHub, opens their agent's settings and switches on **Runs on my computer** under **Limits & schedule**.

An `agents-v*` tag would publish the app for everyone. It isn't needed for this. Until then the installed app looks for updates, finds none and goes on.

## What people will notice in AlianHub

- **AI**: the tabs **Agents** and **Teams**.
- An agent's settings, for its owner: **Runs on my computer** and **Your computers**, under **Limits & schedule**.
- Making a skill: a choice between **In words** and **Full**.
- **Coding accounts**, **Modes**: **Master rules for agents**.
- A chat with an agent: **Jobs on your computer**.

## Going back to the version before

1. Pause the agents that run on a computer. The older version doesn't know about computers, so it would run them on the server, on the workspace's AI budget.
2. Go back as in [Upgrades](../../docs-site/admin/upgrades.md). The database needs no change for this.
3. Jobs that were running on a computer are marked as failed, and waiting ones stay in the list.

The update from 15.5.0, the way back and the update again were tried on one computer, with the files that the Docker image holds.

## The public help page

The help page for the app is written but hidden, because nobody can download the app yet: `docs-site/ai/alianhub-agents.md`. When people can, `git revert f181dd216` puts the page and its two links back on the docs site.

## Not tried yet

- Signing in from the app to a server on the internet. Everything was tried against servers on one computer.
- The checks on GitHub's own Linux machines. The tests passed on Windows, and again with Linux rules for files and paths.
