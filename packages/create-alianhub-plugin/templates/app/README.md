An app for AlianHub: a page that lists the open tasks of the person who opens it.

## Run it

    npm install
    npm run dev

Open the address it prints. You see the page inside a mock AlianHub, with made-up people and tasks. It loads again when you save a file.

## What is here

| File | What it is |
|---|---|
| `manifest.json` | What AlianHub knows about the app: its id, name, permissions and address |
| `public/index.html`, `app.js`, `styles.css` | The page |
| `public/theme.css` | The colours of AlianHub, light and dark |
| `public/alianhub.js` | The browser client, copied from `@alianhub/plugin-sdk` |
| `alianhub.dev.json` | The folder that stands in for the address of the app while you run `npm run dev`. It is never sent |

## Publish it

1. Put the files in `public/` on a host that serves them over https and lets other sites show them in a frame.
2. Write that address in `appUrl` in `manifest.json`, and in `alianhub.dev.json`.
3. Run `npm run validate`.
4. Make a developer key at https://account.alianhub.com/developer, set it as `ALIANHUB_DEVELOPER_KEY`, and run `npm run submit`.

Guide: https://docs.alianhub.com/developer/apps/
