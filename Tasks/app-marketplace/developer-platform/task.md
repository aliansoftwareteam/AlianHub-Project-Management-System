# App Marketplace — Phase 4, Developer Platform (4.1–4.5)

## Goal

Outside developers build an app with our kit, submit it to **one central marketplace run by Alian**,
Alian staff check and approve it, and every AlianHub server shows it, installs it, rates it and
reports how it is doing back to its developer.

## Decisions

| Question | Decision | Who |
|---|---|---|
| Where are apps submitted and approved? | One central store for every server | User, 2026-12-29 |
| Where does the store live? | `alianhub-cloud`: it already has accounts with verified email and 2FA, a staff console with roles and an audit log, and email. A second login system would be more code and more risk | Claude |
| Who may submit? | Anyone with a verified AlianHub account who enrols as a developer. Nothing is public until staff approve it | Claude (default) |
| Where do an app's files live? | On the developer's own https address, as apps run today. The store keeps the manifest only | Claude (default) |
| Who sees a reviewer's name? | People in the same company. The store never receives a name, company or email | Claude (default) |
| Paid apps (4.6) | Out of scope | User |

## How it fits together

```
 developer ──portal /developer──┐                      ┌── staff, ops /marketplace
 developer ──CLI, developer key─┤                      │
                                ▼                      ▼
                    alianhub-cloud: submissions, checks, review, catalog, reviews, metrics
                                ▲
                                │ /api/marketplace/v1  (catalog down; reviews and daily counts up)
                                │
                     every AlianHub server ── its companies install, use and rate apps
```

## Part A — Central store (`alianhub-cloud`)

### A1. Developer portal (4.1) — `account.alianhub.com/developer`
- Enrol: public developer name, website, support email, accept the developer terms.
- Apps list with status, and a submission form: paste or upload `manifest.json`, or fill the basics;
  release notes; notes for the reviewer.
- Status tracker: `draft → submitted → in_review → published | rejected`, plus `withdrawn`.
- Developer keys: create (shown once), revoke, last used, number of uses.

### A2. Review and approval (4.2) — `ops.alianhub.com/marketplace`
- Queue, oldest first. The detail page shows the manifest, the difference from the live version,
  the check results, the developer and past decisions.
- Automated checks on submit, each `pass`, `warn` or `fail`:
  - `manifest` — the shared rules, plus the store rules below. A failure refuses the submit.
  - `permissions` — write scopes, `users:read` or a webhook beside a read scope, and scopes added
    since the live version.
  - `reachable` — each app address answers over https and allows being framed.
  - `code` — the page and its same-origin scripts: `eval`, `new Function`, string timers,
    `document.write`, scripts loaded over http, database connection strings.
- Approve, or reject with a reason. Approving with a failed check needs an explicit acknowledgement.
- Block a published app with a reason (kill switch), and unblock it. Hide or restore a review.
- The developer is emailed on publish, reject, block and unblock. Every staff action is audited.
- The person who submitted an app cannot approve it.

### A3. Ratings (4.4) and analytics (4.5)
- Average, count and distribution per app; the developer replies once per review and may edit it.
- Analytics page per app: installs, uninstalls, active installs, uninstall rate, webhook deliveries
  and failures, API calls and error rate, versions in use, top errors. 7, 30 and 90 days.

### Store rules on top of the shared manifest rules
- `id` is 3–60 characters, may not start with `alianhub-`, and belongs to the first account that submits it.
- `version` is higher than the live one.
- Every address (`appUrl`, task panel, widgets, webhook, screenshots) is https on a public host.
- `name` ≤ 60 and `description` 20–2000 characters. `featured`, `bundled` and `registryMeta` are dropped.

## Part B — API contract

Base `/api/marketplace/v1`, mounted before the portal session so no answer carries a cookie. Answers are
`{ status, statusText, data }`; an error carries `data.code`.

