# AlianHub Agents (Windows app)

Plain Electron: a CommonJS main process (`main/`), a window in plain HTML, CSS and JavaScript (`renderer/`), and every word on screen in `locales/en.json`. The spec is `docs/agents-app/PRD.md`, the screens are in `docs/agents-app/SCREENS.md`, and what a server needs is in `docs/agents-app/SETUP.md`.

## Run it against a local AlianHub

1. Start AlianHub at the repository root: `npm run nodemon` (it listens on `http://localhost:4000`). Its handshake must include `agentsApp`, or the app says the server is too old.
2. In this folder: `npm install`, then `npm start`.
3. Type `localhost:4000` and press **Sign in**. Your web browser opens the workspace's sign-in page; press **Continue** there. Windows hands the `alianhub-agents://` link back to the app, which adds this PC to AlianHub and sends a sign of life every 30 seconds.

`http://` is accepted only for an AlianHub on this computer (`localhost`, `127.0.0.1`); any other address needs `https://`.

A development run keeps its data in `%APPDATA%\AlianHub Agents (development)`; the installed app uses `%APPDATA%\AlianHub Agents`. In that folder, `settings.json` holds the address, the switches and this PC's install id; `session.bin` holds the refresh token encrypted by Windows for the signed-in user (it is not written at all when Windows can't encrypt it); `logs\main.log` never holds a token. The access token lives in memory only. Start with Windows only takes effect in the installed app.

## Build the installer

```bash
npm run dist -- --publish never
```

This writes `dist/AlianHub-Agents-Setup-<version>.exe`, a one-click installer for the current user that needs no administrator rights, plus `latest.yml` for the update feed. Without a certificate the build is unsigned, and the app shows that under **This computer**. An installed app only accepts updates signed by the publisher named in `electron-builder.yml`.

Releases are built by `.github/workflows/agents-release.yml` on an `agents-v<version>` tag and go to `https://downloads.alianhub.com/agents/<stable|beta>/`.

## Frame-rate probe (development only)

```bash
AH_FPS_PROBE=1 AH_FPS_PROBE_QUIT=1 npx electron .
```

Opens the team at work (screen 05) with a made-up team of six (a lead and five helpers) and plays a recorded job into it fast, one step every 20 ms, then writes `fps probe: <n> frames a second …` to the console and to the log. It uses a throwaway data folder, so it never touches a sign-in, starts no Claude and connects to no AlianHub.

| Variable | Default | What it does |
| --- | --- | --- |
| `AH_FPS_PROBE` | off | `1` turns the probe on |
| `AH_FPS_PROBE_SECONDS` | `20` | How long to count frames |
| `AH_FPS_PROBE_MS` | `20` | Time between two steps |
| `AH_FPS_PROBE_FILE` | `test-fixtures/claude-2.1.353-helpers.jsonl` | The recorded job to play |
| `AH_FPS_PROBE_QUIT` | off | `1` quits when the count is done |
| `AH_FPS_PROBE_SHOT` | none | A `.png` path: a picture of the screen at the end |

The count is frames painted by the window (`requestAnimationFrame`), so it can't go above the screen's refresh rate. With Windows' animation effects off, nothing on the screen moves and the count only shows how quickly steps are painted.

## Tests

The main process and the windows are tested from the repository root by `tests/agents-app-*.test.js`, without Electron and without Claude.

`node agents-app/scripts/claude-nightly-check.js`, from the repository root, runs one short real job on the Claude Code installed here and checks that the app reads it. It uses your own Claude plan, so no test runs it. `--record` keeps a cleaned recording in `test-fixtures/`.
