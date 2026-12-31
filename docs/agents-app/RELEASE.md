# Releasing AlianHub Agents

What has to go live before people can use the desktop app with your AlianHub server, in order.

- **One AlianHub release is needed.** The server and the web pages changed together, so they go live together. AlianHub gets no new packages and no new settings.
- **The app itself needs no release.** Everyone can run it from a local build, see [step 6](#6-give-people-the-app).
- **Agents you have today stay as they are.** They work on the server until their owner moves them to a computer.

## 1. Decide before the pull request

- **Two commit messages.** The pull request check refuses `16ce6e41f` and `c1ff91700`, because their subject starts with a capital letter. The check stays red until they are reworded.
- **The public help page.** `docs-site/ai/alianhub-agents.md` goes live by itself when the code reaches `main`, and it describes an installer that nobody can download yet. To hold it back, remove the page and its links in `docs-site/ai/index.md` and `docs-site/.vitepress/config.mjs`.

## 2. Pull request into `staging`

1. Open it from `feat/agents-app-step-1`. A title that passes the check: `feat(agents): run agents on your own computer`.
2. Merge it with a merge commit. A squash would leave one line for all of it in the changelog.
3. The merge deploys the staging server by itself (`.github/workflows/main.yml`). Try the app against that server first.
4. Open a small docs pull request with the output of `npm run version:log` and `npm run api:doc`: `docs/BETA-LOG.md`, `docs/API.md` and `docs/api/openapi.json`.

## 3. Release AlianHub

Follow "Release workflow" in [BRANCHING.md](../../BRANCHING.md). The next version should be 15.6.0. The pull request from `staging` to `main` needs a merge commit, never a squash.

## 4. Update your server

1. Take a backup and copy it off the server.
2. Update as in [Upgrades](../../docs-site/admin/upgrades.md). With Docker:

   ```bash
   docker compose pull && docker compose up -d
   ```

3. Database steps 095 and 096 run by themselves when the server starts. They only add indexes for two new collections. With `MIGRATIONS_AUTO=false`, run `npm run migrate`.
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

## Not tried yet

- Signing in from the app to a server on the internet. Everything was tried against servers on one computer.
- The checks on GitHub's own Linux machines. The tests passed on Windows, and again with Linux rules for files and paths.
