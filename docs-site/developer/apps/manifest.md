# The manifest

`manifest.json` says what an app is called, where it shows, what it may read and where it runs. The Marketplace keeps nothing else of an app.

`alianhub-plugin validate` checks all the rules on this page.

## An example

```json
{
  "id": "task-notes",
  "name": "Task notes",
  "version": "1.2.0",
  "description": "Adds a tab to every task where each person can keep a note for the others.",
  "category": "productivity",
  "tags": ["notes"],
  "icon": "edit",
  "pluginType": "app",
  "permissions": ["tasks:read", "data:read", "data:write"],
  "appUrl": "https://notes.example.com/",
  "sidebar": { "label": "Task notes", "icon": "edit" },
  "entryPoints": {
    "taskPanel": { "label": "Notes", "url": "https://notes.example.com/task/" }
  },
  "settingsPanel": {
    "label": "Task notes",
    "fields": [
      { "key": "greeting", "type": "text", "label": "Greeting", "default": "Good morning" }
    ]
  },
  "screenshots": [
    { "url": "https://notes.example.com/shots/page.png", "caption": "All notes on one page" }
  ],
  "changelog": [
    { "version": "1.2.0", "changes": "Notes show who wrote them.", "date": "2026-12-29" }
  ]
}
```

## Name and description

| Field | Needed | Rules |
|---|---|---|
| `id` | Yes | 3 to 60 lowercase letters, digits and hyphens. It may not start with `alianhub-`. Another id is another app |
| `name` | Yes | One line of 1 to 60 characters |
| `version` | Yes | A [semantic version](https://semver.org/) such as `1.2.0` or `1.3.0-beta.1`. Each version you send is higher than the one that is live |
| `description` | Yes | 20 to 2,000 characters |
| `category` | No | `productivity`, `reporting`, `integrations`, `communication`, `design`, `development`, `analytics`, `automation`, `tools` or `other`. Without it, the app is under Other |
| `tags` | No | A list of words. Search finds the app by them |
| `icon` | No | One of the [icon names](#icons), up to 200 characters |
| `author`, `authorUrl` | No | Text of up to 200 characters, and an https address. The Marketplace shows the public name and website of your developer account instead |
| `screenshots` | No | Up to 8 of `{ url, caption }`. A caption has up to 200 characters |
| `changelog` | No | Up to 50 of `{ version, changes, date }`. `changes` has up to 2,000 characters. AlianHub shows it under **What's New** |
| `releasedAt` | No | The day of this version, as `YYYY-MM-DD`. AlianHub marks the app as **New** for 60 days from then |
| `minAppVersion` | No | The oldest AlianHub the app works with. An older server does not install it |

## Where it shows

| Field | What it does |
|---|---|
| `pluginType` | `app` for an app with a page of its own, `feature` for one that only adds parts to other pages. `feature` is the default. An `app` needs `sidebar` |
| `appUrl` | The address of [the page](./app-page) |
| `sidebar` | `{ label, icon }`: how the app is named in the sidebar. `label` is needed |
| `entryPoints.taskPanel` | `{ label, url, icon }`: [a tab on every task](./task-panel). `label` has 1 to 40 characters |
| `widgets` | Up to 10 [dashboard widgets](./widgets) |
| `hooks` | `{ events, webhookUrl }`: the [webhooks](./webhooks) your server gets |
| `settingsPanel` | `{ label, fields }`: a form with [settings](#settings) |
| `projectToggle` | `true` lets an owner or admin turn the app off in single projects. It is on in every project until they do |

## Permissions

`permissions` lists what the app may read and keep. Ask only for what you use: people see the list before they install the app, and a reviewer asks about the rest.

| Permission | What it opens |
|---|---|
| `tasks:read` | `getTasks`, and webhooks about tasks |
| `projects:read` | `getProjects`, and webhooks about projects and docs |
| `users:read` | `getUsers` |
| `comments:read` | `getComments`, and webhooks about comments |
| `data:read` | `getData` and `listData` |
| `data:write` | `setData` and `deleteData` |

`tasks:write`, `projects:write`, `comments:write`, `time:read`, `time:write`, `custom-fields:read`, `custom-fields:write` and `settings:read` are accepted, but no call uses them yet.

When a new version asks for more than the installed one, AlianHub names the added permissions before an owner or admin updates.

## Addresses

Every address is an https one on the public internet: not `localhost`, not one inside a private network, without a user name or password, and up to 2,048 characters. While you develop, [`alianhub.dev.json`](./command#alianhub-dev-json) says what stands in for them on your computer.

## Settings

`settingsPanel.fields` describes a form of up to 50 fields. An owner or admin opens the app, chooses **Settings** and fills it in. The app reads the values with [`getConfig`](./data#settings).

| Part of a field | Rules |
|---|---|
| `key` | The name of the value. It starts with a letter and has up to 64 letters, digits and `_` |
| `type` | One of the types below |
| `label` | Up to 200 characters |
| `help` | A line under the field, up to 500 characters |
| `required` | `true` when it may not be empty |
| `default` | The value until someone saves another one. It has to fit the field |

| `type` | Value | More |
|---|---|---|
| `text` | Up to 2,000 characters | `pattern`: a regular expression the whole text has to match, up to 200 characters. Only the form checks it |
| `number` | A number | `min` and `max` |
| `boolean` | `true` or `false` | |
| `select` | One of the options | `options`: 1 to 100 texts or numbers, or `{ value, label }` |
| `multiselect` | A list of options | `options`, as above |
| `color` | A colour such as `#3366ff` | |

::: warning Settings are not a place for secrets
Everyone who opens the app can read them. Never ask for a password or a key there.
:::

## Icons

An icon is one of these names. For any other name, AlianHub shows a general one.

`alert`, `av_timer`, `bar_chart`, `bell`, `book`, `calendar`, `chat`, `code`, `data_tools`, `dev_tools`, `draw`, `edit`, `extension`, `eye`, `file`, `file_pdf`, `flag`, `globe`, `home`, `image_tools`, `inbox`, `layers`, `link`, `lock`, `mail`, `monitor`, `pdf_tools`, `receipt`, `schedule`, `search`, `settings`, `star`, `swap_horiz`, `target`, `text_tools`, `timer`, `trending_down`, `users`, `widgets`

## Limits

- A manifest has at most 64 KB and is nested at most 10 levels deep.
- `featured`, `bundled` and `registryMeta` are set by the Marketplace. Yours are dropped.

## Related

- [The app page and its messages](./app-page)
- [Submitting and review](./submitting)
- [The alianhub-plugin command](./command)
