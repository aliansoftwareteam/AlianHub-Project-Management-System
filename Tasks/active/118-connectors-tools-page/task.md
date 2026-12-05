---
id: 118
title: Connectors — one page per connector with all its tools and details
status: active
priority: medium
depends_on: [115, 116]
created: 2026-11-30
---

# 118 — Connectors — one page per connector with all its tools and details

Task 4 of `CONNECTOR_MODULE_FEATURE.md`.

## Goal

Each connector has its own page, laid out like a Claude plugin page, that shows what it is, its connection, and every
tool, before and after connecting.

## What exists today (from the code)

- `ConnectorsTab.vue` lists connected apps and a Browse grid. Only a connected app opens anything: the
  `ConnectorDetail.vue` drawer (facts, products, tools with the 4-level select, Disconnect).
- An app that is not connected has a card with Connect only; nothing shows its tools.
- Custom apps live on their own card (`CustomServers.vue`).
- REST apps (Google, Slack, Outlook) have a tool catalog on the server. MCP apps (Notion, GitHub, Canva, Dropbox,
  HubSpot, Supabase, Upwork, WisprFlow) list tools only through a connection's token (task 115).
- A custom app connection lists no tools in `toolPermissions.listFor`, and a per-tool level cannot be saved for it.
- The drawer shows "no tools" for the `role_blocked` and `approval_needed` statuses of task 116.

## Page layout

- **Back link** "Connectors".
- **Header**: logo, name, "Built-in" or "Custom" with the short line, and the main button on the right
  (Connect, Request to connect, Request sent, Not allowed for your role, Reconnect or Disconnect).
- **Left column**
  - Long description.
  - **Connection** card: status (working, needs reconnect, not connected), account, connected on, last used,
    signed in with, and the product checkboxes where the app has more than one.
  - **Tools**: the Read and Write groups, each tool with name, description and its permission; "No longer offered" apart.
- **Right column**: Source (built-in or custom) with the server address or the hosts it can send data to, sign-in
  type, category, your role setting (Always allow, Needs approval, Block).
- One column on a narrow screen.

## Scope

- Route `/:cid/ai/customize/connectors/:provider` (`AiConnector`), with the AI sidebar.
- New view `ConnectorPage.vue`, with the tool list in its own `ConnectorTools.vue`.
- A card or row on the Connectors tab, and a custom app's name, open the page. The page replaces the
  `ConnectorDetail.vue` drawer, which is removed.
- New route `GET /api/v2/connectors/catalog/:provider` for any member with a seat: name, built-in or custom, server
  address or hosts, sign-in types, products, the person's own connection, the role setting that applies, and the tools
  that can be known without a connection. It returns no token and no handle.
- Tools before connecting:
  - REST apps: the catalog tools with name, description, Read or Write and the default level, read only.
  - MCP apps: "Connect to see this app's tools".
  - Custom apps: the tools the workspace reviewed and turned on, read only.
- Tools after connecting: the existing `connections/:id/tools` list; the permission is changed through the existing
  `PUT connections/:id/tools/:key`.
- Custom apps after connecting: the reviewed tools, read only, with a note that their level cannot be set yet.
- REST tool views carry a `description`.
- Statuses `unreachable`, `broken`, `provider_off`, `role_blocked` and `approval_needed` each say what happened.
- A sign-in that was started from a page returns to that page after it completes.
- i18n (Rule 3), tokens only (Rule 5).

## Out of scope

- Search and filters for the tools. The feature doc asks for them; the user removed them on 2026-12-01.
- A per-tool level for custom app tools (needs changes in how `toolRunner.js` runs them).
- Listing an MCP server's tools without a connection.
- Moving custom app management (review tools, rename, remove, who can connect) off its card.
- Claude's "Try it" prompts, share button, "Verified" badge, developer and documentation links.

## Acceptance criteria

- [ ] Every offered connector, built-in and custom, opens its own page before and after connecting, also by its address
- [ ] The page shows logo, name, description, Connect or Disconnect, account, date and working or needs reconnect
- [ ] Every tool shows name, description, Read or Write and its permission, within the limits above
- [ ] A permission changed on the page stays after a reload
- [ ] The page shows the source with the server address, and the role setting that applies to the person
- [ ] A blocked or waiting role sees why, and cannot connect from the page
- [ ] A guest and an API token get nothing from the new route
- [ ] `npm run i18n:check` and `npm run style:check` pass; tests cover the new route, the page states 
