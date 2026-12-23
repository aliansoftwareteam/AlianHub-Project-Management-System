---
id: 137
title: AlianHub Agents — moving faces that show who is working
status: active
priority: medium
depends_on: [136]
created: 2026-12-23
---

# AlianHub Agents — moving faces that show who is working

Harmit asked (2026-12-23, through the step 1 session): keep the clean look, but give the agents artwork that moves, such as eyes that blink while an agent is doing something, so you can see at a glance who is working. Build on `feat/agents-app-step-1` once he has picked a look and said OK.

## Goal

Every agent gets a small face. It moves while the agent works and is still when it doesn't. One look at the team, the tray window or a pop-up shows who is busy, who needs you, who is asleep and who is done. This brings back the PRD's faces (F8.1) inside the clean look.

## Scope

**The face**
- It takes the round letter avatar's place, at the same sizes (24, 30, 44 and 64 px) and in the same places.
- It is made of plain elements and CSS, with no image files, no new package and nothing from the web. Every colour is a custom property in the `:root` block of `agents-app/renderer/styles.css`.
- One helper draws it for every window. Today's `avatarNode` and the tray window's own `avatar` both use it.
- The look: Harmit picked "Little robots" on 23 December and then sent a picture of what he means:
  - a soft, glossy shape in a bright colour, with simple dark eyes;
  - every agent has its own shape and colour;
  - no visor, antenna or mouth, except a small mouth while talking.
  The lead is always the blue one. The picture sets the style only. The shapes and colours here are our own.

**What each state looks like**

| State | Eyes | Moves |
| --- | --- | --- |
| Ready | open | no |
| Reading | blink, read from left to right | yes |
| Searching | blink, look around | yes |
| Writing | blink, look down along the line, small nod | yes |
| Checking | narrowed, sweep from side to side | yes |
| Talking | blink, a small mouth moves | yes |
| Asking you | wide open, looking up, amber ring, a small hop every few seconds | yes |
| Asleep | closed | no |
| Done | happy | one small hop on arrival, then still |
| Off | flat, the body turns grey | no |

Agents don't blink at the same moment. The pill with its icon and word stays next to the face, as now.

**Where faces appear**
- Team at work (screen 5) and the tray window (15).
- One agent up close (6), What needs you (7) and the pop-up (17).
- The talk panel.
- First start (1): the sleeping faces open their eyes with a blink when you press "Wake them up".
- Meet your agents (3) and its try-out line, All your teams and Your agents (4).
- What an agent may do (11). Each tab shows its face and the agent's name, because faces alone don't tell the agents apart.
- Today (9), with still faces.

**When faces move** (PRD F8.2–F8.4)
- A face moves only while its agent is busy or asking.
- It changes within half a second of a reported step.
- It stops, like the dots, after 3 minutes without a step ("Taking longer than usual").
- Nothing moves when Windows animations are off or reduced motion is asked for. This holds in every window.
- In a still picture, the eyes and the pill still tell every state apart.

## Out of scope

- The app's icon next to the clock in the taskbar. It stays as it is.
- Other new behaviour, other screen changes, the server and the web app.
- A new demo video.
- Push, tags, PRs. `time-tracker-app/`.

## Decisions taken

- **Only `transform` and `opacity` move**, so the movement runs on the graphics card. The team view keeps its frame probe at 50 frames a second or more.
- **The night look's faces are not reused.** Those were the big cartoon shapes Harmit turned down on 22 December.
- **An agent's shape and colour come from its name**, so it looks the same on every screen and in every window. Two helpers seldom share both. Their names stand beside them almost everywhere.
- **Faces stay hidden from screen readers.** The pill and the line already say what each agent is doing.
- **No new words are expected.** Names on the tabs are data. Any word that is needed goes through `agents-app/locales/en.json`.
- **No real Claude jobs.** Everything is checked with made-up steps, as in the earlier screenshot checks.

## Acceptance

- [ ] Commits, in this order:
  - this file;
  - the face, its states and the colour variables;
  - the screens, in a few groups;
  - the tests;
  - the docs.
- [ ] The face helper is tested. The tests cover:
  - which state gives which look;
  - which states move;
  - the sizes;
  - stillness when motion is off, and after 3 minutes without a step, in the main window and in the tray window.
- [ ] Every window with faces is pictured. Two short recordings, of the team at work and of the tray window during a made-up job, are saved outside the repo and shown to Harmit.
- [ ] Still pictures with animations off tell every state apart.
- [ ] The frame probe shows 50 frames a second or more with six agents moving.
- [ ] The eyes have a contrast of at least 3:1 against the face. Text contrast stays at least 4.5:1.
- [ ] App tests and lint pass.
- [ ] The look section of `docs/agents-app/screens/README.md` describes the faces and when they move.

## Resources

- The preview shown to Harmit in the session: the two looks, both colour choices, every state, and a made-up job playing in a copy of screen 5.
- The picture Harmit sent in the session on 23 December: a gallery of soft, colourful agent shapes with simple eyes. It is not kept in the repo, because it shows another product.
- `docs/agents-app/screens/clean-design.html` — the clean look this sits in.
