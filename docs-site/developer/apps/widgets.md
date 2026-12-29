# Dashboard widgets

An app can offer cards for dashboards. AlianHub draws a number or a chart from your data, or shows a page of your own in the card.

People find them under **Add a card**, in the group **From your plugins**.

| `type` | What the card shows | You provide |
|---|---|---|
| `counter` | One number | `dataUrl`: a server that answers with the number |
| `chart` | A bar, line, area, pie or donut chart | `dataUrl`: a server that answers with the values |
| `iframe` | A page of yours | `url`: the page |

## Add them to the manifest

```json
{
  "widgets": [
    {
      "key": "open-notes",
      "type": "counter",
      "label": "Open notes",
      "description": "Notes nobody has answered yet",
      "dataUrl": "https://notes.example.com/widgets/open"
    },
    {
      "key": "notes-per-day",
      "type": "chart",
      "chartType": "line",
      "label": "Notes per day",
      "dataUrl": "https://notes.example.com/widgets/per-day",
      "size": { "w": 6, "h": 8 }
    },
    {
      "key": "latest",
      "type": "iframe",
      "label": "Latest notes",
      "url": "https://notes.example.com/widgets/latest/"
    }
  ]
}
```

| Field | Rules |
|---|---|
| `key` | The name of the widget: up to 40 lowercase letters, digits, `-` and `_`. Keep it the same in every version, or cards people have added stop working |
| `label` | The title of the card, up to 60 characters |
| `description` | Up to 200 characters |
| `size` | How large a new card is: `w` from 3 to 12 columns, `h` from 4 to 22 rows. The default is 4 by 8. A dashboard has 12 columns |
| `chartType` | `bar`, `line`, `area`, `pie` or `donut`. The default is `bar` |

An app has up to 10 widgets.

## Numbers and charts

When someone looks at the card, AlianHub asks your server with a `POST` request to `dataUrl`:

```json
{
  "event": "widget.data",
  "pluginId": "task-notes",
  "companyId": "65f1c0ffee0ddba11ca7f00d",
  "widgetKey": "open-notes",
  "requestedAt": "2026-12-29T09:30:00.000Z"
}
```

The request is signed like a [webhook](./webhooks#check-the-signature), with the same secret. Check it before you answer: the numbers belong to that company. The header `X-AlianHub-Widget` holds the key of the widget.

A `counter` answers with a number, and with these if you like: a `label` of up to 60 characters, a `unit` of up to 12, and a `trend`, a number that says how much it went up or down.

```json
{ "value": 12, "label": "in 4 projects", "unit": "notes", "trend": -3 }
```

A `chart` answers with 1 to 50 `labels` and 1 to 5 `series`. Each series has one number for each label. A pie or donut has one series. A `chartType` in the answer wins over the one in the manifest.

```json
{
  "labels": ["Mon", "Tue", "Wed"],
  "series": [
    { "name": "New", "values": [4, 7, 2] },
    { "name": "Answered", "values": [3, 5, 4] }
  ]
}
```

- Answer with JSON within 5 seconds, in at most 64 KB. A redirect is not followed.
- AlianHub keeps an answer for 60 seconds and shows it to everyone in the company who looks at the card. The request does not say who that is, so send only what all of them may see.
- When there is no answer AlianHub can use, the card says so.

## A page of your own

A widget of the type `iframe` works like [the app page](./app-page), with these differences:

- The [context](./app-page#the-context) has `widgetKey`, so one page can serve several widgets. `projectId` is always `null`: a dashboard belongs to no project.
- The person sets the size of the card, so `resize` and `autoResize` do nothing. Let the page scroll.
- After a fatal error the card shows an error. The rest of the dashboard is not affected.

## Try it

`alianhub-plugin dev` shows every widget under **Widgets**, asks your server on this computer for its numbers, and says what is wrong with an answer.

## Related

- [Webhooks](./webhooks)
- [The app page and its messages](./app-page)
- [The manifest](./manifest)
