# The app page and its messages

AlianHub opens the page of your app in a frame, tells it who and where it is, and answers what it asks. The browser client does the talking for you.

The page is the address in `appUrl`. What this page says about messages, colours and errors is also true for [a task tab](./task-panel) and [a widget with a page](./widgets#a-page-of-your-own).

## Start

```js
import { createApp } from './alianhub.js';

const app = await createApp({ reportErrors: true });

function showTheme({ theme }) {
    document.documentElement.dataset.theme = theme;
}

showTheme(app.context);
app.onContextChange(showTheme);
```

`createApp` waits until AlianHub says who and where the page is. Call it once and share what it gives you.

| Option | What it does |
|---|---|
| `timeoutMs` | How long to wait for the start and for each answer, in milliseconds. The default is 15000 |
| `autoResize` | `true` keeps the frame as tall as the page |
| `reportErrors` | `true` reports errors that nothing caught. See [Report errors](#report-errors) |

It fails with the code `not_embedded` when the page is opened outside AlianHub, and with `timeout` when nothing answers.

There are three ways to get the client:

- Copy `packages/plugin-sdk/src/client.js` next to your page and import it. The templates do this.
- Import it from `@alianhub/plugin-sdk` when your app has a build step.
- Load `packages/plugin-sdk/dist/alianhub.js` with a plain `<script>`. It sets one global, so you call `AlianHub.createApp()`.

## The context

`app.context` is always up to date.

| Field | What it holds |
|---|---|
| `companyId` | The company the app is open in |
| `projectId` | The project the person is looking at, or `null` |
| `userId` | The person |
| `locale` | Their language, in AlianHub's own codes |
| `theme` | `light` or `dark` |
| `pluginId` | The id of your app |
| `permissions` | The permissions this installation has |
| `appVersion` | The version of AlianHub |
| `entryPoint`, `taskId` | Only in [a task tab](./task-panel) |
| `widgetKey` | Only in [a widget](./widgets) |

`app.onContextChange((context, previous) => { … })` runs when the project, the language, the theme or the task changes. It gives you a function that stops it.

::: warning The context is not a proof
Anyone can send your server a `userId` or a `companyId`. AlianHub does not sign the context, so your server cannot use it to decide who is asking.
:::

## Colours and language

- **Colours.** Set a background and a text colour for both themes. A page that sets none has black text on a dark page in the dark theme.
- **Language.** `languageTag(app.context.locale)` turns AlianHub's code into one that `Intl` and `lang` understand: `ge` becomes `de`, `ptBr` becomes `pt-BR`. AlianHub's codes are `en`, `ar`, `ch`, `fr`, `ge`, `gr`, `gu`, `hi`, `it`, `ja`, `ko`, `ptBr`, `ru` and `spa`.

```js
import { languageTag } from './alianhub.js';

const date = new Intl.DateTimeFormat(languageTag(app.context.locale), { dateStyle: 'medium' }).format(new Date());
```

## Open a page of AlianHub

`app.navigate(path)` leaves the app and opens another page of the same company.

| Page | Path |
|---|---|
| A project | `/<companyId>/project/<projectId>` |
| A task | `/<companyId>/project/<ProjectID>/s/<sprintId>/<taskId>` |
| Your app, with a project chosen | `/<companyId>/app/<pluginId>?projectId=<projectId>` |

The path starts with one `/`, has no spaces and up to 2,048 characters. AlianHub ignores any other, and any page that does not exist or belongs to another company. For a page outside AlianHub, use a link with `target="_blank"`.

## Set the height

At first the page fills the space AlianHub has for it, and scrolls inside. With `autoResize: true`, or after `app.resize(height)`, the frame gets the height you ask for and AlianHub scrolls instead. The most is 4,000 pixels. `app.resize(0)` fills the space again.

## Report errors

`app.reportError(error, { source, fatal })` tells AlianHub that something went wrong. It is counted for the [analytics](./ratings-and-analytics#errors) of your app.

| `fatal` | What the person sees |
|---|---|
| `false`, the default | Nothing. The app stays on screen |
| `true` | "Your app stopped working", with a **Reload** button, in place of the app |

`source` is a short text that says where it happened, such as the name of a function. With `reportErrors: true`, errors that nothing caught are reported as well, never as fatal. AlianHub takes up to 20 reports each time the page is open.

::: warning Leave personal data out
The first 300 characters of a message are kept. AlianHub takes out email addresses, long ids and the part of an address after `?`, but it cannot know that a word is a name or the title of a task.
:::

## What the frame allows

The frame has `sandbox="allow-scripts allow-forms allow-same-origin allow-popups"`.

- It allows scripts, forms, the storage of your own site, and links that open a new tab. The new tab has the same limits as the frame.
- It does not allow downloads, `alert`, `confirm`, `prompt` and `print`, or a link that replaces AlianHub itself.
- Many browsers block cookies for a page inside another site, or keep them apart, so do not count on a sign-in cookie.

Your page has to let AlianHub show it. Every AlianHub server has its own address, so you cannot name them all: do not send `X-Frame-Options`, and when you send a `Content-Security-Policy` with `frame-ancestors`, make it `frame-ancestors *`.

Put the final address in the manifest. AlianHub talks only to the site named there, so a page that is redirected to another domain hears nothing.

## The messages

You need this only when you do not use the client. Every message is an object `{ type, payload }`, sent with `postMessage`.

AlianHub sends:

| `type` | `payload` | When |
|---|---|---|
| `alianhub:v1:init` | The [context](#the-context) | Each time the page has loaded |
| `alianhub:v1:context-changed` | `{ projectId, locale, theme }`, and `taskId` in a task tab | One of them changed |
| `alianhub:v1:data-changed` | `{ key }` | Someone changed that key of the company's [app data](./data#app-data) |
| `alianhub:v1:api-response` | `{ requestId, result }` or `{ requestId, error: { code, message } }` | The answer to a call |

Your page sends:

| `type` | `payload` |
|---|---|
| `alianhub:v1:api` | `{ requestId, method, args }`: one of the [calls](./data). `requestId` is a text of 1 to 64 characters or a whole number, and comes back with the answer |
| `alianhub:v1:navigate` | `{ path }` |
| `alianhub:v1:resize` | `{ height }` |
| `alianhub:v1:error` | `{ message, source, fatal }`. Only `message` is needed. Without `fatal: false`, the app is replaced by the "stopped working" message |

- Listen before the page has finished loading, or you miss `init`.
- Take a message only when `event.source` is `window.parent`. Keep `event.origin` of the first `init`, and from then on send to that origin and listen to that origin only.
- AlianHub takes messages only from the site in the manifest. It drops one it does not understand, without an answer.

## Related

- [Read and write data](./data)
- [A tab on every task](./task-panel)
- [The manifest](./manifest)
