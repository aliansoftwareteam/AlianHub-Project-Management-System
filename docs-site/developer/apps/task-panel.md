# A tab on every task

An app can add a tab to every task. AlianHub opens your page there and tells it which task is open, so people use the app without leaving the task.

## Add it to the manifest

```json
{
  "permissions": ["tasks:read"],
  "entryPoints": {
    "taskPanel": {
      "label": "Notes",
      "url": "https://notes.example.com/task/",
      "icon": "edit"
    }
  }
}
```

| Field | Rules |
|---|---|
| `label` | The name of the tab, 1 to 40 characters. Keep it to one or two words |
| `url` | The page to open |
| `icon` | One of the [icon names](./manifest#icons) |

The template `task-panel` is a complete example: `create-alianhub-plugin my-app --template task-panel`. See the [quick start](./quick-start).

## Know which task is open

The [context](./app-page#the-context) has two fields more than on the app page:

| Field | What it holds |
|---|---|
| `entryPoint` | `taskPanel`. One page can serve both places and look at this field |
| `taskId` | The open task |

`projectId` is the project of that task. When the person goes on to another task, the page stays open and gets the new one, so listen for the change:

```js
import { createApp } from './alianhub.js';

const app = await createApp({ autoResize: true, reportErrors: true });

async function show(taskId) {
    const [task] = await app.getTasks({ filter: { _id: taskId } });
    if (app.context.taskId !== taskId) return;
    document.body.textContent = task ? task.TaskName : 'This task cannot be opened.';
}

app.onContextChange(({ taskId }, previous) => {
    if (taskId !== previous.taskId) show(taskId);
});
await show(app.context.taskId);
```

The second line of `show` matters: an answer can arrive after the person has moved on, and would then show the wrong task.

## Height

The tab starts 320 pixels tall. `autoResize: true` makes it as tall as your page, up to 2,400 pixels, and it never gets smaller than 320.

## Good to know

- The tab is on every task once the app is installed and active. With `projectToggle` in the manifest, it is missing in the projects where an admin turned the app off.
- When the app reports a fatal error, the tab shows that the app stopped working, with a **Reload** button. The rest of the task is not affected.
- An unsaved text is lost when the person closes the task. The template keeps it while they move between tasks.

## Related

- [The app page and its messages](./app-page)
- [Read and write data](./data)
- [The manifest](./manifest)
