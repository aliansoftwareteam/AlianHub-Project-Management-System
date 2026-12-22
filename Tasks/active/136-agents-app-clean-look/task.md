# AlianHub Agents — the clean look, and the two open items

Harmit approved the clean mockup (2026-12-22, through the step 1 session): "Yes, build it". Build it on `feat/agents-app-step-1`, with Opus 5.5 at max effort, and Opus 5.5 for the app's real test jobs. No OK needed before building.

## Goal

Every screen and small window of the Windows app gets the look of `docs/agents-app/screens/clean-design.html`, the approved mockup of three screens (team at work, needs you, first start). Behaviour, words and keyboard paths stay as they are. Two open items from the last batch are fixed.

## Scope

**Screens:** welcome, connect, meet, all teams, team at work and needs your yes, one agent up close, needs you and change it, the finished job, today, make a team, what an agent may do, apps, wake-ups with the quiet-hours clock, settings, the tray window, ask from anywhere, pop-ups, work has to wait, and the help page.

**The look:**
- **Surfaces:** light only. White cards on a very light neutral page. 1px hairlines at about 9% black. Corners 12px on cards, 8px on controls. No gradients, no heavy shadows, and no dark navy, including first start's right-hand panel and the quiet-hours clock.
- **Colour:**
  - One blue accent (#185FA5 on #E6F1FB), only for the selected rail item, counts, links, the lead's avatar and the focus ring.
  - One primary button per view, near-black with white text. Every other button is outline or ghost.
  - Status pills in soft tints, with text in the dark shade of the same colour: working is green, done neutral, asking or waiting amber, failed red.
  - Every colour is a custom property in one `:root` block of `agents-app/renderer/styles.css`.
- **Agents:**
  - Round letter avatars with the name's first letter. The lead uses the accent tint; helpers are neutral.
  - No faces or mascots.
  - Each mood from the PRD's table "From Claude's steps to the screen" shows as a small outline icon and a short status word: reading, searching, writing, checking, talking, asking, asleep, done.
- **Rail:**
  - White, with a hairline right border and the app name at the top.
  - Outline icons with labels. The Needs you count is an accent pill.
  - New team is a quiet secondary button at the bottom.
- **Type:**
  - Segoe UI Variable, then Segoe UI and system-ui. Two weights (400, 500), as in the mockup. Sentence case.
  - Titles 18–20px, body 14px, secondary text 12–13px.
  - Inter Tight goes.
- **Icons:**
  - Tabler outline icons (MIT), drawn as inline SVG from one file with the licence note.
  - No icon font, no CDN, no new package.

**The two fixes:**
1. **Comment filler:** a job's instructions say that its final answer is the comment itself, with no opener such as "The task asks… so here is the answer". Asked for change jobs; the real check showed every job doing it, so the rule is in every job's instructions.
2. **Talk panel in solo jobs:** in a job with one agent and no team, messages from the talk panel reach that agent the same way they reach the lead in a team job. The person also needs a way to get there: the Teams page shows the running job, and the tray's Open shows it.

## Out of scope

- New behaviour other than the two fixes. Changes to the web app or the server, apart from what a fix needs.
- The docs site's own theme. The help page is drawn by it; only its words are checked against the new look.
- Push, tags, PRs. `time-tracker-app/`.

## Decisions taken

- **Controls stay at least 44px tall** (PRD quality rule, keyboard check). The mockup's buttons are 34px.
- **Buttons in a question keep their order: Yes first.** The keyboard path doesn't change. The group sits on the right, as in the mockup.
- **Team at work stays a list of rows, as in the mockup.** Helpers sit under the lead on hairline connectors. Work going out runs along a connector as green dots; work coming back runs as grey dots. Nothing moves when Windows animations are off, or after 3 minutes without a step (F8.3, F8.4).
- **The mockup is kept as it is.** It loads Tabler's icon font from a CDN to preview; the app never does.

## Acceptance

- [ ] Commits, in this order:
  - this file with the mockup;
  - the colour variables and base styles;
  - the screens, in a few groups;
  - each fix.
- [ ] Every restyled screen and small window is pictured at the default window size, plus a few at 1366×768. The pictures are saved outside the repo, listed in the report and compared with the mockup.
- [ ] The contrast, keyboard and plain-words checks pass, with text contrast of at least 4.5:1.
- [ ] Test 1's frame probe: the live team view runs at 50 fps or more on this PC.
- [ ] App tests, lint and the related server tests pass. If web files change, `i18n:check` and `style:check` stay green.
- [ ] `docs/agents-app/screens/README.md`:
  - its colours and font section matches the new look;
  - it names `clean-design.html` as the reference;
  - its table of which screen belongs to which feature stays.
- [ ] Fix 1: the instruction text is tested, then checked with one short real Opus job.
- [ ] Fix 2: tests, then one short real Opus job. At most 5 very short real jobs in all.
- [ ] The report names any difference from the PRD, such as the PRD's faces.
