---
id: 123
title: Clear the high-severity npm advisories
status: backlog
priority: high
depends_on: []
created: 2026-12-07
---

# 123 — Clear the high-severity npm advisories (PRD)

## Goal

`npm audit --omit=dev` reports no high or critical advisory for the backend or the web app, apart from the
exceptions this task names and explains. Dev-only tooling advisories are reduced where a fix stays inside the
current toolchain; the rest are listed with the migration that would clear them.

Starting point (2026-12-07, `staging` plus the critical-CVE PR):

| | Production high | Dev-only high | Critical |
|---|---|---|---|
| Backend | 26 | 3 | 0 |
| Web app | 18 | 24 | 4, all dev-only (vue-cli 5 toolchain, Vitest 2) |

## Scope — one PR per batch, in this order

**Batch 1 — lockfile refresh, no `package.json` change.** Every advisory npm reports as fixable inside the
declared range (`npm update <names> --package-lock-only`, then `npm install --package-lock-only` so nested
copies settle):

- Backend: `@fastify/busboy`, `@grpc/grpc-js`, `@xmldom/xmldom`, `axios`, `brace-expansion`, `engine.io`,
  `fast-uri`, `js-yaml`, `jws`, `lodash`, `minimatch`, `multer`, `node-forge`, `socket.io-parser`, `validator`,
  `ws`, `zod`.
- Web app: `@grpc/grpc-js`, `axios`, `dompurify`, `form-data`, `highcharts`, `linkify-it`, `lodash`, `nanoid`,
  `socket.io-parser`, `source-map-js`, `ws`, plus the dev-only in-range ones (`@babel/*`, `body-parser`,
  `browserslist`, `compression`, `fast-uri`, `flatted`, `http-proxy-middleware`, `joi`, `js-yaml`,
  `launch-editor`, `node-forge`, `path-to-regexp`, `picomatch`, `svgo`).

**Batch 2 — patch/minor bumps of pinned direct dependencies.**

| Package | From | To | Clears |
|---|---|---|---|
| `express` | 4.21.2 | 4.22.3 | express, `body-parser`, `path-to-regexp` |
| `mongoose` | 8.24.9 | 8.24.12 | `sanitizeFilter` bypass |
| `@modelcontextprotocol/sdk` | 1.30.0 | 1.32.2 | tasks not tied to their session |
| `vue` | 3.5.13 | 3.5.47 | `@vue/server-renderer` XSS |
| `vue-i18n` | 9.14.2 | 9.14.5 | `escapeParameterHtml` XSS |
| `markdown-it` | 14.1.0 | 14.3.3 | ReDoS |

**Batch 3 — breaking upgrades, one PR each, each with its own manual check.**

- `sharp` 0.34 → 0.35 (libvips CVEs): check upload thumbnails and image resizing.
- `nodemailer` 6 → 10 (mail to an unintended domain): check SMTP and SES sending, invitation and
  password-reset mail.
- `firebase` (web app) 10 → 13 (`undici`): check push notifications and anything still on Firebase.
- `xlsx` 0.18.5 has no fixed release on npm. Either install SheetJS's maintained build from its own CDN
  tarball, or replace it (for example with `exceljs`) where import/export uses it. Owner decides.

**Handled elsewhere.** `extract-zip` (high, no fix) is removed as unused in PR 1873.

## Out of scope

- The vue-cli 5 toolchain advisories (`webpack-dev-server`, `sockjs` and its `websocket-driver` 0.7.x, `yorkie`,
  `cross-spawn` 5/6, `serialize-javascript`, `minimatch` 3, `postcss`). npm's suggested fix
  (`@vue/cli-plugin-eslint@3.12.1`) is a downgrade. They run only on a developer machine or in CI, never in
  the image. The real fix is moving the build from vue-cli to Vite, which is its own task.
- Vitest 2 → 5 (critical `vitest` / `tinypool`, dev-only): its own task, the config and several mocks change.
- Moving off Node 20, which reached end of life on 2026-04-30: its own task, the Dockerfile, CI, `engines`,
  `.node-version` and the install docs move together.
- Moderate and low advisories.

## Acceptance criteria

- Each batch's PR: `npm audit --omit=dev` (backend and `frontend/`) shows the advisories it targets gone and no
  new high or critical.
- Backend Jest, frontend Vitest and the frontend build pass, with failures matching the `staging` baseline.
- The Docker image built from the branch passes the Trivy CRITICAL gate.
- After Batch 3, the only production high advisories left are the documented exceptions above.
