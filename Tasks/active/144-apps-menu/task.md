---
id: 144
title: Apps menu — one left-menu item that opens every installed app
status: active
priority: high
depends_on: []
created: 2026-12-30
---

# 144 — Apps menu

## Goal

Each installed Marketplace app adds its own icon to the left menu, so the menu grows with every app. One **Apps** item takes their place, and a click on it shows every installed app.

## Scope

- An `Apps` item at the end of the rail, where the app icons are today, shown while at least one standalone app is installed and active. It is lit on the Apps page and on the page of any app without a rail place of its own.
- A page at `/:cid/apps`: icon, name and description of each installed app, a click opens it. A search box once there are seven or more, a link to the Marketplace for owners and admins, and loading, failed and empty states.
- The Pin button on an app's page still gives that app a rail place of its own. The place now has to be asked for: only a stored `true` in `ah.pluginPins` counts.
- The same rules in the phone tab bar and its More sheet, Simple mode, keyboard navigation and dark mode, for members and guests too.
- The "Standalone Apps" group leaves the More menu, since the Apps page lists the same apps. The group for feature plugins is called "Plugins", so two places are not both called "Apps".
- The back arrow of an app opened from the Apps page returns there. From anywhere else it still goes to the Marketplace.

## Out of scope

- Pins on the server: they stay in the browser, as today.
- Hiding an app from some roles. Every signed-in person of a company may open its active apps today, and that does not change.
- New apps, and the Marketplace screens.

## Acceptance criteria

- [ ] No app installed: no Apps item. One or more: one Apps item and no icon per app.
- [ ] The Apps page lists every active standalone app, also one whose manifest has no `sidebar`, and opens it with a click.
- [ ] A pinned app has its own rail place and lights that place, not Apps. Unpinning moves it back under Apps.
- [ ] Uninstalling or deactivating an app removes it from the page and the rail at once, in other open tabs too.
- [ ] Simple mode, the phone tab bar and the More sheet show Apps once.
- [ ] A member or guest sees the page without the Marketplace link.
- [ ] i18n, style, unit, build and the Marketplace browser tests pass; the first-download budget is unchanged.
