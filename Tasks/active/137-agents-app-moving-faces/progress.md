# Progress: AlianHub Agents — moving faces that show who is working

## Checklist

- [x] Harmit picks a look and says OK
- [x] The face helper, its states and the colour variables
- [x] Team at work, the tray window and the pop-up
- [x] Up close, Needs you, the talk panel and Today
- [x] First start, Meet your agents, Teams and What an agent may do
- [x] Tests, lint, contrast and the frame probe
- [x] Pictures and two short recordings, shown to Harmit
- [x] Screens README

## Last step

Built, checked and committed locally. Harmit has the pictures and the two clips to look at.

## Blockers

None.

## Log

### 2026-12-23
- Task created from Harmit's request. A live preview with two looks, both colour choices and every state was shown in the session for him to pick from.
- Harmit picked "Little robots", then sent a picture: soft, glossy, colourful shapes with simple dark eyes, each agent its own shape and colour. The faces follow the picture's style with our own shapes and colours.
- The face: `agents-app/renderer/faces.js`. Ten shapes are SVG clip paths in box units, the body is a two-layer gradient with a shine, and the eyes are two spans. Every length inside a face is in em, so one face serves the 24, 30, 44 and 64 px sizes. The shape comes from the name: FNV-1a with a mixed finish, and a start value that gives the seven usual helper names seven different shapes and colours. A lead is blue, a helper takes one of eight colours, and an agent that is off is grey.
- The moods: each has its own still eyes. Reading, searching, writing, checking, talking and asking move; done hops once. Only transforms animate, and each agent blinks at its own moment.
- The screens: every round letter avatar in both windows is now a face. The team stage, the close-up and the tray repaint a face's mood in place. The tray keeps still after 3 minutes without a step, like the team screen and the close-up, so the main process now sends the last step's time. `motion-off` on the body follows Windows' animation switch in both windows. The tabs of What it may do show the face and the name.
- Checks: 28 face tests cover looks, moods, parts, sizes, styles, eye contrast, transform-only frames, the wake on first start and stillness in the main window and the tray. Breaking each stillness rule in turn fails exactly one test. The app's 30 suites (388 tests) pass and its lint is clean; root lint has 0 errors.
- Full backend run: 1,342 of 1,357 suites pass. The 8 suites that fail on the base commit on this PC fail the same 17 tests. Seven more timed out while the machine was busy and pass when run alone (132 tests).
- Frame probe: 120 frames a second over 15 s, the screen's refresh rate, with six agents playing a recorded job (481 steps); slowest frame 33 ms.
- Pictures: 46 pictures of every window with no console errors, two clips (the team at work and the tray during a made-up job) and a still sheet of every shape and state. They are saved outside the repo and were sent to Harmit.
- Commits: `87a91a937` the face, `5b85f46f9` the main window, `de1f7640c` the tray and the pop-up, `bfa0be84f` the tests, then the docs. Each was tested on its own.
