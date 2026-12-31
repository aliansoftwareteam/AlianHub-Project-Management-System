# Progress: Apps menu

## Checklist

- [x] Apps item and the pin rule (`navItems.js`, `shellState.js`, `store/Plugins`)
- [x] Apps page and its route
- [x] Back arrow of an app returns to Apps when it was opened from there
- [x] Texts and translations
- [x] Unit tests, and a browser test in a workspace of its own
- [x] Looked at on desktop, on a 390 px phone, in dark mode, in Simple mode and as a member
- [x] Merged into staging: [PR 1935](https://github.com/aliansoftwareteam/AlianHub-Project-Management-System/pull/1935), build 15.5.0-beta.3

## Last step

Merged into `staging` on 2026-12-31.

## Blockers

None.

## Log

### 2026-12-30

- Task created from the request for one Apps item in place of an icon per app.
- Default changed: an app has a rail place only while its stored pin is `true`. Before, every app without a stored `false` had one.
- Simple mode kept an app on the rail once it was opened. That person now sees Apps there instead; a pin the person set shows the app itself.
- An app whose manifest has no `sidebar` was in no menu at all. It is now on the Apps page, and its Pin button works.
- The rail keeps its order, so on a short window Apps is reached by scrolling the rail, as the app icons were.
