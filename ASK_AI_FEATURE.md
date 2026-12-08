# ASK_AI_FEATURE

| #   | Task                           | Who uses it         |
| --- | ------------------------------ | ------------------- |
| 1   | Organise the Ask feature UI    | Anyone who uses Ask |
| 2   | Approval inside the Ask screen | Anyone who uses Ask |

---

## Task 1: Organise the Ask feature UI

### Goal

The Ask screen is clear and well arranged, so the user finds the input, the answer and the actions easily.

### Scope

- One clear order: conversation first, input box below it.
- Group the input controls: scope and apps together, modes (Ask, Research, Plan changes) together, Send or Stop on its own.
- App chips, sources and notes sit with the answer they belong to.
- Suggestion cards and the task summary show only on an empty chat.
- Works on desktop and mobile widths, in light and dark theme.

### Out of scope

- No change to what Ask can answer or do.

### Rules

- Every visible string uses i18n.
- Every colour comes from a token.

### Done when

- [ ] A long conversation keeps the input box easy to reach.
- [ ] No control overlaps or is cut off at mobile width.
- [ ] `npm run i18n:check` and `npm run style:check` pass.

---

## Task 2: Approval inside the Ask screen

### Goal

The user approves or declines a change in the Ask chat, without going to the Inbox.

### Scope

- The approval card shows under Ask's answer.
- The card shows the app, the action and the exact content that will be sent, with names instead of ids.
- Buttons: **Approve** and **Decline**.
- After approval, the card shows the result and the link the app returned.
- If the app refuses, the card shows the app's reason.
- The same request still shows in the Inbox. A decision in one place updates the other.

### Rules

- Only the owner of the connection can approve.
- Nothing is sent before approval, and it is sent only once.
- The conversation stays after the user visits the Inbox and comes back.

### Done when

- [ ] A write request shows a card in the chat.
- [ ] Approve performs the change and shows the result link.
- [ ] Decline changes nothing.
- [ ] The card shows the correct state after a reload.
