---
id: 120
title: Ask — approve or decline a connected app change inside the chat
status: active
priority: high
depends_on: [115, 119]
created: 2026-12-01
---

# 120 — Ask — approve or decline a connected app change inside the chat

Task 2 of `ASK_AI_FEATURE.md`.

## Goal

The person approves or declines a change in the Ask chat, without going to the Inbox.

## Decisions (2026-12-01, from the user)

The card has four buttons: **Always allow**, **Allow for this chat**, **Approve**, **Decline**.

| Button | This request | Tool's saved level | Next time, same chat | Next time, another chat |
| --- | --- | --- | --- | --- |
| Always allow | sent | Needs approval → Always allow | runs without asking | runs without asking |
| Allow for this chat | sent | unchanged | runs without asking | asks |
| Approve | sent | unchanged | asks | asks |
| Decline | rejected, nothing sent | unchanged | asks | asks |

Confirmed by the user: **Allow for this chat** is temporary. The saved level stays as it is and only the current chat gets a grant. The grant covers that one tool of that one app, whatever the next content is; other tools in the chat still ask. It ends when the chat is deleted, the app is reconnected or the tool's level is changed.

## Already there on `staging`

- A write, and a read set to Needs approval, is filed as a proposal. Only the connection's owner can approve it (069).
- One send per approval (`claimAttempt`, status claim).
- Four tool levels and per-chat grants on the Ask thread (115).
- `ConnectorWriteCard.vue` shows what goes out and the result.
- A socket event is emitted when a proposal changes.

## Missing

- The chat shows only a note with an Inbox link, no card and no buttons.
- A turn does not store its proposal ids, so a reopened chat loses them.
- Leaving Ask for the Inbox empties the conversation.
- The card shows ids, not names.
- A per-chat grant counts only when the tool's level is Allow for this chat.
- Approving a tool at that level grants the chat without being asked to (`writes.grantChat`).

## Reference (read only)

`feat/task-112-connectors-ask-which-app`, commit `0fc55acb4`: Approve and Decline in chat, target names, result link, kept conversation. It has no Always allow or Allow for this chat. Nothing is merged or cherry-picked; what fits is rebuilt by hand.

## Scope

### Backend
1. `askConnectors.js`: a filed change returns its card, revision and the names of what it acts on.
2. `askStream.js`, `askThreads.js`: a turn stores its proposal ids; reading a thread returns each one's current card, status and result to its owner.
3. `POST /api/v2/agents/proposals/:id/approve` takes `toolPermission: "allow" | "chat"`. Owner only, signed-in person only, applied only after the send succeeded.
4. `toolPermissions.decide`: a per-chat grant also counts for a tool at Needs approval. Blocked still wins.
5. An MCP app's refusal shows the app's own sentence.

### Frontend
6. `AskApprovalCard.vue` under the answer: app, action, content (reuses `ConnectorWriteCard.vue`) and the four buttons.
7. After a decision: Sent with the returned link, the app's refusal reason, or Declined. Buttons go away.
8. A decision in the Inbox updates the chat card through the socket event.
9. The conversation stays after visiting the Inbox.
10. The waiting note and answer text no longer say only "in the Inbox".

## Out of scope

- Plan changes cards (`AskPlanCard.vue`).
- Approval buttons in the Inbox (it keeps Approve and Decline).
- Editing a change from the chat (it stays in the Inbox).
- Agent runs and outside MCP clients.

## Assumptions (until the user says otherwise)

1. A tool already saved as "Allow for this chat": plain **Approve** in the chat grants nothing. The Inbox behaves as today.
2. The send fails after **Always allow** or **Allow for this chat**: nothing is changed or granted.
3. A second card of the same tool already waiting still needs its own click.
4. No read showed the name behind an id: the card shows the id and says the name is not known.
## Acceptance criteria

- [ ] A write request shows a card with four buttons in the chat
- [ ] Each button behaves as in the table above
- [ ] Approve shows the result and the link; a refusal shows the app's reason
- [ ] Decline sends nothing
- [ ] Another member cannot approve; a second approval is refused
- [ ] A decision in the Inbox updates the chat, and the other way round
- [ ] The card shows the correct state after a reload
- [ ] Scoped backend and frontend tests, `i18n:check` and `style:check` pass
