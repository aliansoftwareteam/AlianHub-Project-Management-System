# Quick start

Make an app, see it run inside a mock AlianHub on your own computer, and check that the Marketplace would take its manifest.

You need Git, npm and Node.js 20.19 or newer. You do not need an AlianHub server, and you need an account only when you publish.

## 1. Get the developer kit

The kit is not on npm yet, so take it from the AlianHub repository:

```bash
git clone --depth 1 https://github.com/aliansoftwareteam/AlianHub-Project-Management-System.git alianhub
```

You do not have to install or start AlianHub. Keep the folder where it is: your app installs the kit from it.

## 2. Make an app

```bash
node alianhub/packages/create-alianhub-plugin/bin/create-alianhub-plugin.js my-app
```

It asks what to start from:

| Template | What you get |
|---|---|
| `app` | A page that lists the open tasks of the person who opens it |
| `task-panel` | A tab on every task, with notes that are kept in AlianHub |
| `webhook` | A small Node.js server that hears about new and changed tasks |

The name of the folder becomes the id of the app: 3 to 60 lowercase letters, digits and hyphens. An app keeps its id for good, so choose it with care.

In a script, give the answers as options:

```bash
node alianhub/packages/create-alianhub-plugin/bin/create-alianhub-plugin.js task-notes --template task-panel --name "Task notes" --url https://notes.example.com/
```

## 3. Run it

```bash
cd my-app
npm install
npm run dev
```

Open the address it prints, `http://127.0.0.1:4170/` when that port is free. Your app runs inside a mock AlianHub. The people and the work are made up, and the rules are the real ones: the app gets only what its manifest asks for.

Change the theme, the language and the project at the top and see the app follow. **Messages**, at the bottom, lists everything the app and AlianHub say to each other.

## 4. Change something

The files of the page are in `public/`. Save one, and the page loads again. This is a whole app:

```js
import { createApp } from './alianhub.js';

const app = await createApp();
const projects = await app.getProjects();
document.body.textContent = projects.map((project) => project.ProjectName).join(', ');
```

`alianhub.js` is the browser client. The template copies it into the app, so there is nothing to build.

## 5. Check the manifest

```bash
npm run validate
```

It lists every problem the Marketplace would refuse `manifest.json` for. A new app has none. It reminds you that the address is still an example one, which you change before you publish.

## 6. Publish it

Put the files on a host that serves them over https, write that address in `manifest.json`, and send it for review. [Submitting and review](./submitting) goes through it step by step.

## Update the kit

After you update the `alianhub` folder with `git pull`, delete `node_modules` in your app and run `npm install` again. An app also holds a copy of a file from the kit: `public/alianhub.js` is `packages/plugin-sdk/src/client.js`, and `verifyWebhook.js` is `packages/plugin-sdk/src/server.js`.

## Related

- [The alianhub-plugin command](./command)
- [The app page and its messages](./app-page)
- [The manifest](./manifest)
