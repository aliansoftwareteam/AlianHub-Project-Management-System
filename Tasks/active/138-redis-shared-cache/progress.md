# Progress: Shared cache on Redis, and several servers together

## Checklist

- [x] Phase 1: cache with two drivers, login links, single sign-on, AI plans, rate limits, Instance page, Compose profile
- [x] Phase 2: every old cache use moved and awaited, expiry on every entry
- [x] Phase 3: live updates, calls, progress, settings and scheduled jobs over several servers
- [x] Tests on both drivers, against the Redis test double and `redis:8-alpine`
- [x] Guides: Docker, manual install, several servers, troubleshooting, environment reference, architecture
- [x] Check against a real Redis, and start the Compose profile once
- [x] Commit and open a PR into `staging`

## Last step

Built on `feat/redis-shared-cache`. The PR into `staging` is #1922, waiting for review.

## Blockers

None.

## Measurements

23 December 2026, one Windows machine, 62 projects and about 1,000 tasks, 55 calls each. "Redis" is the test double on the same machine. The second table is a real one.

| | Before | Memory | Redis |
|---|---|---|---|
| Project list, median | 11.4 ms | 10.4 ms | 13.2 ms |
| Task list, median | 27.3 ms | 19.6 ms | 17.8 ms |
| One task, median | 6.1 ms | 6.2 ms | 6.1 ms |
| MongoDB reads for these three right after a restart | 22 | 22 | 17 |
| The same once warm | 17 | 17 | 17 |

A later run on `redis:8-alpine` in Docker Desktop, with other containers running, so compare its columns only with each other:

| | Memory | Real Redis |
|---|---|---|
| Project list, median | 11.7 ms | 16.3 ms |
| Task list, median | 20.8 ms | 21.5 ms |
| One task, median | 6.9 ms | 7.6 ms |
| MongoDB reads for these three right after a restart | 22 | 17 |
| The same once warm | 17 | 17 |

After a restart the app with Redis reads no more than a warm one. The task list does not use the cache, so its differences are noise.

## Log

### 2026-12-23
- Found by the integration suite: a company read back from Redis lost its plan (`Map` fields became empty when written to JSON), so every task was refused with "Upgrade your plan". Fixed in `Config/cache/codec.js`, with a test.
- Unit and convention tests: 8 files fail on the Windows development machine, and the same 8 fail without this change.
- Integration suite with Redis on: what still fails also fails without this change (no built frontend). Two files cannot start on Windows because of a path in their `NODE_OPTIONS`; with the path written with forward slashes all 24 of their tests pass.
- On a slow disk the setup wizard can hang when MongoDB runs out of pool connections (`utils/data.js`, the default rules import never settles after an error). It happens without this change too; fixed below.
- Integration suite without Redis: the same failures, plus `token-project-narrowing`, which fails once the shared test workspace holds over 200 projects, because `GET /api/public-v1/projects` returns 200 at most. The old code fails the same way with 200 extra projects.
- Frontend: 48 tests in 14 files fail on the Windows development machine, the same 48 without this change; fixed below.
- Real Redis, started from the Compose profile: healthy, `volatile-lru`, 256 MB, append-only file on, and it refuses to start without `REDIS_PASSWORD`. The app itself ran on the host; the app container was not built.
- On it: the driver and two-server tests (52), and `two-servers.int` with two real server processes (5), pass.
- Stopped it under a running server: `/health` stayed 200, the project list answered from MongoDB, a login link asked to try again. Started again: connected by itself in about half a second, showed no stale project, and still counted the login links sent before.
- The app starts while Redis is down, and the password is not in its logs.
- The rest of the integration suite ran with Redis only on the test double.
- Scripts that change the database now clear the saved copies when they end, after a failure halfway too. Checked with `toggle-api-token.js` as a real process: with Redis, with Redis out of reach, and without Redis.

#### Testing everything again, in the browser and with two servers
Found in this change and fixed:
- A server whose first subscribe to Redis timed out never tried again, so it missed the messages of the other servers. It now tries every 2 seconds (`Config/cache/relay.js`).

Older bugs, not from Redis, found on the way and fixed:
- A new company's first screens answered 500: Mongoose made all its collections and indexes at once and used up the connection pool. They are now made three at a time (`utils/mongo-handler/schemaBuild.js`).
- The default rules import never answered after a failed write, which hung the setup. It now fails, and the import runs four steps at a time instead of eight.
- The preview of a direct message answered 404 every time.
- The first message of a new direct conversation could vanish for its sender.
- A project's List view sometimes said "No tasks to show here" although it had tasks, when the project list was read twice.
- "+ Add View" closed by itself when it was opened before the page finished loading.
- On Windows, a role playbook's path was reported with backslashes, and several tests and doc scripts compared paths or line endings only as Linux writes them.

Results:
- Browser specs (344) with Redis on, three workers: 319 passed, 8 skipped, 8 passed on the second try, 9 failed. Every one that failed passed when run alone; the last failure seen was Google's sign-in script not loading.
- Unit and convention tests: 33,610 of 33,614 passed. Two of the four were fixed or passed alone. `demo-team-seed` (file mode) and `knowledge-storage-read` (symlink right) cannot pass on this Windows machine. `knowledge-file-extract` and `knowledge-file-ingest` were left out: stopping a parser at its memory limit crashes Jest itself there, and the same stop in plain Node does not.
- Frontend: all 12,130 tests pass on Windows now. The 48 that failed read the source with CRLF line endings or backslash paths; `frontend/tests/line-endings.setup.js` reads it as committed.
- `two-servers.int` with two real server processes on a real Redis: 6 of 6. On this machine's slow disk it needs `MONGO_WAIT_QUEUE_TIMEOUT_MS=60000`, which the test server now passes on.

#### A stale copy between two servers of different versions (2026-12-28)
Found by hand with two servers: a role changed on one stayed old on the other. The version was part of the key of a saved copy, so a clear removed only the copies of its own version; the other server could show the old one for up to a day. One server had read its version from git, the other had fallen back to `package.json`. The version is now in the value (`Config/cache/redisDriver.js`): one copy for every server, cleared by any of them, and read only by the version that wrote it. Two versions side by side replace each other's copies, so MongoDB is read more often until both are updated.
- `cache-drivers.test.js`: 47 of 47, on the test double and on a real Redis; four of the new ones fail without the fix.
- `saved-copies.int` and `two-servers.int` on a real Redis: 44 of 44, one of them with a second server that reads another version.

#### Old copies after running without Redis (2026-12-28)
A copy kept in Redis was shown again when the app was started without `REDIS_URL`, data was changed, and Redis was turned on within a day. A start without Redis now leaves a new mark in the database (`Config/cache/mark.js`), and a server that finds a mark it does not know drops the saved copies first. A normal restart keeps them.
- Unit: 88 of 88 in the shared-cache tests. On a real Redis: `cache-drivers` 48 of 48, `saved-copies.int` with `two-servers.int` 45 of 45. The new test fails without the fix.
- Not covered: Redis goes away, data is changed, and the app is stopped before it reconnects and started after Redis is back. "Clear saved copies" removes what is left; otherwise it goes within a day.

### 2026-12-29
- Merged `staging` (77332b58e) into `feat/redis-shared-cache`. The task is renumbered from 131 to 138: `staging` took 131 (backlog planning screen), 132 to 135 are set aside for planned tasks, and 136 and 137 are taken.
- After that merge the plugin widgets and the epic bulk change use the shared cache too, and `migrate verify` and `--dry-run` make no collections.
