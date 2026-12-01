---
id: 117
title: Connectors — Ask asks which app when more than one connected app fits
status: active
priority: medium
depends_on: [115]
created: 2026-11-30
---

# 117 — Connectors — Ask asks which app when more than one connected app fits

Task 3 of `CONNECTOR_MODULE_FEATURE.md`.

## Goal

When more than one connected app can do what the person asked, Ask asks which app to use before it reads or changes anything, then uses only the chosen app.

## Decisions (2026-11-30)

1. Branch `feat/task-112-connectors-ask-which-app` (commit `65f9d3ed2`, its task 112) is a reference only: nothing is merged or cherry-picked. Its design is rebuilt by hand on `staging`, the same way.
2. A question with no app chip offers every app the person has connected and can use to the pick step. An app that is not connected, unreachable or has no usable tool is skipped without a note, so a question that needs no app reads as before.
3. A question that names an app (a chip, typed or picked) offers only that app, so Ask never asks which.
4. Ask asks when the pick names more than one app that could each do the request, or when the changes it picks go to more than one app, or when a second model check of the change tools finds another app that could make the same change. It calls and files nothing then.
5. The choice is buttons under the answer ("Use Notion", "Use GitHub"); a click sends the same question again in the same chat with the chosen app as its only app chip.
6. An agent has no one to ask: a proposal whose connector changes go to more than one app is filed with the apps named in its reason and cannot be approved (409 `choose_app`). Nothing is sent; the person declines it and leaves one app ticked in the agent's settings.
7. Fitting with task 115: with no app named, only usable tools are offered, never Blocked ones; with an app named, Blocked tools are offered and shown as today.

## Scope

- `Modules/AI/askConnectors.js`: no-chip lookup of every ready app; `appId` and `APPS NAMED` in the pick message; `choose` in the pick answer; `appsThatCould` second check; `choiceOf`; a choice ends the step with nothing read or filed; rules (GitHub pull request) only for a named app; no "nothing read" notes for apps not named; `choice` in `forClient`.
- `Modules/AI/askStream.js`: a choice answers at once with `emptyCode: connector_choice` and no model answer.
- `Modules/Agents/agentConnectors.js`: `appsWrittenTo`, `appChoiceOf`, `appChoiceReason`.
- `Modules/Agents/proposals.js`: an agent's proposal for two apps names them; `approve` refuses it with `choose_app`.
- Frontend: `AskConnectorNotes.vue` choice buttons; `useAskConversation.js` keeps each turn's request and `chooseApp`; `AskPage.vue` wires it; `askWhy.js` maps `connector_choice`.
- i18n: `Ask.empty_connector_choice`, `Ask.connector_choice_label`, `Ask.connector_choice_use` (Rule 3); colours from tokens (Rule 5).
- Tests ported from the reference and fitted to `staging`: `tests/ask-connectors.test.js` (9), new `tests/agent-app-choice.test.js` (3), `frontend/tests/unit/askConversation.spec.js` (1).

## Out of scope

- Remembering a default app per person.
- Removing one app's changes from an agent proposal in the Inbox.
- The other commits of the reference branch (approve in chat, custom servers per connection).

## Acceptance criteria

- [ ] A request that fits two connected apps shows the choice, and nothing is read or filed
- [ ] Picking one app sends the same question with only that app, in the same chat
- [ ] Naming the app, or only one app fitting, asks nothing
- [ ] A question that needs no app reads as before, with no app notes
- [ ] An agent proposal for two apps names them and cannot be approved
- [ ] `npm run i18n:check` and `npm run style:check` pass; the ported tests pass
