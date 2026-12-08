# Progress: Connectors — one page per connector with all its tools and details

## Status

**Current:** built and released in v14.47.0 (PR #1858); later changes from 2026-12-01 are marked not tested in the log
**Last updated:** 2026-11-30

## Checklist

- [x] Backend: `GET /api/v2/connectors/catalog/:provider`, tool descriptions, tests
- [x] Route and `ConnectorPage.vue`: header, connection card, right column
- [x] `ConnectorTools.vue`: list, search, filters, permission select
- [x] Open the page from the Connectors tab and custom apps; remove the drawer
- [x] i18n, style check, frontend tests
- [x] Check in the running app

## Last step

Task written from task 4 of `CONNECTOR_MODULE_FEATURE.md`. No code changed.

## Blockers

Confirmation of the plan.

## Log

### 2026-11-30
- Plan written after reading the current connector screens and routes. The layout follows the Claude plugin page the user showed.
- Tasks 116 and 117 are still uncommitted on `staging`, and this task builds on the files of 116.
- Built the page, the catalog route and the tests; the `ConnectorDetail.vue` drawer is removed.
- The user asked for Claude's layout with two tabs (2026-11-30): Overview (about, connector card with URL and tool names, side facts) and Permissions (each tool with four icon levels, one level for a whole group).
- A group's level needed a new route, `PUT /api/v2/connectors/connections/:id/tools` with `{ keys, permission }`: owner only, agents refused, one audit entry per tool.
- The two-tab layout passes its tests but is not yet checked in the running app.

### 2026-12-01
- At the user's request the search box and the three filters were removed from the Permissions tab, so this part of task 4 of `CONNECTOR_MODULE_FEATURE.md` is not done on purpose.
- Header actions added like Claude's: a share button that copies the page link, and a menu with Refresh tools list and Connect or Disconnect. Not tested: the user asked for no testing.
- At the user's request the header's Connect button was removed (Connect is in the menu) and Remove was added to the menu, for a custom app and only for someone who may remove it. Not tested.
- At the user's request Remove ends only the person's own connection and never deletes the app; removing the app for everyone stays on the Custom apps card. Not tested.
- At the user's request an app not yet connected shows share and Add; the menu, with Refresh tools list, shows only once connected. Not tested.
- At the user's request the group dropdown's Mixed became Custom, which can be chosen and saves nothing. Not tested.
- Level buttons failed with 500 in company …558d: the Atlas cluster holds 500 of 500 collections and this company has no `ask_threads`, so ending chat grants was refused after the level had already saved. `chatGrants.endFor` now writes only when a grant exists. Not tested.
- At the user's request the connector page no longer offers Allow for this chat (button and group option). The level still exists on the server and in AI chat. Not tested.
- The page of a custom app that waits for an admin's approval (task 116) says so, instead of asking for an app to be set up. Not tested.
- Adding a custom app fails in company …558d: it has no `connector_servers` collection and the cluster is at 500 of 500.
- Confirmed (read-only probe): adding a custom app in …558d fails because `connector_servers` cannot be created (500 of 500). Database `6ae45c80a01664e0062928a8` holds 4 empty collections that nothing in `global` refers to; not dropped, waiting for the user. The route now says the database is full instead of Something went wrong. Not tested.
- 2026-12-01: with the user's yes, dropped the empty database `6ae45c80a01664e0062928a8` (4 empty collections). The cluster went from 500 to 496 collections. Adding a custom app has not been retried.
- The user found one custom app asking for approval more than once. Approving a member's new custom app now also approves that member to connect it. Not tested. Not changed: a member who did not add the app still asks at connect time.
- At the user's request the custom app card shows Tools and Rename only once the manager has connected and the app is not waiting for approval; Remove stays for a manager. Not tested.
- At the user's request connecting a custom app no longer needs approval by default (task 116, decision 2 changed). Not tested.

- 2026-12-01, the user's rule: someone blocked from **Add custom apps** (any non-admin) sees no Custom apps card, cannot connect or use a custom app, and their custom app connections are ended when an admin saves the block. The apps themselves stay. Not tested.

- 2026-12-01, the user's choice (replaces FR-45 of task 096): a custom app's tools are on as soon as someone connects, with the server's own name and description; reads run at once, writes still wait for approval. Server text now reaches the model unreviewed. Not tested; older tests of the review gate were not all updated.
- At the user's request the custom app tool review panel (`CustomServerTools.vue`) was removed; the card's Tools button opens the app's page. The review routes stay on the server, unused by the screens. Not tested.
- The card's Tools button opens the app's page on the Permissions tab. Not tested.
- 2026-12-01: each person can set a custom app tool's level (Always allow, Needs approval, Blocked). Blocked is enforced. A custom write still always waits for approval, so Always allow changes nothing for it yet; a custom read set to Needs approval is refused, since there is no card for it.
- 2026-12-01: the Inbox request notices for a custom app show its server address. A connect request made before this change has no address stored. Not tested.

- 2026-12-01, the user's change: **Add custom apps** has three settings only, and with nothing set it is **Needs approval** for Owner, Member and Guest. The Security & Permissions "Add custom apps" row no longer decides it. Not tested.

### 2026-12-01 — test round (live, as Admin in company …558d)
- Canva (connected, 43 live tools): Overview and Permissions tabs load; one tool's level saves; the Read group set to Always allow saves for all 22; Refresh tools list reloads the page and the live tool list and keeps the chosen levels; Share copies the link; Disconnect asks first and Cancel keeps the connection. Levels changed for the test were put back.
- A custom app not connected (notion): the page shows Add, its 77 tools with level buttons turned off, and says to connect first.
- Fixed: a message from an earlier action stayed beside a newer one (Tools list refreshed beside Could not copy the link, and beside a tool's saved message). Share now clears the old message, and saving a tool clears the page's message and error. connectorPage spec 17 passes.
- 2026-12-01, the user's request: the group level dropdown shows an icon beside each choice (`ConnectorLevelMenu.vue`, in place of the native select, which cannot draw icons). connectorPage spec 17 passes; seen in the running app.
- 2026-12-02, the user's request: a custom app shows the picture its address shows the world in its tile (initials when none). `customIcon.js` asks `/favicon.ico`, then the page's icon link, on the server's host and then its parent, through safeFetch (public addresses only), keeps a small PNG/GIF/JPEG/WebP/ICO or a script-free SVG as a data address on the row (`icon`, `iconCheckedAt`), and a server with none is asked again after a week. Added apps are looked at once on the next list. `safeFetch` returns `buffer` only when asked. Not run: the user said they test it themselves; `tests/connector-custom-icon.test.js` (14) passed once before that.

### 2026-12-05 — released
- Merged into `staging` in PR #1858 (build 14.47.0-beta.11) and released in v14.47.0. Search and filters on the Permissions tab were dropped at the user's request; the running-app check is the 2026-12-01 test round.
