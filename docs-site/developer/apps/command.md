# The alianhub-plugin command

`alianhub-plugin` runs an app inside a mock AlianHub on your computer, checks its manifest, and sends it to the Marketplace for review.

It comes with `@alianhub/plugin-sdk`. In an app made from a [template](./quick-start), `npm run dev`, `npm run validate` and `npm run submit` call it, and `npx alianhub-plugin status` runs the last one.

| Command | What it does |
|---|---|
| `alianhub-plugin dev [folder]` | Runs the app inside a mock AlianHub |
| `alianhub-plugin validate [folder]` | Checks `manifest.json` |
| `alianhub-plugin submit [folder]` | Sends `manifest.json` for review |
| `alianhub-plugin status [id]` | Shows one submission, or all your apps |

`[folder]` is the one that holds `manifest.json`. Without it, the current folder is used.

## dev

`dev` opens the app in the same kind of frame as AlianHub, sends it the same messages and answers every call. The people and the work are made up.

| Part of the page | What it shows |
|---|---|
| **App page** | The page of the app, with a choice of project |
| **Task panel** | The tab on a task, with a choice of task |
| **Widgets** | Each widget. For a number or a chart it asks your `dataUrl` |
| **Webhooks** | The signing secret, and a way to send any event of the manifest to your server |
| **Messages** | Everything the app and AlianHub say to each other |

- A call is refused when the manifest does not ask for its permission, in the words of the real server.
- App data lasts until you stop the command.
- When you save a file, the app loads again. A new `manifest.json` is read as well. While it has a problem, the page names it and the last version without one keeps running.
- An app that reports a fatal error is replaced by the message people would see.

`--port <number>` sets the port of the page, and the app gets the next one. Without it, `dev` takes 4170 and 4171, or the next two that are free.

`dev` can be opened on your own computer only. It serves the folders you name and never a file or folder whose name starts with a dot, such as `.env`. It never sends a webhook, or a request for widget numbers, to another computer.

## alianhub.dev.json

The Marketplace takes only https addresses on the public internet, while you work with files on your own computer. So `manifest.json` always holds the real addresses, and `alianhub.dev.json`, next to it, says what stands in for them while you develop:

```json
{
  "map": {
    "https://notes.example.com/": "./public/",
    "https://hooks.example.com/": "http://localhost:8787/"
  },
  "server": "server.js",
  "config": { "greeting": "Good morning" }
}
```

Only `dev` reads this file. `validate` and `submit` never do, so an address on your computer cannot end up in a submission.

| Setting | What it holds |
|---|---|
| `map` | For an address in the manifest, the folder in this app or the server on this computer that stands in for it. Addresses end with `/`. When two fit, the longer one is used |
| `server` | A file that `dev` runs with Node.js beside the page. It starts again when you change a file outside the folders in `map` |
| `config` | What [`getConfig`](./data#settings) answers, on top of the defaults in the manifest |

Without this file, the current folder stands in for the folder of the app's first page. An address that `map` does not name opens the live page.

## validate

`validate` lists every rule that `manifest.json` breaks: the ones of every AlianHub server, and the ones the Marketplace adds. After that it names what is allowed and would still not work, such as an event whose permission is missing.

## submit

`submit` checks the manifest and sends it to the Marketplace. While there is a problem, or an address is still an example one, it sends nothing.

| Option | What it sends |
|---|---|
| `--notes <text>` | Release notes, up to 5,000 characters. Without them, the `changelog` entry of this version is used |
| `--notes-file <file>` | Release notes from a file |
| `--review-notes <text>` | A note that only the reviewer sees, up to 2,000 characters |

## status

`alianhub-plugin status` lists your apps: where the newest version of each stands, and which version is live. `alianhub-plugin status <id>` shows one submission: where it stands, what the checks found, and the reviewer's reason when it was not accepted. `submit` prints the id.

## Environment variables

| Variable | Used by | What it holds |
|---|---|---|
| `ALIANHUB_DEVELOPER_KEY` | `submit`, `status` | Your [developer key](./submitting#_3-make-a-developer-key) |
| `ALIANHUB_STORE_URL` | `submit`, `status` | Another Marketplace to send to, for tests. The default is `https://account.alianhub.com/api/marketplace/v1` |
| `ALIANHUB_WEBHOOK_SECRET` | `dev` | The secret the mock signs with. Without it, `dev` makes a new one each time and gives it to `server` under this name |

The key is read from this variable and nowhere else. The command refuses a key that is passed as an argument, because a shell history or a build log would keep it. It never prints the key, and sends it over https only.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | It worked |
| 1 | There is a problem with the app, the key or the Marketplace |
| 2 | The command was not used correctly |

So `alianhub-plugin validate` can guard a build.

## Related

- [Quick start](./quick-start)
- [The manifest](./manifest)
- [Submitting and review](./submitting)
