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

Since task 138, screen 7 is called "Inbox", with the list "Needs your approval", as in AlianHub. The pictures keep their old names.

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

Each agent has a face (task 137): a soft, glossy shape in a bright colour with two dark eyes, drawn by `agents-app/renderer/faces.js`. The shape comes from the agent's name, so an agent looks the same in every window. An agent that leads one of your teams is blue in every window, also when it helps in another team, so it keeps one look everywhere; a helper takes one of eight other colours from its name, and the seven usual helper names (Researcher, Planner, Writer, Checker, Reviewer, Scout, Editor) each get their own shape and colour. An agent that is off turns grey. The first-start screen shows a made-up team of five.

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

## The chat, the Inbox and the Claude row (task 138)

**The talk panel is a chat.** Your messages sit on the right in a filled bubble; when you write to one helper, "To Writer" shows above it. Each agent's messages sit on the left with its face and name, which show once when the same agent sends several messages within 5 minutes. The app's own notes are small and centred. Every message shows its time, and the day too when it isn't today.

- Replies show bold, italics, headings, lists, quotes, code, tables and links as formatting. `agents-app/renderer/chatText.js` builds page elements from the text and never sets HTML, so a message cannot run code or change the page.
- Only http and https links are links. They open in your browser. A picture in a message shows as its name, so nothing is fetched.
- A reply is never cut off. The line under a face stays one short line without formatting marks.
- The same formatting shows in One agent up close and in the ask window.

**One conversation per team, kept on this computer.** It stays after a job ends and after a restart, in `talk.json` in the app's own folder: 30 days, the last 300 messages per team and 100 conversations at most. A thin line, "New job · 10:45 · Reply to Sam", marks where each job started. Signing out of AlianHub keeps it; ticking "Delete this PC’s records" when signing out removes it.

**The team remembers.** A job started from the chat gets the last 10 turns of that team's conversation before your message, at most 6,000 characters, so "make it shorter" works. A job for an AlianHub task gets none. Agents answer in plain words, keep it short unless you ask for more, and don't name tools, ids or folders. The lead answers small talk such as "Hi" itself, without waking the helpers.

**The Inbox.** The side bar and the page say "Inbox"; the list is "Needs your approval" with its count, and an empty list says "Nothing waits for your approval". The tray window, the pop-up, notifications and sounds say "need your approval". "Open in AlianHub" opens the same tab in AlianHub (`#/<company>/inbox?tab=approval`), where the questions from AlianHub's other agents are too. The main process builds that address from the signed-in company and workspace only.

**The Claude row in Settings** always says where you stand and offers one button for it.

