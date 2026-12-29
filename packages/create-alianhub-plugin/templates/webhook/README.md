An app for AlianHub: a small server that hears when a task is made or its status changes.

## Run it

    npm install
    npm run dev

Open the address it prints, choose an event and send it. The server in this folder runs beside the page: what it prints shows in the terminal with `[server]` in front, and it starts again when you save a file.

## What is here

| File | What it is |
|---|---|
| `manifest.json` | What AlianHub knows about the app: its id, name, permissions, events and address |
| `server.js` | The server. Write what your app does in `handle` |
| `verifyWebhook.js` | The check of the signature, copied from `@alianhub/plugin-sdk` |
| `alianhub.dev.json` | The address on this computer that stands in for the one of the app while you run `npm run dev`. It is never sent |

It needs Node.js 20.19 or newer and nothing else.

## Publish it

1. Run `npm start` on your server, behind https. `HOST` and `PORT` set where it listens, `127.0.0.1` and `8787` by default.
2. Write its address in `hooks.webhookUrl` in `manifest.json`, and in `alianhub.dev.json`.
3. Run `npm run validate`.
4. Make a developer key at https://account.alianhub.com/developer, set it as `ALIANHUB_DEVELOPER_KEY`, and run `npm run submit`.

An admin of a company that installs the app finds its signing secret on the **Webhooks** tab of the app. Each company has another one: set the first as `ALIANHUB_WEBHOOK_SECRET`, and change `secretFor` in `server.js` when a second company uses the app.

Guide: https://docs.alianhub.com/developer/apps/webhooks
