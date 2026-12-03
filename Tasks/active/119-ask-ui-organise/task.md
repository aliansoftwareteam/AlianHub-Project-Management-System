---
id: 119
title: Ask — organise the screen in a Claude-style layout
status: active
priority: medium
depends_on: []
created: 2026-12-01
---

# 119 — Ask — organise the screen in a Claude-style layout

Task 1 of `ASK_AI_FEATURE.md`. Reference: the Claude composer (a `+` menu, a segmented mode control, model, mic and send on one row).

## Goal

The Ask screen is clear and well arranged, so the user finds the input, the answer and the actions easily.

## Today (`frontend/src/views/Ai/AskPage.vue`)

- The hero and Ask/Agents tabs stay on screen during a conversation.
- The input box is inside the scrolling column, so it moves down as the conversation grows.
- Seven controls sit in one wrapping row: scope, Research, Plan changes, Skills, Model, Voice, Send.
- The task summary (counts, cards, routing panel) shows even during a conversation.

## Layout

Empty chat:

```
Ask                                      [Ask | Agents] [History] [Memory]
                 (glyph)  headline
        ┌────────────────────────────────────────────┐
        │ Ask anything…                              │
        │ [+]  [Ask|Research|Plan]                    │
        │                         [Model ▾] [mic] [→]│
        └────────────────────────────────────────────┘
          suggestion cards
          task summary
```

Conversation:

```
Ask                      [Ask | Agents] [History] [New question] [Memory]
  ┌ scrolls ─────────────────────────────────────────┐
  │                              question + @ chips  │
  │ answer card (sources, actions)                   │
  │ plan card / app choice / app notes               │
  └──────────────────────────────────────────────────┘
  ┌ docked ──────────────────────────────────────────┐
  │ composer                                         │
  └ scope note ──────────────────────────────────────┘
```

Composer groups:

| Group | Controls |
| --- | --- |
| Scope and apps | `+` menu (project scope, mention an app, task or doc, Skills); a chosen project shows as a removable chip |
| Modes | Ask, Research, Plan changes as one segmented control |
| Model and voice | Model chip, mic as an icon button |
| Submit | Send or Stop, alone at the right end |

## Scope

1. Split `AskPage.vue` into `AskComposer.vue`, `AskThread.vue`, `AskHistory.vue` and `AskBacklog.vue`, with no behaviour change.
2. Conversation scrolls, composer is docked below it. New content scrolls into view only when the user is already at the bottom.
3. Regroup the composer controls as above. The `@` and `/` typing shortcuts keep working.
4. Move the Ask/Agents tabs, History and New question into the toolbar.
5. Show the hero, suggestion cards and task summary only on an empty chat.
6. Keep each turn's chips, sources, plan card and app notes in one block under its question.
7. Mobile: composer sticks to the bottom (below 768px the page itself scrolls), mode control wraps to its own row, menus and popovers open upward and fit the screen width.
8. Check light and dark theme.

## Out of scope

- No change to what Ask can answer or do. No file upload, web search or other new entry in the `+` menu.
- The approval card inside the chat (task 2 of `ASK_AI_FEATURE.md`).
- The AI sidebar and the content of the Agents tab.

## Rules

- Every visible string, `title` and `aria-label` uses i18n; run `npm run i18n:backfill` after adding keys.
- Every colour comes from a token.
- Existing `data-test` names and the `#land-q` id stay.

## Acceptance criteria

- [ ] A long conversation keeps the input box visible and usable.
- [ ] Suggestion cards and the task summary are gone once the chat has a turn, and return on New question.
- [ ] No control overlaps or is cut off at 375px width.
- [ ] The mode control, `+` menu and popovers work from the keyboard.
- [ ] `npm run i18n:check` and `npm run style:check` pass.
- [ ] `askComposer`, `askConversation`, `askConnectors`, `askPlan` and `aiAskHome` unit specs pass.
- [ ] Screenshots of desktop and mobile, light and dark.

## Mobile layout (built 2026-12-01 on the user's go-ahead)

Seen at 375px: two header rows (AI section tabs, then the Ask toolbar, which wraps); the toolbar scrolls away in a chat, so History and New thread are out of reach; the hero takes a third of the screen; the composer uses two rows of controls; the scope note and the answer actions take extra rows.

Below 768px only; the desktop layout stays as it is.

1. Toolbar: one row that stays at the top in a chat. Ask | Agents stays; History, New thread and Memory become icon buttons with labels for screen readers.
2. Empty chat: a smaller hero without the sub line; suggestion cards in one column of compact rows.
3. Composer: one row of controls: `+`, Ask | Research | Plan changes, model as an icon, mic, and Send as an arrow icon.
4. Scope note: hidden in a chat; shown on an empty chat only.
5. Answer actions: icon buttons (Copy, Make a task, Create a doc, Why this answer) with labels for screen readers.
6. History: opens as a full-width sheet over the chat, closed with a button or by picking a thread.