| Call | Auth | Body → `data` |
|---|---|---|
| `GET /catalog` | none, ETag | → `{ generatedAt, apps: [{ pluginId, manifest, publishedAt, featured, developer: { name, website }, rating: { average, count }, activeInstalls }], official: [{ pluginId, rating, activeInstalls }], blocked: [{ pluginId, reason, blockedAt }] }` |
| `GET /apps/:pluginId/reviews?page=&limit=` | none | → `{ average, count, distribution: { "1".."5" }, reviews: [{ id, rating, text, version, createdAt, updatedAt, reply: { text, at } \| null }], page, total }` |
| `POST /servers` | none, tight IP limit | `{ instanceId, version }` → `{ serverId, token }`; the token (`ahs_…`) is shown once. Registering again makes a new record, never hands over an old one |
| `PUT /reviews` | server token | `{ pluginId, reviewer, rating, text, version }` → `{ id }`; one per server, app and reviewer |
| `DELETE /reviews/:pluginId/:reviewer` | server token | → `{ removed }` |
| `POST /usage` | server token | `{ day, apps: [{ pluginId, version, activeInstalls, installs, uninstalls, hookDelivered, hookFailed, apiCalls, apiErrors, errors: [{ message, count }] }] }` → `{ accepted }`; the same server, app and day replaces, so a resend never doubles |
| `GET /me` | developer key | → `{ developer, apps: [{ pluginId, liveVersion, status }] }` |
| `POST /submissions` | developer key | `{ manifest, releaseNotes, reviewNotes }` → `{ id, pluginId, version, status, checks }` |
| `GET /submissions/:id` | developer key | → the same shape, with `decision: { reason, at } \| null` |

- `reviewer` is 64 hex characters: `HMAC-SHA256(server token, companyId + ":" + userId)`. The store cannot turn it back into a person.
- `official` holds the apps that ship with AlianHub: rated and counted here, never delivered from here.
- Developer keys are `ahd_…`. Keys and tokens are stored hashed.

## Part C — AlianHub servers

- `Modules/Plugins/store/`: fetch the catalog every 6 hours and shortly after boot, re-check every
  manifest with this server's own rules, and write it to `plugin_registry` with `source: 'store'`. An
  entry never replaces one this server seeds or its owner published. A store that cannot be reached
  leaves the last copy in place and never slows a page.
- An app that left the catalog is no longer offered; companies that installed it keep it.
- A blocked app stops: no bridge calls, no webhooks, no page, widget or task tab, and a notice that says why.
- `POST /api/v2/registry/plugins` moves from company admin to **instance owner**. Today any company
  admin can add or overwrite a catalog entry for every company on the server.
- Reviews: `GET`, `PUT`, `DELETE /api/v2/plugins/:pluginId/reviews`. Only members whose company has the
  app may rate. The company's own reviews show names; the store's show none. A review that could not
  be sent is kept and retried.
- Usage: daily counts per app kept locally, sent once a day; no names, no content.
- `alianhub:v1:error` from an app's iframe goes to `POST /api/v2/plugins/:pluginId/errors`, limited, and
  cleaned of emails, long ids and URL queries before it is counted.
- Marketplace UI: stars on cards and the detail page, a Reviews tab, sort by rating, the developer's
  name, a "Build an app" link to the developer portal.

| Variable | Default | Purpose |
|---|---|---|
| `MARKETPLACE_STORE` | `true` | `false`: this server never contacts the store |
| `MARKETPLACE_STORE_URL` | `https://account.alianhub.com/api/marketplace/v1` | The store's address |
| `MARKETPLACE_USAGE_REPORTS` | `true` | `false`: no daily counts are sent |

## Part D — Developer kit (4.3), `packages/` in the AlianHub repository

- `@alianhub/plugin-sdk`: TypeScript types for the manifest, the Plugin API, webhook events and the
  postMessage protocol; a browser client (`createApp()`); `verifyWebhook()`; `validateManifest()`.
- `alianhub-plugin` command: `dev` (local server, reload on save, a mock AlianHub around the app),
  `validate`, `submit`, `status`.
- `create-alianhub-plugin`: `npx create-alianhub-plugin my-app` makes a working app.
- Manifest rules have one source, `Modules/Plugins/helpers/`. The SDK copy and the cloud copy are
  generated from it, and a check fails when they drift.
- Docs under `docs-site/developer/apps/`.

## Out of scope

Paid apps (4.6); hosting developers' files; publishing the packages to npm and deploying the store
(both need Alian's own accounts); a review of an app's server code.

## Limits worth knowing

- A developer can change their hosted page after approval. A manifest change always needs a new
  review; a page change does not. Staff can run the checks again and can block an app everywhere.
- A self-hosted server is unknown to us, so ratings are limited per server and per address, not proven.
- A blocked app stops on a server at its next sync, up to 6 hours later.

## Acceptance

1. A developer enrols, creates a key and submits from the portal and from the command line.
2. Staff see the checks and the difference, and approve or reject with a reason; the developer is emailed.
3. `npx create-alianhub-plugin` makes an app that passes `validate` and runs in `dev`.
4. An approved app reaches a server, installs, and is rated; the rating shows on another server without a name.
5. The developer sees installs, usage and errors from those servers.
6. With `MARKETPLACE_STORE=false`, or with the store down, the Marketplace works as it does today.
