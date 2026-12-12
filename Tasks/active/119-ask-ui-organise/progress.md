# 119 — progress

- [x] Split AskPage into AskComposer, AskThread, AskHistory, AskBacklog
- [x] Docked composer, regrouped controls, toolbar and empty state
- [x] Project scope moved into the + menu, with a removable chip
- [x] i18n, style and lint checks; Ask unit specs
- [x] Browser check: desktop, 375px, light and dark
- [ ] Answer card, sources and plan card with a real model reply
- [ ] Keyboard pass over the + menu and popovers

## Last step

2026-12-01: implemented, not committed. The local OpenAI account has no credits, so no real answer was seen.

## 2026-12-01: hover and mobile

- Hover opens the +, project, Model and History lists only for a mouse on a screen that can hover (`askPointer.byMouse`); a phone or tablet opens them with a tap.
- Below 768px: one sticky toolbar row with icon buttons; one composer row with a mode picker (`ask-mode-pick`) instead of the three tabs, Model as an icon and Send as an arrow; answer actions as icons; hero sub line and the chat's scope note hidden; suggestion cards in one column of compact rows. Labels stay for screen readers.
- Touch screens (`pointer: coarse`): composer, toolbar and answer buttons at least 40px.
- History was already a dropdown under the toolbar (someone else's change); it was kept and made mouse-only on hover rather than turned into a full sheet.
- Checked at 375px (empty and chat, mode picker), 768px and 1366px. Ask specs: 122 pass.

## 2026-12-05 — released
- Merged into `staging` in PR #1858 (build 14.47.0-beta.11) and released in v14.47.0. Still open: the answer card with a real model reply and the keyboard pass.
