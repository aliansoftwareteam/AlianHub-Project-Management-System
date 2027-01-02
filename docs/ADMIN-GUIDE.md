# AlianHub admin guide

Everything a self-hoster needs to install, configure, upgrade, back up and troubleshoot an instance, without reading code. The Instance console inside the app (**Settings › Instance**, visible only to the account that ran setup) links to the matching section of this page.

Contents: [Install](#install) · [First run](#first-run) · [Configure](#configure) · [HTTPS](#https) · [Upgrade](#upgrade) · [Backup and restore](#backup-restore) · [Troubleshooting](#troubleshooting) · [Reference](#reference)

---

## Install

### Docker (recommended)

Three commands on any host with Docker installed:

```bash
curl -O https://raw.githubusercontent.com/aliansoftwareteam/AlianHub-Project-Management-System/main/docker-compose.yml
echo "JWT_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d
```

Open `http://<host>:4000`. A fresh database sends you to the setup page ([First run](#first-run)).

What the compose file gives you:

| Piece | Purpose |
|---|---|
| `app` | AlianHub (Node 24, the built web app served by the API) |
| `mongo` | MongoDB 7 on the internal network only |
| volume `<project>_alianhub_mongo_data` | the databases |
| volume `<project>_alianhub_storage` | uploaded files when `STORAGE_TYPE=server` (the default in the image) |
| volume `<project>_alianhub_logs` | rotating logs, readable from Settings › Instance › Logs |
| volume `<project>_alianhub_backups` | archives written by Settings › Instance › Backups |

`<project>` is the Compose project name: the folder that holds `docker-compose.yml`, or the name given with `-p` (or `COMPOSE_PROJECT_NAME` in `.env`). Containers and the network carry it too (`<project>-app-1`, `<project>-mongo-1`, `<project>_alianhub`).

`MONGODB_URL` must be the server address only (`mongodb://mongo:27017`); the app creates one database per company under it. The container becomes **healthy** once `/health` answers 200, which needs the database.

Anything else (mail, storage, AI, sign-in providers) is configured later from the app, or put in `.env` next to the compose file — the file is read by `docker compose` and passed to the container.

A second copy on the same host (staging next to production, a restore drill) needs only its own folder with its own `.env`, a project name and a free port: `APP_PORT=4001 docker compose -p staging up -d`. It gets its own containers, volumes and network.

### Bare metal (Node 24 + MongoDB)

```bash
git clone https://github.com/aliansoftwareteam/AlianHub-Project-Management-System.git
cd AlianHub-Project-Management-System
npm run setup
```

`npm run setup` installs dependencies, writes `.env` with random secrets, a local `MONGODB_URL` and `STORAGE_TYPE=server`, builds the web app once (2–3 minutes), starts the server and opens `http://localhost:4000/#/setup`. Afterwards, `npm start` is all you need. Run it under a process manager (pm2, systemd) in production.

Prerequisites: Node.js 24, MongoDB 6 or 7 reachable at `MONGODB_URL`.

---

## First run

With an empty database every address redirects to **`/#/setup`**. The page checks the database first; if it cannot be reached it shows the exact error and the three steps to fix it (set `MONGODB_URL`, restart, check again).

The form asks for the owner account (name, email, password) and the workspace name, an optional "what does your team mainly do" that picks the sample content, and whether to start with a sample project. Under a minute later you are logged in as the owner.

Setup does, in order: global seeds (file-type rules, custom-field types, tours), the owner account (marked email-verified, since mail is rarely configured yet), the workspace with its default settings, the sample project. Progress streams to the page; a failure names the step and nothing you typed is lost.

The owner account is the **instance owner** (`users.isProductOwner`): it is the only account that sees Settings › Instance. Everyone else is invited from Settings › Members.

Setup refuses to run again once a user exists (HTTP 409). To start over, drop the databases or restore an empty backup.

---

## Configure

**Settings › Instance › Settings** holds every operational setting, grouped as General, Mail, Storage, AI, Sign-in, Calling and Security. Values are stored in the database (`global.instance_settings`); secrets are encrypted with a key derived from `JWT_SECRET`, so keep that secret stable — rotating it makes stored secrets unreadable and they read as unset.

Two rules to remember:

1. **The environment wins.** A key set in `.env` or the container environment shows as `env` and cannot be edited in the page; change it where it is set and restart.
2. **A few settings need a restart** and say so: the storage driver and Wasabi credentials, the security settings, the scheduler time zone. Everything else applies when you press Save.

Each group with something to test has a **Test** button that tries the values you typed before you save them.

### General
`APP_NAME` (the product name shown across the app and in emails), `WEBURL` (the address people open; used in emails and OAuth callbacks), `APIURL` (same, with a trailing slash), `CRON_TZ`. **Logo and icon** take a PNG, JPG or WebP of your own; they are kept in `storage/BRANDING`, so an upgrade leaves them in place.

### Mail
Either SMTP (`NODEMAILER_HOST`, `NODEMAILER_PORT` 587 or 465, `NODEMAILER_EMAIL` as the From address, `NODEMAILER_EMAIL_PASSWORD`, and optionally `NODEMAILER_USER` when the SMTP login is not the From address, such as an Amazon SES Mail Manager endpoint ID) or Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). When a Resend key is set it is used. Test performs an SMTP login or a Resend API call. Without mail, invitations and password resets cannot be sent; the readiness card on the Health page reminds you.

### Storage
`STORAGE_TYPE=server` keeps uploads on disk under `storage/` (a volume in Docker). `wasabi` uses any S3-compatible bucket: `WASABI_ACCESS_KEY`, `WASABI_SECRET_ACCESS_KEY`, `WASABIENDPOINT`, `WASABI_REGION`, `USERPROFILEBUCKET`. Test checks that the directory is writable or that the bucket answers. Changing the driver needs a restart and does not move existing files.

### AI
`LLM_PROVIDER` (openai, anthropic, deepseek) plus the matching key and model. Test asks the provider to list models with the key. Nothing in the product requires AI; the AI pages simply stay empty without a key.

On a new install, people can connect their own AI (Claude, ChatGPT, Claude Code) out of the box, with no server key: `MCP_OAUTH` (connecting by address, with a consent screen), `MCP_TOOLS_DATA`, `MCP_TOOLS_MANAGE` and `MCP_TOOLS_WORK` are on unless `.env` names them, and `AGENT_TAINT_ROUTING` is on with them so an outside app's risky writes wait for a person. An install upgraded from before this change keeps the four off: the upgrade records off for each one `.env` does not name, and you turn them on here, under AI ("Connect an AI app by address" takes a restart). Connecting by address needs `APIURL` (or `MCP_OAUTH_ISSUER`) to be an `https` origin; until it is, `MCP_OAUTH` stays off and the server log says why, and people connect with a personal token instead. Every write still needs the person's own access in the web app and, for an app, the permissions that person granted it on the consent screen; the manage and chat permissions also need an owner or admin to approve them for that app under Settings, Agent clients, and dynamic client registration (`MCP_OAUTH_DCR`) stays off. To turn any of it off, switch it off here or set it to `off` in `.env` and restart, for example `MCP_OAUTH=off` or `MCP_TOOLS_MANAGE=off`; a value in `.env` always wins. "Hold risky AI writes for approval" under Security shows `AGENT_TAINT_ROUTING`. See [MCP-AGENT-GUIDE.md](MCP-AGENT-GUIDE.md).

### Sign-in
Google, GitHub and GitLab each have an enable switch, a client id and a client secret. The login page learns which buttons to show from `GET /api/v2/instance/public-config`, so nothing needs a rebuild. Set the provider's callback URL to your `WEBURL`. The "Continue with SSO" button shows only once a workspace has an enabled SAML/OIDC connection with a verified domain (checked at most once a minute, and again whenever a connection is saved or a domain verified); `SSO_LOGIN_ENABLED=false` hides it regardless.

Push notifications (Firebase) are the one exception: the browser service worker is generated at build time, so those keys live in `frontend/.env` as `VUE_APP_*` and in `.env` as `APIKEY`, `PROJECTID`, ...; see `.env.example`.

### Calling
`STUN_URLS`, `TURN_URLS`, `TURN_STATIC_AUTH_SECRET` (or the weaker `TURN_USERNAME`/`TURN_PASSWORD`). Calls are peer-to-peer; a TURN relay is what makes them work behind strict NAT. The compose file ships an optional coturn service (`docker compose --profile calling up -d`).

### Security
`TRUST_PROXY` (`loopback` by default; a hop count or `true` behind a hosted proxy), `GLOBAL_RATE_LIMIT_PER_MIN` (1000 API requests per minute per IP; `0` turns it off), `HELMET_ENABLED` (security response headers, on). All three are read at boot.

`AGENT_TAINT_ROUTING` (Hold risky AI writes for approval) is on by default while the AI tools or `MCP_OAUTH` are on: a risky change by an AI that read outside content, or by an outside AI app, waits for a person in the AI Inbox. The console only shows it: set `AGENT_TAINT_ROUTING=off` in `.env` and restart to turn it off, which lets those changes apply at once.

`WEBHOOK_ALLOWED_PRIVATE_HOSTS` (Private webhook hosts) is empty by default, so webhooks refuse loopback, private, link-local and `.local`/`.internal` hosts. To post to a receiver on your own network, list its exact hostname (`hooks.lan`) or a CIDR range (`192.168.10.0/24`, `fd12:3456::/32`), separated by commas or new lines. It applies on save: a webhook is checked against it when it is saved and again before every delivery, so removing an entry stops deliveries to that host. Hostnames are still resolved and the connection is pinned to the checked address.

These addresses can never be allowed. An entry that is or overlaps one is refused on save, is ignored if it arrives through the environment, and a listed hostname that resolves to one is still refused:

| Range | Why |
|-------|-----|
| `169.254.0.0/16` | IPv4 link-local: the metadata service at `169.254.169.254` (AWS, Azure, GCP, Oracle and others), the ECS and EKS credential agents at `169.254.170.2` and `169.254.170.23`, Tencent Cloud at `169.254.0.23` |
| `fe80::/10` | IPv6 link-local; a URL cannot carry a zone id, so no receiver is reachable there |
| `fd00:ec2::/64` | AWS metadata and EKS Pod Identity over IPv6 |
| `100.100.100.200` | Alibaba Cloud metadata (inside the `100.64.0.0/10` shared range, so list a narrower range such as `100.64.0.0/11`) |
| `fd20:ce::254` | GCP metadata over IPv6 |
| `fd00:c1::a9fe:a9fe` | Oracle Cloud metadata over IPv6 |

A range must also be `/8` or narrower for IPv4 and `/32` or narrower for IPv6, and may hold `0.0.0.0/8`, `127.0.0.0/8` or `::` only as exactly that block: `127.0.0.0/8` and `127.0.0.1` are accepted, `::/32` is not. Write IPv4 addresses as dotted quads; hex, octal and shorthand spellings such as `0x7f000001` or `127.1` are rejected. The settings page names which rule an entry broke.

### Keys that only live in the environment
`JWT_SECRET`, `MONGODB_URL`, `PORT`, `CRON_ENABLED`, `MIGRATIONS_AUTO`, `BACKUP_DIR`, `INSTANCE_ADMIN_KEY`, `LOG_DIR` and the other `LOG_*` knobs, the body and image size limits. `.env.example` documents each one.

`INSTANCE_ADMIN_KEY` lets a script call `/api/v2/instance/*` with an `adminkey` header, for a backup cron job for instance:

```bash
curl -s -X POST -H "adminkey: $INSTANCE_ADMIN_KEY" http://localhost:4000/api/v2/instance/backups -H 'content-type: application/json' -d '{}'
```

---

## HTTPS

Put a reverse proxy with a certificate in front of port 4000 (Caddy, nginx, Traefik; any of them can obtain a Let's Encrypt certificate). Then:

1. set `WEBURL=https://your.host` and `APIURL=https://your.host/` (General group, or `.env`);
2. set `TRUST_PROXY=1` (Security group) so rate limiting sees client addresses;
3. make the proxy forward WebSocket upgrades (`/socket.io/`), which every reverse proxy supports with one or two lines.

Minimal Caddyfile:

```
your.host {
    reverse_proxy localhost:4000
}
```

Cookies are marked `Secure` in production, so logging in over plain HTTP with `NODE_ENV=production` fails by design. Audio and video calls only work in a secure context.

The readiness card on the Health page stays amber until `WEBURL` starts with `https://`.

---

## Upgrade

**Settings › Instance › Upgrade** shows the running version, the latest GitHub release, the changelog entries newer than what you run (with the lines that concern self-hosters highlighted), and the migration state.

Docker:

```bash
docker compose pull && docker compose up -d
```

**Installs created before container and volume names followed the project.** Earlier `docker-compose.yml` files fixed the names (containers `alianhub` and `alianhub-mongo`, volumes `alianhub_mongo_data`, `alianhub_storage`, `alianhub_logs`, `alianhub_backups`, network `alianhub`). If you replace that file with the current one, add one line to `.env` before `docker compose up -d`, or the install starts on new, empty volumes:

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.legacy.yml   # on Windows: docker-compose.yml;docker-compose.legacy.yml
```

and download `docker-compose.legacy.yml` next to `docker-compose.yml`. It restores the old names, so the data stays where it is. `ALIANHUB_APP_CONTAINER`, `ALIANHUB_MONGO_CONTAINER` and `ALIANHUB_COTURN_CONTAINER` still rename the containers under it. Running `docker compose pull && docker compose up -d` with the file you already have needs nothing.

Bare metal:

```bash
git pull
npm ci
cd frontend && npm ci && npm run build && cd ..
npm start
```

Migrations run automatically at boot before the server starts listening; each one is recorded in `global.schema_versions` with its duration and, for per-company steps, the outcome per company. A failed migration does not stop the server: `/health` reports `migrationError`, the Upgrade page shows which step failed and why, and the next boot (or **Run pending migrations**) retries it. Set `MIGRATIONS_AUTO=false` to run them by hand instead:

```bash
npm run migrate:status          # what is applied and what is pending
npm run migrate -- up --dry-run  # what the pending ones would write, without writing it
npm run migrate                 # apply what is pending
npm run migrate -- verify       # re-check what the applied ones guarantee, read-only
```

`up --dry-run` runs each pending migration's own code with every database write refused at the driver and recorded instead, then prints, per migration, each collection it would write, the operation, how many calls in how many databases, how many documents match, and the field names of the filter and update. Values and documents are never printed. Nothing is marked applied and no lock is taken. A migration that reads back what it (or an earlier pending one) would have written is listed as **cannot dry-run** with the collection it reads, because its plan would describe the old data. It exits 1 only when a migration throws under the dry run.

`verify` runs the optional `verify` check of every applied migration with writes refused and prints `pass`, `fail` (with the problems, by record id and count) or `no check`. It exits 1 when any check fails.

Take a backup before upgrading; the Upgrade page says so and the Backups page is one click away.

### Upgrade note: company access needs an active seat

A request that names a company is accepted only while the account holds an active seat in that company's member list. Being listed on the account (`users.AssignCompany`) is no longer enough. Installs that created members before seats existed, or that removed members without taking the company off the account, can have accounts listed on a company with no active seat. Those accounts lose access to that company after the upgrade.

List them before upgrading. The check is read-only and creates no seats:

```bash
node scripts/seat-check.js
```

It prints each company, account and seat state (`none`, `invited`, `removed`) and exits 1 when it lists anyone. If someone listed should still be a member, an owner or admin invites them again from **Settings › Members**.

---

## Backup-restore

**Settings › Instance › Backups** writes a `.tar.gz` archive to `BACKUP_DIR` (`backups/`, a volume in Docker) containing `manifest.json` followed by every collection of every database as JSON lines (`global/users.jsonl`, `<companyId>/tasks.jsonl`, ...) in MongoDB's extended JSON, so ids and dates survive the round trip. Tick **Include uploaded files** to add `storage/` when `STORAGE_TYPE=server`.

Download an archive from the same page or copy it off the volume; keep at least one copy off the host.

### Restore

Choose an archive, read its manifest (date, version, workspaces) and type its name to confirm. A restore:

1. takes a safety backup (`pre-restore-*`);
2. switches the API to maintenance (every call except `/health` and the Instance console answers 503; open tabs show a banner and recover on their own);
3. drops every collection of each database named in the archive, including ones created after the backup, refills the ones the archive holds, and the files if they were included;
4. reruns migrations, clears caches and reconnects to the database.

Restore an archive taken by the same or an older version, never a newer one. A restore drill on a throwaway instance is the only way to know your backups work: install a second copy, upload an archive there, restore it, log in. On the same host, run the drill from its own folder with its own `.env` as a separate project (`APP_PORT=4001 docker compose -p drill up -d`), never with `docker-compose.legacy.yml` loaded: that file fixes the volume names, so the drill would attach to the live data and restoring there would overwrite it.

### Alternatives

`mongodump --uri "$MONGODB_URL"` backs up the same data with MongoDB's own tool; with `STORAGE_TYPE=server` copy `storage/` as well. Docker users can snapshot the three volumes.

---

## Troubleshooting

**Settings › Instance › Health** is the first place to look. The legend:

| Card | Green | Amber / red |
|---|---|---|
| Database | answers within a few ms | unreachable: the app cannot work; check `MONGODB_URL` and that MongoDB runs |
| Storage | directory writable (free space shown) / bucket reachable | uploads will fail; check the volume or the bucket credentials |
| Mail | a provider is set (Test sends a login) | invitations and resets cannot be sent |
| Migrations | none pending, no error | pending: open Upgrade; error: read it, fix the cause, run again |
| Automation queue | 0 failed | failed jobs are automation runs that gave up; the Automations page lists them |
| Backups | one exists | take one |
| Scheduled jobs | every job's last run OK | a red job names the error; `CRON_ENABLED=false` means nothing runs |

The readiness card at the top lists what is still missing for a production instance.

**Logs**: Settings › Instance › Logs tails `error-*.log`, `combined-*.log` (everything) and `track-*.log` (warnings) from `LOG_DIR` and lets you download a file. Files rotate daily and are kept for `LOG_MAX_FILES` (14 days).

**From a terminal**:

```bash
curl -s http://localhost:4000/health
```

answers `200 {"status":"ok", "db":{"ok":true,...}}` or `503 {"status":"degraded", "db":{"ok":false,"error":"..."}}`, plus `migrationsPending`, `migrationError` and `maintenance`. Docker's `HEALTHCHECK` uses the same endpoint.

### Common errors

| Symptom | Cause | Fix |
|---|---|---|
| Browser shows the setup page on an instance that has users | the app cannot see the database (setup checks users) | `curl /health`; fix `MONGODB_URL` or start MongoDB |
| `No database configured. Set MONGODB_URL...` at boot | `.env` missing or empty `MONGODB_URL` | set it; in Docker check the `environment:` block |
| Setup page says the database is unreachable inside Docker | `MONGODB_URL` includes a database name, or `mongo` is not healthy yet | use `mongodb://mongo:27017`; `docker compose ps` |
| Invitations never arrive | no mail provider, or Test fails | Settings › Instance › Settings › Mail, press Test |
| Uploads fail with `EACCES` | the storage volume is not writable by the `node` user | `chown -R 1000:1000` the volume, or run Test under Storage |
| Login over HTTPS loops back to the login page | `WEBURL` still `http://`, or the proxy does not forward `X-Forwarded-Proto` | set `WEBURL`, `TRUST_PROXY=1` |
| `429 Too Many Requests` for one office | many people behind one IP | raise `GLOBAL_RATE_LIMIT_PER_MIN` or set `TRUST_PROXY` correctly |
| Every API call answers 503 with `maintenance: true` | a restore is running, or maintenance was left on | wait; Settings › Instance › Health › Leave maintenance |
| Secrets show as "not set" after changing `JWT_SECRET` | stored secrets are encrypted with the old key | re-enter them |

---

## Reference

### Endpoints

| Method and path | Who | Purpose |
|---|---|---|
| `GET /health` | anyone | liveness: 200 ok / 503 degraded |
| `GET /api/v2/setup/status` | anyone | `{installed, dbOk, dbError, version}` |
| `POST /api/v2/setup/complete` | anyone, once | creates owner and workspace; 409 afterwards |
| `GET /api/v2/instance/public-config` | anyone | sign-in providers, storage type, version |
| `GET/PUT /api/v2/instance/settings` | instance owner or `adminkey` | read (secrets masked) / save settings |
| `POST /api/v2/instance/settings/test` | owner | `{group: mail\|storage\|ai, values}` |
| `GET /api/v2/instance/health` | owner | the Health page's data |
| `POST /api/v2/instance/maintenance` | owner | `{on: true\|false}` |
| `GET /api/v2/instance/upgrade` · `POST /api/v2/instance/migrations/run` | owner | upgrade state, run pending migrations |
| `GET /api/v2/instance/logs?file=error&lines=500` · `/logs/files` · `/logs/download?name=` | owner | log tail, list, download |
| `GET/POST /api/v2/instance/backups` · `/:name/manifest` · `/:name/download` · `POST /:name/restore` · `DELETE /:name` | owner | backups |
| `GET /api/v2/instance/stats` · `/companies` · `/audit-export?companyId=` | owner | instance numbers, workspaces, audit CSV |

### Environment keys added by the Instance console

| Key | Default | Meaning |
|---|---|---|
| `CRON_ENABLED` | `true` | `false` stops every scheduled job |
| `MIGRATIONS_AUTO` | `true` | `false` only reads migration status at boot |
| `HELMET_ENABLED` | `true` | security response headers |
| `BACKUP_DIR` | `backups` | where archives are written |
| `INSTANCE_ADMIN_KEY` | unset | enables the `adminkey` header for scripts |
| `GLOBAL_RATE_LIMIT_PER_MIN` | `1000` | API requests per minute per IP; `0` disables |
| `TRUST_PROXY` | `loopback` | which proxies' `X-Forwarded-For` to believe |
| `WEBHOOK_ALLOWED_PRIVATE_HOSTS` | empty | hostnames or CIDR ranges on your network that webhooks may post to |
| `HEALTH_DB_TIMEOUT_MS` | `3000` | how long `/health` waits for the database |

### Files and directories

| Path | Content |
|---|---|
| `.env` | environment; absent in Docker |
| `storage/` | uploads when `STORAGE_TYPE=server` |
| `log/` | `error-`, `combined-`, `track-YYYY-MM-DD.log` |
| `backups/` | archives |
| `migrations/NNN-name.js` | one file per migration; `global.schema_versions` records the runs |
| `global.instance_settings` | the settings document (`_id: "instance"`) |

### Scripts

`npm run setup` (first install), `npm start`, `npm run migrate:status`, `npm run migrate` (`-- up --dry-run`, `-- verify`), `node scripts/seat-check.js` (read-only list of company memberships without an active seat), `npm test`.
