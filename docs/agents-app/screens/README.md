# AlianHub Agents: screens

Pictures of the agreed design, one per screen. The numbers match the screen numbers in `../PRD.md`. A picture shows one moment. The live, clickable design is at https://claude.ai/artifact/YMDtDyakXiDzhKsyHrkZo1, which only people it is shared with can open.

The texts show a made-up example: Sam from the shop Acme asks for coupon codes. Build the screens from real data, not from this example.

| Screen | Picture | Features in the PRD |
| --- | --- | --- |
| 1 | `01 Wake up your team.png`, `01b Wake up your team, awake.png` | F17 |
| 2 | `02 Connect three things.png` | F3, F4, F17 |
| 3 | `03 Meet your agents.png` | F6 |
| 4 | `04 All your teams.png` | F5, F7 |
| 5 | `05 Your team at work.png`, `05b Your team at work, needs your yes.png` | F8, F10, F13 |
| 6 | `06 Watch one agent up close.png` | F9, F10 |
| 7 | `07 What needs you.png`, `07b What needs you, change it.png` | F11 |
| 8 | `08 The finished job.png` | F15 |
| 9 | `09 What everyone did today.png` | F15 |
| 10 | `10 Make a team.png` | F7 |
| 11 | `11 What an agent may do.png` | F12 |
| 12 | `12 Apps they can use.png` | F18 |
| 13 | `13 What wakes them up.png` | F17 |
| 14 | `14 Settings.png` | F2, F4, F17, F19 |
| 15 | `15 Next to the clock.png` | F10, F13, F16 |
| 16 | `16 Ask from anywhere.png` | F10, F16 |
| 17 | `17 When they need you.png` | F11, F16 |
| 18 | `18 When work has to wait.png` | F3, F14 |

## Differences in version 1

The pictures show the whole app. In version 1, "Web browser" on screen 12, ChatGPT on screen 14, and the email, set-time and meeting wake-ups on screen 13 show as "Later" and can't be switched on. See "Scope" in the PRD.

## The look

| Part | Value |
| --- | --- |
| Font | Inter Tight (Google Fonts) |
| Night background, where the agents live | #15173D, rings #191C48, #1E2255, #262B68 |
| Light background, where you talk | #F7F6F3, text #17161C, quiet text #55535E |
| Main button | #2F3990, hover #1E2655 |
| Highlight button and "needs you" badge | #FFC24B with dark text |
| Lead | pink #F540CE |
| Researcher | cyan #43D8FF |
| Planner | violet #A79BFF |
| Writer | yellow #FFC24B |
| Checker | mint #58E0B0 |
| Done, safe | #1F6F58 |
| Never, danger | #9C1F2E |
| Focus ring | #6B5CE7 on light, #FFC24B on dark |

Each agent is a coloured face with dark eyes. Its mood shows what it is doing: ready, reading (a page with a moving line), searching (a magnifying glass), writing (lines appearing), checking (ticks), talking (a speech bubble), asking (a question mark), asleep (z) and happy (a green tick). The PRD's table "From Claude's steps to the screen" says which reported step sets which mood.

Movement: dots run along a line from the lead to a helper when work goes out, and back when it returns. With Windows animations off, nothing moves, and every state still shows in the still picture. Buttons and other things to press are at least 44 px. Text contrast is at least 4.5:1.
