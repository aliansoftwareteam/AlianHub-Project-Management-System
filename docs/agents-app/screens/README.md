# AlianHub Agents: screens

Pictures of the agreed design, one per screen. The numbers match the screen numbers in `../PRD.md`. A picture shows one moment. The pictures still show what each screen holds, but not the look: since 22 December 2026 the app has the clean look in `clean-design.html` (see "The look" below). The live, clickable design of the earlier night look is at https://claude.ai/artifact/YMDtDyakXiDzhKsyHrkZo1, which only people it is shared with can open.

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

The reference is `clean-design.html` in this folder: open it in a browser. Its preview loads icons from the web; the app carries its own.

| Part | Value |
| --- | --- |
| Font | Segoe UI Variable, then the system font. Weights 400 and 500, sentence case. Titles 18 to 20 px, body 14 px, quiet text 12 to 13 px |
| Page | #F6F6F4 |
| Cards, rail and talk panel | white #FFFFFF with 1 px hairlines rgba(0,0,0,0.09); quiet boxes #F1F1EF |
| Corners | 12 px on cards, 8 px on buttons and fields |
| Text | #1A1A1A, quiet text #5F5F5F and #6B6B6B |
| Accent: the open rail item, counts, links and the focus ring | #185FA5 on #E6F1FB |
| Main button, one per view | #191919 with white text, hover #333333. Other buttons are outlined or plain |
| Working | #3B6D11 on #EAF3DE |
| Asking you, waiting | #854F0B on #FAEEDA |
| Failed, danger | #A32D2D on #FCEBEB |
| Done | #5F5F5F on #F1F1EF |
| Focus ring | 2 px #185FA5, 2 px away from the control |
| Faces | Ten soft shapes with dark eyes #1B1B1F: the lead blue #5B9DF5, helpers in eight bright colours, grey #DADAD6 when off |

Every colour is a CSS custom property in one place: `:root` in `agents-app/renderer/styles.css`. There are no soft shadows and no dark surfaces. The faces are the only place with a gradient: a soft shine across each face.

Each agent has a face (task 137): a soft, glossy shape in a bright colour with two dark eyes, drawn by `agents-app/renderer/faces.js`. The shape comes from the agent's name, so an agent looks the same in every window. The lead is always blue; a helper takes one of eight other colours from its name, and the seven usual helper names (Researcher, Planner, Writer, Checker, Reviewer, Scout, Editor) each get their own shape and colour. An agent that is off turns grey. The first-start screen shows a made-up team of five.

What an agent is doing shows twice: in its eyes, and as a pill with an outline icon and a short word. The PRD's table "From Claude's steps to the screen" says which reported step sets which word. The icons are Tabler outline icons (MIT licence), kept with their licence in `agents-app/renderer/icons.js`.

| Word | The face |
| --- | --- |
| Ready | Eyes open |
| Reading | Eyes move along a line |
| Searching | Eyes look around |
| Writing | Eyes look down and step along; the face nods |
| Checking | Narrowed eyes sweep from side to side |
| Talking | A small mouth opens and closes; the face bobs |
| Asking you | Wide eyes and an amber ring; the face hops every few seconds |
| Asleep | Closed eyes |
| Done | Smiling eyes, and one small hop |
| Off | Flat eyes on a grey face |

Movement: on screen 5, helpers sit under the lead on thin connectors. Green dots run down a connector from the lead to a helper when work goes out, and grey dots come back when it returns. Faces move where an agent is at work: the team at work, the close-up, the tray window, the question on screen 5 and the pop-up. While working, talking or asking, a face also blinks every few seconds, each at its own moment. Everywhere else a face shows its state but keeps still. Only transforms move, so six moving faces keep the screen at its full frame rate. With Windows animations off, or after 3 minutes without a step, nothing moves, and every state still shows in the still picture: each one has its own eyes. Buttons and other things to press are at least 44 px, taller than the 34 px of the preview. Text contrast is at least 4.5:1, and the eyes are at least 3:1 against every face colour.

Times are in 24 hours everywhere, as on the pictures ("until 21:00"), whatever clock the computer uses. Quiet hours are chosen from a list of half hours, because Windows' own time field follows the computer's language and may show 12 hours.
