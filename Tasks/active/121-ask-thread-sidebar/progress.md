# 121 — progress

## Checklist

- [x] Server: model title for every new thread (`askThreads.nameThread`), after the answer (`title` stream event) and for a thread saved with no answer (`title` in the JSON reply); `titleBy` on the thread (`question`, `model`, `person`)
- [x] Server: a question-titled or unnamed thread is named on its next question; a person's name is never replaced
- [x] Page: left sidebar below the toolbar (`AskHistory.vue`), toggle before "AI", New thread at its top, delete on hover
- [x] Page: closed by default and never remembered: it is closed again after a refresh, a new sign-in or a change of tab; on a phone it lies over the chat and closes on pick, Esc or a tap outside
- [x] Page: hover dropdown removed; the toolbar's New thread shows only while the sidebar is closed
- [x] i18n keys `Ask.threads_show`, `Ask.threads_hide` added and backfilled; `style:check` 0 findings on the two files
- [x] Toggle right of "AI"; sidebar width dragged from its right edge (`localStorage` `ask.threadsWidth`)
- [x] Row `…` menu: Pin / Unpin, Rename, Delete; pinned on top; `PUT /threads/:id` takes `pinned` (handler renamed `updateThread`)
- [x] Fix: a chip picked from `@` goes when its name leaves the question (`withNamedChips`)
- [x] Pinned section under New thread (folds, choice kept in `localStorage` `ask.pinnedOpen`); a pinned row unpins from its hover pin button
- [x] Delete asks in a designed dialog (`AskDeleteDialog.vue`) instead of the browser's `confirm`
- [x] Shortcuts (`ask` group in `composable/shortcuts.js`): F focus, Ctrl+Shift+O new, Ctrl+Shift+S sidebar, ↑/↓/Enter in the sidebar, F2 rename, Ctrl+D delete on a row, Esc stop; the box takes the focus when Ask opens (not on touch screens)
- [x] Tests run 2026-12-02 (related only): frontend 29 spec files, backend 11 files, 8 convention files
- [x] Rule 4: the PUT body changed, so `npm run api:doc` goes in the docs PR after merge
- [ ] Live check in the browser

## Last step

2026-12-02: built, not tested, not committed.

## Log

### 2026-12-02
- The user asked for a ChatGPT-style thread sidebar with short AI titles; it opens on the left below "AI", with its toggle on the left.
- Defaults taken where the user did not answer: the hover dropdown is removed, old threads are retitled as they are used, a plain list with no date groups.
- The user asked that every new thread gets an auto title, so a thread saved without an answer (a change waiting for approval, a Blocked tool) is named too.
- The name is one extra small model call (24 tokens out), counted as Ask spend. A failed call leaves the cut question, and the next question tries again.
- Backend tests that count `chat` calls on a new thread may now see two calls (answer, then name): `tests/ai-ask-threads.test.js`, `tests/ask-connectors.test.js`, `tests/ask-approvals.test.js`, `tests/ai-profile.test.js`.
- `askConversation.spec.js`: the hover test was replaced by one for the title event.
- `/` skills (2026-12-02): the list had 16 skills on the API but the page showed "No skills in this workspace yet" because the first load stalled behind a busy dev server and nothing asked again. Now: "Loading skills…" while it loads, `/` asks again when the list is empty, the list shows every skill (it scrolls), and a picked skill puts its name in the question, highlighted, and goes when the name is cut. A retry of a turn keeps its skill.
- Test pass 2026-12-02, bugs fixed: Esc closing the Model/Mode popover also stopped the answer; focus was lost after Pin or a cancelled Delete from the row menu; on a phone a tap in the delete dialog closed the sidebar; with 50 pinned threads a new thread was pruned right after it was saved (`pruneThreads` now keeps it); a citation like `[OPS-1]` could stay in a model title (`cleanName`).
- Tests updated for the change, not for a bug: the `?` sheet group list (+ask), the thread list shape (+pinnedAt), and the stream tests that took the last event as `done` (the test model now returns no name). New: 9 backend tests (naming, pin, limit), 2 frontend keyboard tests.
- Not ours: `tests/conventions/plain-words.test.js` fails here because `core.autocrlf=true` checks the baseline out with CRLF.
- Pin did not work for the user: the API on port 4000 had run since 09:12 and `askThreads.js` changed at 10:06, so the old handler answered `title_required`. It needs a restart.

### 2026-12-05 — released
- Merged into `staging` in PR #1858 (build 14.47.0-beta.11) and released in v14.47.0. `api:doc` went in PR #1864. Still open: the live check in the browser.
