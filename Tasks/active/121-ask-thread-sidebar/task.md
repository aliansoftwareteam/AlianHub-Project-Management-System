---
id: 121
title: Ask — thread sidebar with short AI titles
status: active
priority: medium
depends_on: [119]
created: 2026-12-02
---

# 121 — Ask — thread sidebar with short AI titles

Reference: the ChatGPT chat list (a sidebar of short chat names, opened and closed with a button at its top left).

## Goal

A person sees their Ask threads in a sidebar on the left of the Ask page, each one named by a short title the model wrote, not by the whole first question. A button on the left of the toolbar opens and closes the sidebar.

## Today

- Threads open from "Your threads" on the right of the toolbar, as a hover dropdown (`AskPage.vue`, `AskHistory.vue`).
- A thread's title is its first question, cut at 120 characters (`Modules/AI/askThreads.js` `titleOf`), so the list shows long, near-identical rows.

## Layout

```
[≡] AI                                    [Ask | Agents] [New thread] [Memory]
┌ threads ───────────┐
│ [+ New thread]     │   chat
│ Overdue tasks      │
│ Launch reminder  🗑 │   (delete shows on hover)
│ Notion xyz page    │
│ …                  │
└────────────────────┘
```

## Scope

**Server (`Modules/AI/askThreads.js`, `askStream.js`)**
- After the first answer of a new thread is saved, the configured model writes a title of 2 to 6 words, in the question's language, from the question and the start of the answer. Small token cap; spend counted under the Ask feature.
- The title is saved on the thread and sent to the open page as a `title` event on the same stream, after `done`, so the answer is never held back for it.
- A thread made before this change, whose title is still its first question, gets a model title the next time a question is asked in it.
- A title the person set (`PUT /threads/:id`) is never replaced. A thread records whether its title came from the model or the person.
- No model configured, or the call fails: the title stays the cut first question, as today. The answer and the thread are saved either way.

**Page (`frontend/src/views/Ai`)**
- A sidebar on the left, below the toolbar, lists the threads, newest first: one line each, the title cut with an ellipsis, the open thread highlighted, delete on hover (confirm, as today).
- "New thread" sits at the top of the sidebar.
- A toggle button on the left of the toolbar, before "AI", opens and closes it. Desktop: open by default, the choice remembered in the browser. Mobile: the sidebar opens over the chat and closes when a thread is picked.
- Picking a thread opens it and puts its id in the address, as it does today.
- The new title shows in the list as soon as it arrives, without a reload.
- The "Your threads" hover dropdown and its toolbar button are removed.

**Added 2026-12-02 — row menu**
- Each row has a `…` button, shown on hover, that opens a menu: Pin (Unpin on a pinned thread), Rename, Delete.
- A pinned thread goes to the top, the latest pin first, with a pin mark; unpinned threads follow by their latest question.
- Rename edits the title in place (Enter saves, Esc cancels); a renamed title is never replaced by the model's.
- `PUT /api/v1/ai/ask/threads/:id` takes `{ title?, pinned? }` (`pinnedAt` on the thread); pinned threads are kept first when the 50-thread limit prunes.
- The sidebar can be resized by dragging its right edge (180–480px); the toggle sits right of "AI".

## Out of scope

- Grouping by date (Today, Yesterday, …); search in the list.
- Titles for all old threads at once; old threads are retitled one by one as they are used.
- The thread limits (50 threads, 30 turns) stay.

## Acceptance criteria

1. Asking a first question in a new thread adds a row whose title is 2–6 words written by the model, not the question.
2. With no model or a failed title call, the row shows the cut question and nothing else fails.
3. A follow-up never changes the title; a renamed thread keeps its name.
4. An old thread titled by its question gets a model title after the next question asked in it.
5. The toggle on the left of the toolbar opens and closes the sidebar; on desktop the choice survives a reload.
6. Picking a thread opens it, highlights it and shows its id in the address; on mobile the sidebar closes.
7. Delete from the sidebar asks first, removes the row, and clears the chat if it was open.
8. Every new string is in `en.js` and backfilled; no hard-coded colour (`style:check`, `i18n:check`).
