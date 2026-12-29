# Build an app for AlianHub

An app adds a page, a tab on tasks, dashboard cards or webhooks to AlianHub. You host it yourself, and teams install it from the Marketplace.

This section is for people who build apps. To change AlianHub itself, start at the [Developer guide](/developer/). You need to know HTML and JavaScript. You do not need an AlianHub server to begin: the developer kit shows your app inside a mock one on your own computer.

::: info Not on npm yet
The developer kit is two packages, `@alianhub/plugin-sdk` and `create-alianhub-plugin`. They are in the AlianHub repository, under `packages/`, and not on npm yet. The [quick start](./quick-start) shows how to use them from there.
:::

## What an app can add

| Part | What people get | In the manifest |
|---|---|---|
| [A page](./app-page) | A full page inside AlianHub, which each person can pin to their sidebar | `appUrl`, `sidebar` |
| [A task tab](./task-panel) | A tab on every task | `entryPoints.taskPanel` |
| [Widgets](./widgets) | Cards for their dashboards | `widgets` |
| [Webhooks](./webhooks) | Nothing to look at: your server hears when work changes | `hooks` |
| [Settings](./manifest#settings) | A form that an owner or admin fills in | `settingsPanel` |

One app can have any of these together.

## How it works

1. You describe the app in a **manifest**: a JSON file with its name, its permissions and the addresses where it runs.
2. You host the app yourself, over https. The Marketplace keeps the manifest, not your files.
3. You send the manifest to the Marketplace. Automated checks run, and then a person reviews it.
4. Once it is published, AlianHub servers offer it under **Marketplace**. An owner or admin installs it for their company.
5. AlianHub opens your pages in a frame and answers what they ask. It sends signed webhooks to your server.

## What it can read and change

An app acts as the person who has it open. It can read tasks, projects, people and comments: each only with the permission its manifest asks for, and only what that person can open. It can also keep [data of its own](./data#app-data) in AlianHub, so a small app needs no server and no database.

An app cannot change tasks, projects or comments. The manifest accepts permissions such as `tasks:write`, but no call uses them yet.

## Good to know

- An app is installed for one company at a time, by an owner or admin of that company.
- There is no way to charge for an app in the Marketplace.
- The owner of a server can switch the Marketplace off for that server. See [The Marketplace](/admin/security#the-marketplace).

## Related

- [Quick start](./quick-start)
- [The manifest](./manifest)
- [Submitting and review](./submitting)
