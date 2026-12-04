---
id: 109
title: Install app in My settings — the browser's install offer as a button, with instructions where a browser has none
status: active
priority: medium
depends_on: []
created: 2026-12-04
---

# Install app in My settings — the browser's install offer as a button, with instructions where a browser has none

## Goal
Chrome and Edge show an install icon in the address bar when AlianHub can be installed, but few people notice it.
Put the same offer in **Settings → My settings**, on Windows, macOS and Ubuntu, so a person can install AlianHub
as its own app from a place they look. Where the browser cannot be asked from the page (Safari, Firefox) or the
address is not secure, say what to do instead.

## Scope
- **Install app** card in My settings (`frontend/src/views/Settings/MySettings/InstallAppSection.vue`):
  - an **Install app** button while the browser holds an install offer (`beforeinstallprompt`, Chromium only);
  - otherwise one line for the state: installed just now, running as the installed app, not secure (HTTP),
    Firefox, Chromium without an offer (already installed or dismissed), Safari (File → Add to Dock), unknown.
- **Install app** button in the My settings header (`#top_section`), only while an offer is held.
- `frontend/src/serviceWorker/installPrompt.js`: `installedNow` (set on `appinstalled`) and `installState()`.
  The card, the header button and the existing profile-menu item (`InstallAppItem.vue`) share one held offer,
  so installing from any of them hides all three.
- Phones: Android Chrome, Edge and Samsung Internet get the button; every iOS browser gets the Share →
  Add to Home Screen line (iPadOS Safari reports a Mac, so `maxTouchPoints` tells it apart); Firefox on Android
  gets the ⋮ → Install line instead of the desktop Firefox line.
- i18n keys `Settings.install_*` in `en.js`, backfilled to every locale.
- Unit tests for `installState` and both entry points.

## Out of scope
- Uninstalling from the page: no browser offers an API; the person uninstalls from the app window or the OS.
- Opening the installed app from the page.
- Any change to the manifest, the service worker or the server.

## Acceptance criteria
- [x] Chrome or Edge (Windows, macOS, Ubuntu) on HTTPS or localhost, not yet installed: the card and the header
      show **Install app**; clicking opens the browser's own install dialog; after installing both buttons go and
      the card says it is installed.
- [x] Inside the installed app window the card says "You're using the installed app." and no button shows.
- [x] Firefox: no button, the Firefox line.
- [x] Safari: no button, the File → Add to Dock line.
- [ ] Android Chrome, Edge or Samsung Internet: the button shows and installs to the home screen.
- [ ] iPhone and iPad (any browser): no button, the Share → Add to Home Screen line.
- [ ] Firefox on Android: no button, the ⋮ → Install line.
- [x] Plain HTTP on a LAN address: no button, the HTTPS line.
- [x] No install pop-up on page load; the profile-menu **Install app** entry still works.
- [x] `npm run i18n:check` and `npm run style:check` pass; no new hard-coded colour or bare string.
