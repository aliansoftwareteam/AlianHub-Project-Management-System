An app for AlianHub: a tab on every task where each person can keep a note for the others.

## Run it

    npm install
    npm run dev

Open the address it prints and choose **Task panel**. You see the tab inside a mock AlianHub, with made-up people and tasks. It loads again when you save a file, and the notes last until you stop it.

## What is here

| File | What it is |
|---|---|
| `manifest.json` | What AlianHub knows about the app: its id, name, permissions and address |
| `public/index.html`, `app.js`, `styles.css` | The tab |
| `public/theme.css` | The colours of AlianHub, light and dark |
| `public/alianhub.js` | The browser client, copied from `@alianhub/plugin-sdk` |
| `alianhub.dev.json` | The folder that stands in for the address of the app while you run `npm run dev`. It is never sent |

## Where the notes are

In the app data of AlianHub, one key for each person and task, so the app needs no server or database. An app can keep 1,000 keys for each company. When you expect more notes than that, keep several in one value.

Everyone in the company who has the app can read them. For something only one person should read, use `scope: 'user'`.

## Publish it

1. Put the files in `public/` on a host that serves them over https and lets other sites show them in a frame.
2. Write that address in `entryPoints.taskPanel.url` in `manifest.json`, and in `alianhub.dev.json`.
3. Run `npm run validate`.
4. Make a developer key at https://account.alianhub.com/developer, set it as `ALIANHUB_DEVELOPER_KEY`, and run `npm run submit`.

Guide: https://docs.alianhub.com/developer/apps/
