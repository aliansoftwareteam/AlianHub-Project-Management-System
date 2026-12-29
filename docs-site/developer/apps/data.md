# Read and write data

An app reads tasks, projects, people and comments as the person who has it open. It can also keep data of its own in AlianHub.

Each call below is a method of the object that [`createApp`](./app-page#start) gives you, and answers with a promise.

```js
const tasks = await app.getTasks({
    filter: { AssigneeUserId: app.context.userId, statusType: ['default_active', 'active'] },
    limit: 100,
});
```

## Read work

| Call | Permission | `filter` |
|---|---|---|
| `getTasks({ filter, limit })` | `tasks:read` | `_id`, `ProjectID`, `sprintId`, `AssigneeUserId`, `statusType` |
| `getProjects({ filter, limit })` | `projects:read` | `_id` |
| `getUsers({ filter, limit })` | `users:read` | `userId` |
| `getComments({ filter, limit })` | `comments:read` | `taskId`, which is needed |

- A filter takes one value or a list of up to 100. Several filters together narrow the answer.
- `limit` is 50 when you leave it out, and 100 at most. There are no further pages, so narrow the filter to reach the rest, for example one project at a time.
- An app gets only what the person can open. What they cannot open is left out, without an error.
- `getTasks` and `getProjects` also leave out the projects where an admin [turned the app off](./manifest#where-it-shows).

Each answer is a list.

| Call | Fields |
|---|---|
| `getTasks` | `_id`, `TaskKey`, `TaskName`, `ProjectID`, `sprintId` (the list), `status`, `statusType`, `AssigneeUserId` (a list of people), `DueDate`, `Task_Priority`, `createdAt`, `updatedAt` |
| `getProjects` | `_id`, `ProjectName`, `ProjectCode`, `isPrivateSpace`, `status`, `StartDate`, `DueDate` |
| `getUsers` | `userId`, `name`, `roleType` (1 is the owner, 2 an admin) |
| `getComments` | `_id`, `message`, `taskId`, `projectId`, `userId`, `parentId`, `createdAt`, oldest first |

`statusType` is `default_active` for open, `active` for in progress and `close` for done. A project can name its statuses as it likes; `status.text` holds that name.

::: warning Show text as text
A task name or a comment is written by a person. Put it on the page with `textContent`, never as HTML.
:::

## App data

An app can keep its own values in AlianHub, so a small app needs no database.

```js
const key = `notes.${taskId}.${app.context.userId}`;

await app.setData({ key, value: { text: 'Ask about the photos' } });
const note = await app.getData({ key });
```

| Call | Permission | Answers |
|---|---|---|
| `getData({ key, scope })` | `data:read` | `{ key, scope, value, updatedAt }`, or `null` when there is nothing |
| `listData({ prefix, scope })` | `data:read` | `[{ key, size, updatedAt }]`, sorted by key, without the values |
| `setData({ key, value, scope })` | `data:write` | `{ key, scope, size, updatedAt }` |
| `deleteData({ key, scope })` | `data:write` | `{ key, scope, deleted }` |

`scope` says whose value it is:

- `company`, the default. Everyone in the company who opens the app can read it and change it.
- `user`. Only the person who saved it.

`app.onDataChange(({ key }) => { … })` runs when anyone changes a value of the company, so open pages can follow. The page that made the change hears it too.

| Limit | |
|---|---|
| A key | 1 to 200 letters, digits, `.`, `_`, `:` and `-` |
| A value | Anything JSON can hold, up to 1 MB |
| Keys | 1,000 for the company, and 1,000 for each person |

- The owner of a server can change the last two with `PLUGIN_DATA_MAX_VALUE_BYTES` and `PLUGIN_DATA_MAX_KEYS`.
- The last write wins. When two people may write at once, give each person a key of their own, as above, and read them together with `listData({ prefix })`.
- The data stays when the app is deactivated. It is deleted when the app is uninstalled.

## Settings

`app.getConfig()` answers the [settings](./manifest#settings) of this company: what an owner or admin saved, and the defaults for the rest. It needs no permission.

```js
const { greeting } = await app.getConfig();
```

## When a call is refused

The promise fails with an `AlianHubError` that has a `code` and a `message`.

```js
try {
    await app.setData({ key, value });
} catch (error) {
    if (error.code === 'quota_exceeded') showFull();
    else throw error;
}
```

| `code` | Meaning |
|---|---|
| `permission_denied` | The manifest does not ask for the permission this call needs |
| `invalid_request` | An argument is not right; the message says which one |
| `not_active` | The app is not active in this company, or the Marketplace stopped it |
| `quota_exceeded` | The value is too large, or there are too many keys |
| `unknown_method` | This AlianHub does not have the call |
| `failed` | Something else went wrong on the server or on the way |
| `timeout` | No answer came in time. A change may have been made all the same |

## Good to know

- `getTasks` and `getProjects` leave out what was deleted, but not what was archived, and the answer does not say which is archived.
- `getUsers` lists the people who have a seat in the company. It gives no email address.
- `message` is missing in a comment that has only a file.
- An app cannot read chat, docs or logged time.

## Related

- [The app page and its messages](./app-page)
- [Webhooks](./webhooks)
- [The manifest](./manifest)
