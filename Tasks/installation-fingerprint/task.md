# Installation Fingerprint / Telemetry

## Goal

Give every AlianHub installation a stable identity and optionally report anonymous usage telemetry to the AlianHub Registry, so the team can answer "how many instances are running, on which versions?"

## Scope

### Instance Identity

- On first server boot (database connected, no instanceId yet), generate a UUIDv4 and store it in the `global` database as a `_system` document with `_id: 'instanceId'`.
- Read it on every subsequent boot; create only when missing.
- On hosted/managed instances, `INSTANCE_ID` from the environment wins (already used by `Config/hostingMode.js`).

### Telemetry Module (`Modules/Telemetry/`)

- Background service scheduled via `node-schedule` in `cron.js` (follows existing pattern).
- Every 24 hours pings `POST {REGISTRY_URL}/v1/telemetry/ping` with:
  `{ instanceId, version, nodeVersion, os, platform }`
- Non-blocking, fail-silent: catches all errors, logs at debug level, never crashes.
- Respects `TELEMETRY_ENABLED` env var and the saved Instance Setting before each ping.

### Admin Opt-Out

- `TELEMETRY_ENABLED=true` added to `.env.example`.
- `TELEMETRY_ENABLED` added to `settingsCatalog.js` in the `general` group as a boolean toggle.
- The Instance Settings UI shows it on the General tab with no code changes (catalog-driven).

### Privacy Notice in Setup Wizard

- A short, dismissible notice on the setup form explaining what telemetry sends (UUID, version, Node, OS) and how to turn it off.
- Uses i18n keys under `Setup.*`.

### Registry Service (`registry/`)

- Standalone Express API with its own `package.json`.
- `POST /v1/telemetry/ping` — upserts instance record by instanceId.
- `GET /v1/telemetry/stats` — aggregate stats (total, active-30d, version distribution).
- MongoDB storage: `{ instanceId, version, nodeVersion, os, platform, firstSeen, lastSeen }`.
- Basic `express-rate-limit` and input validation.

## Out of Scope

- Authentication on the registry (public read, anonymous write for now).
- Detailed analytics dashboard on the registry.
- Sending any PII or company-specific data.
- Phone-home for license checks or feature gating.

## Acceptance Criteria

1. Fresh install: `_system` document with instanceId is created on first boot, persists across restarts.
2. Telemetry cron runs every 24h and POSTs to the registry URL when enabled.
3. Setting `TELEMETRY_ENABLED=false` in env or toggling it off in Instance Settings stops pings.
4. Setup wizard shows a privacy notice about telemetry.
5. `registry/` service starts independently, receives pings, and returns stats.
6. No PII in the payload. No hardcoded colours. All user-visible strings through i18n.
7. `npm run i18n:backfill`, `npm run style:check` pass.
