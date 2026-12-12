# Progress — Installation Fingerprint / Telemetry

## Steps

- [x] Write PRD (task.md)
- [x] Instance Identity: `_system` document + `Config/instanceId.js`
- [x] Telemetry module: `Modules/Telemetry/`
- [x] Registry service: `registry/`
- [x] Admin opt-out: settingsCatalog + .env.example
- [x] Privacy notice in Setup Wizard
- [x] i18n keys + backfill
- [x] style:check pass
- [x] Commit — e7a83cbd5, PR #1856
- [x] Production-readiness pass: startup ping, registry README, lastSeen index
- [x] Merged into `staging` in PR #1863 (build 14.47.0-beta.13) and released in v14.47.0. `Modules/Telemetry/` was folded into `Modules/Instance/updateChecker.js` (commit 9403d761a): the instance calls `POST /v1/update/check` on the registry after startup and every 12 hours, sending the instance id, version, Node version, OS, platform, `APIURL` and update channel. `UPDATE_AUTO_CHECK=false` stops it.
