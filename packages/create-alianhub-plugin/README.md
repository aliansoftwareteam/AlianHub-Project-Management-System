# create-alianhub-plugin

Makes a new app for the AlianHub marketplace.

```bash
npx create-alianhub-plugin my-app
```

This package is not on npm yet. Until it is, run it from a copy of the AlianHub repository, as the [quick start](https://docs.alianhub.com/developer/apps/quick-start) shows:

```bash
node AlianHub-Project-Management-System/packages/create-alianhub-plugin/bin/create-alianhub-plugin.js my-app
```

The name of the folder is the id of the app. In a terminal, it asks for what you leave out.

| Option | What it sets |
|---|---|
| `--template <name>` | `app` (a page with the person's open tasks), `task-panel` (notes on a task) or `webhook` (a small server that hears about tasks) |
| `--name <text>` | The name people see |
| `--url <address>` | Where the app will run on the internet |

## Work on this package

- `templates/shared/alianhub.js` and `templates/shared/verifyWebhook.js` are copies of files in `plugin-sdk/src`. Run `npm run build` after you change those.
- `npm test` uses the `plugin-sdk` folder beside this one, and `npm run test:browser` opens the templates in Chromium.