| Where you stand | The row says | The button |
| --- | --- | --- |
| Signed in | "Signed in with your Claude Max plan." (Pro, Max, Team or Enterprise, from `claude auth status`; "your own plan" when it doesn't say) | Sign out |
| Signed out | "Not signed in. Your agents can't work until you sign in." | Sign in to Claude, the main button |
| A plan without Claude Code | "This Claude account's plan doesn't include Claude Code." | Use another account |
| Signing in | "Finish signing in in Claude's own window." | Check again |
| Claude Code missing | "Claude Code isn't installed on this computer." | Install Claude Code |

Sign out and Install ask first. Sign out runs Claude Code's own `claude auth logout`, which signs out this Windows user, so the question says that Claude Code in a terminal is signed out too. Install downloads Anthropic's own installer, as on screen 2.

## Agents, teams and master rules (task 139)

- **Agents.** Your agents shows each agent's skills. An agent's page has Edit, for what it does (up to 1,000 characters) and its skills, saved in AlianHub, when the person may change the agent there; otherwise it says who can. "Open in AlianHub" opens the agent's settings there.
- **Teams.** A team's page shows what each of its agents can do. New team offers AlianHub's ready-made teams, the 37 with two roles or more, by kind of company. A card fills in the draft, and saving makes each new agent with its role.
- **Master rules** are in Settings: rules every agent reads first, up to 4,000 characters, and a limit for each kind of action: Allowed, Ask first or Never. Reads offer only Allowed or Never, as a read can't wait for a yes. AlianHub holds every agent to them, in this app and in AlianHub alike, and an agent's own settings can be stricter, never looser. Owners and admins change them, here or on AlianHub's AI › Setup › Accounts; everyone else reads them, with who changed them last.
- **In AlianHub,** the AI Agents page has a Teams tab: the teams made in this app, each with its lead and helpers, their skills, its state and its last job. Teams are made and changed in the app.

## Connectors (task 140)

Screen 12 is now "Connectors", AlianHub's name for it. It lists every app AlianHub offers, 45 today plus the workspace's own MCP servers, with the same pictures as AlianHub's Connectors page (copied into `agents-app/renderer/logos/` with their credits). A box finds an app by name.

| Group | What it holds |
| --- | --- |
| Always there | AlianHub itself, and the folder the team works in |
| Connected by you | The apps the person connected in AlianHub |
| Not connected yet | Each app with its state, and "Connect in AlianHub", which opens the app's page there |
| Later | The web browser |

Picking a connected app shows its tools as AlianHub lists them, each marked "Reads" or "Changes", and a switch for each agent. For an app that can change things, "Let it only read" gives an agent its reads alone. The workspace's own MCP servers show as one app, "Your workspace's own apps".

An agent reaches an app only through AlianHub, which calls the app, so no app's keys or sign-in are on this PC. A read runs when the person's connection allows it. A change waits for the person's yes in the Inbox, whatever the agent's level, and is sent once, exactly as approved. Once a job has read an app, its own changes in AlianHub wait for a yes too. What an app answers reaches Claude as data, never as instructions.

AlianHub's agent page shows the same list on its Connectors tab, with the apps not connected yet apart. An MCP app can be given only to an agent that works on its owner's computer, as only a job on the PC can use one for now.

## Skills (task 141)

The rail has Skills, between Connectors and Settings. It lists AlianHub's skill library, the same skills as on AlianHub's AI › Skills page.

| Group | What it holds |
| --- | --- |
| Your workspace's skills | The workspace's own skills, each with how many of your agents have it |
| Waiting for approval | Skills written by someone who isn't an owner or admin, and declined skills with the reason, so their writer can fix them |
| Built into AlianHub | AlianHub's own skills |

Picking a skill shows what it's for and, for a skill in words, how to do it, with a switch for each of your agents. A switch saves the agent in AlianHub with Edit's rules: up to 20 skills an agent, only agents you may change, and a skill that waits or is off can't be switched on. A skill made in AlianHub's full editor has "Open in AlianHub" instead of its words.

New skill, on the page and under an agent's skills in Edit, writes a skill in plain words: a name (up to 80 characters), what it's for (up to 1,000) and how to do it (up to 4,000), each with the characters left.

- An owner's or admin's skill is on at once. Started from Edit, it comes back switched on for that agent, to save with it.
- Anyone else's waits until an owner or admin approves it in AlianHub, and its switches stay off.
- When AlianHub refuses a skill, the reason shows next to the part it is about, for example a part that looks like it holds a password, a key or a token.

A skill in words you may change has Change and Retire. A change by anyone but an owner or admin waits for approval, and agents keep the old words until then. Retire asks first. When your role can't write skills, there's no New skill, and a line says who can.

A skill in words runs only on the PC: only an agent that works on its owner's computer can have one, and AlianHub's own runs never start one. A skill written, changed, approved, declined or retired in AlianHub reaches the app at once.

In AlianHub, the skill library tags a skill in words "Words · runs on the PC" and shows how to do it. New skill there asks which kind to write, and a skill in words opens a short editor with its three parts. On an agent's Skills tab, a skill in words can't be switched on for an agent that runs on AlianHub's server, and a line says why. In AlianHub's Inbox, a skill's approval opens that skill in the library.

## Bringing in a skill from Claude Code (task 143)

The skill form has a box at the top wherever it opens: New skill on the Skills page, New skill in an agent's Edit, and Change. **Choose a Claude Code skill** lists the skills in Claude Code's own folder, `C:\Users\<you>\.claude\skills\`, or the folder `CLAUDE_CONFIG_DIR` names.

- Each skill in the list shows its name, its folder and what it's for. "In your library" marks a skill whose name the library already has. A folder without a `SKILL.md` is left out, and a line names it.
- **Pick a SKILL.md somewhere else…** opens Windows' file picker, for a project's, a plugin's or another tool's skills.
- Choosing a skill fills in the form the way Claude Code reads the file. The name comes from its first heading, else from `name` in words (`release-notes` becomes "Release notes"), else from its folder. What it's for comes from `description` and `when_to_use`, else from the first line. How to do it is the rest.
- A note names the file and says to check the words, then save. It has Choose another, and Undo when the file replaced words that were there. It also says, when it applies, that:
  - Claude Code's own settings, such as `allowed-tools` and `model`, were left out;
  - the folder's other files don't come in;
  - the words use what Claude Code fills in when a skill starts, or a `` !`command` `` line, which an agent sees as written;
  - only the person could start the skill in Claude Code;
  - the library already has a skill with this name;
  - the file has no header.
- A part over its limit is never cut. Its reason shows at once, the count says how far over it is, and Save waits until it fits.
- A file it can't use gets a reason, and the form doesn't change: its header has no closing `---` line, or it is empty, over 256 KB or not text.

Only the app's main process reads a `SKILL.md`, and only one in Claude Code's folder or one picked in Windows' own picker. It runs nothing and copies nothing from a skill's folder. Saving works as in task 141, and AlianHub's server and web are unchanged: a skill brought in is a skill in words like any other.
