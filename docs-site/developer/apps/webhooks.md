# Webhooks

AlianHub can tell your server when work changes: a task is made, or its status changes. Each message is signed, so your server can check who sent it.

## Add them to the manifest

```json
{
  "permissions": ["tasks:read"],
  "hooks": {
    "events": ["task.created", "task.status_changed"],
    "webhookUrl": "https://hooks.example.com/webhook"
  }
}
```

An event is sent only to an app that has the permission for it.

| Event | Permission | Sent when |
|---|---|---|
| `task.created` | `tasks:read` | A task is made |
| `task.status_changed` | `tasks:read` | Its status changes |
| `task.assignee_changed` | `tasks:read` | People are added or taken off |
| `task.priority_changed` | `tasks:read` | Its priority changes |
| `task.due_date_changed` | `tasks:read` | Its due date changes |
| `task.updated` | `tasks:read` | Anything else about it changes. This includes archiving and deleting: look at `deletedStatusKey` |
| `comment.created`, `comment.updated` | `comments:read` | A comment is written or changed |
| `page.created`, `page.updated` | `projects:read` | A doc is made or changed |

::: info Not every event is sent everywhere
- A new name, another list or another lead do not reach apps yet.
- `project.created`, `project.updated` and `project.archived` are accepted in a manifest, but AlianHub does not send them yet.
- Comments and docs are sent only by servers where the owner has turned on the knowledge index (`KNOWLEDGE_INDEXER`).
:::

The template `webhook` is a complete server without any dependency: `create-alianhub-plugin my-app --template webhook`. See the [quick start](./quick-start).

## What arrives

A `POST` request with a JSON body:

```json
{
  "deliveryId": "01JG8Z6M3T5V7W9X1Y2Z3A4B5C",
  "event": "task.status_changed",
  "occurredAt": "2026-12-29T09:30:00.000Z",
  "pluginId": "task-notes",
  "companyId": "65f1c0ffee0ddba11ca7f00d",
  "actor": { "userId": "65f1c0ffee0ddba11ca7f001", "kind": "user" },
  "entity": { "kind": "task", "id": "65f1c0ffee0ddba11ca7f002", "key": "WEB-1" },
  "scope": { "projectId": "65f1c0ffee0ddba11ca7f003", "sprintId": "65f1c0ffee0ddba11ca7f004" },
  "data": { "_id": "65f1c0ffee0ddba11ca7f002", "TaskKey": "WEB-1", "TaskName": "Write the home page", "statusType": "close" },
  "changedFields": ["status", "statusType", "statusKey"],
  "previous": { "_id": "65f1c0ffee0ddba11ca7f002", "TaskKey": "WEB-1", "TaskName": "Write the home page", "statusType": "active" }
}
```

| Field | What it holds |
|---|---|
| `deliveryId` | The same each time this message is sent again |
| `actor` | Who did it. `kind` is `user`, `automation`, `agent`, `system` or `import` |
| `data` | The task now. The example is shortened: a task always has `_id`, `TaskKey`, `TaskName`, `statusType`, `statusKey`, `Task_Priority`, `AssigneeUserId`, `Task_Leader`, `DueDate`, `startDate`, `taskType`, `isParentTask`, `ParentTaskId`, `ProjectID`, `sprintId`, `epicId` and `deletedStatusKey`, with `null` for what is not known |
| `changedFields` | The fields that changed |
| `previous` | The task before, with the same fields, or `null` when the server does not know |

- `deletedStatusKey` is 0 for a task in use, 1 for a deleted one and 2 for an archived one.
- For a comment, `data` has `_id`, `projectId`, `sprintId`, `taskId` and `isDeleted`. For a doc, it has `_id`, `ids`, `ProjectID`, `visibility`, `createdByAgent` and `deletedStatusKey`. The text is not included.

| Header | What it holds |
|---|---|
| `X-AlianHub-Signature` | `sha256=` and the signature |
| `X-AlianHub-Event` | The event |
| `X-AlianHub-Plugin` | The id of your app |
| `X-AlianHub-Delivery` | The `deliveryId` |
| `X-AlianHub-Delivery-Attempt` | 1 for the first time, then 2, 3 and 4 |

## Check the signature

Anyone can send a request to your address, so check every one before you use it. The signature is an HMAC with SHA-256 over the body exactly as it arrived, made with the signing secret.

```js
import { verifyWebhook } from './verifyWebhook.js';

const chunks = [];
for await (const chunk of request) chunks.push(chunk);
const body = Buffer.concat(chunks);

const isFromAlianHub = verifyWebhook({ secret, body, signature: request.headers['x-alianhub-signature'] });
if (!isFromAlianHub) return response.writeHead(401).end();

const message = JSON.parse(body.toString('utf8'));
```

`verifyWebhook` comes from `packages/plugin-sdk/src/server.js`, or from `@alianhub/plugin-sdk/server` in an app that installs the kit. Give it the raw body. A body that was parsed and written again is not the same text, and does not match.

## The signing secret

Each installation has a secret of its own, so an app that three companies use has three.

- An owner or admin opens the app in AlianHub, chooses **Webhooks**, and shows it with **Reveal**. AlianHub does not send it to you. An app for more than one company needs a way for them to give it to you, such as a page on your own site.
- Keep the secrets by `companyId`, which is in every message, and look up the right one before you check.
- A company that uninstalls the app and installs it again gets a new secret.

Do not ask for the secret in the [settings](./manifest#settings) of the app: everyone who opens the app can read those.

## Answer

Answer with a 2xx status within 8 seconds, and do slow work afterwards.

| Your answer | What AlianHub does |
|---|---|
| 2xx | Done |
| 5xx, 429 or no answer | It sends the message again after 1, 5 and 30 seconds, then gives up |
| Anything else, a redirect too | It gives up at once |

A message can arrive twice, for example when your answer got lost. Remember the `deliveryId` of what you have handled.

## Test it

- On your computer, `alianhub-plugin dev` signs and sends any event of the manifest to your server. See [the command](./command#dev).
- In AlianHub, an owner or admin opens the app, chooses **Webhooks** and then **Send test delivery**. It sends the event `plugin.test`, once. **Webhook history** shows the last 50 attempts, for up to 30 days.

## Limits

- An app gets up to 100 messages a minute for each company. What goes beyond that is dropped, so read the current state with the [calls](./data) when you have to be sure.
- Changes to one task within about 2 seconds are sent as one event. It is the most important of them: the status, then people, priority and due date.
- Nothing is sent about tasks in someone's personal list, or about chat.

## Related

- [The alianhub-plugin command](./command)
- [Read and write data](./data)
- [Dashboard widgets](./widgets)
