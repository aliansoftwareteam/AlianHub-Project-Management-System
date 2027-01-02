# Using AlianHub Agents with your server

What has to be in place before people can use the desktop app.

- **Update AlianHub once.** The server and the web pages changed together. There are no new packages and no new settings.
- **Build the app yourself for now.** It can't be downloaded yet, see [step 3](#3-give-people-the-app).
- **Agents you have today stay as they are.** They work on the server until their owner moves them to a computer.

## 1. Update your server

1. Take a backup and copy it off the server.
2. Update as in [Upgrades](../../docs-site/admin/upgrades.md). With Docker:

   ```bash
   docker compose pull && docker compose up -d
   ```

3. Database steps 095, 096 and 097 run by themselves when the server starts. They only add indexes, and took about a second in a trial. With `MIGRATIONS_AUTO=false`, run `npm run migrate`.
4. Open `/api/v2/tracker/handshake` on your server's address. The server is ready when the answer contains `agentsApp`.

## 2. Check these settings

| Setting | Where | Needed |
| --- | --- | --- |
| AI features | **Settings › Instance › Settings**, and **Settings › General** in the workspace | On in both. While AI is off, no job starts. |
| Personal CLI account | **AI › Setup › Accounts**, under **Modes this workspace permits** | Ticked, as it is from the start. While it is off, no job starts on anyone's computer. |
| Connect an AI app by address (`MCP_OAUTH`) | **Settings › Instance › Settings** | **On** or **Off**, not **On, address only**. With that choice a job runs, but its agents can't read or change anything in AlianHub while they work. |
| AI data tools, AI management tools, AI everyday work tools | the same page | Your choice. An update leaves them off on a server that is older than them. Agents can then read and search tasks, comment, change a status, create tasks, log time and read docs: 38 tools. With all three on they have 86. |
| Your proxy | the server | It passes on `/api`, `/mcp` and `/socket.io`, with WebSocket. A proxy that passes everything on needs no change. |

## 3. Give people the app

Everyone needs Windows 10 or 11, and their own Claude plan or an API key. Claude Code has to be 2.1.353 or newer: the app offers to install or update it.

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
3. in AlianHub, opens their agent's settings and switches on **Runs on my computer** under **Limits & schedule**. From then on only they can give that agent work.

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

The help page for the app is written but hidden, because the app can't be downloaded yet: `docs-site/ai/alianhub-agents.md`. When it can, take the page out of `srcExclude` in `docs-site/.vitepress/config.mjs`, and add it to the AI menu in that file and to the list in `docs-site/ai/index.md`.
