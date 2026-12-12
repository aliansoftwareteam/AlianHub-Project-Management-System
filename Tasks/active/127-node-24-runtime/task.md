---
id: 127
title: Move the runtime from Node 20 to Node 24 LTS
status: active
priority: high
depends_on: []
created: 2026-12-09
---

# 127 — Move the runtime from Node 20 to Node 24 LTS (PRD)

## Goal

AlianHub runs, builds and is tested on a supported Node release. Node 20 reached end of life on 2026-04-30.

## Which version: Node 24

| | Supported until | Verdict |
|---|---|---|
| Node 22 | 2027-04-30 | Rejected: under five months of support left, so this move would repeat in the spring. |
| **Node 24** | **2028-04-30** | **Chosen**: 16 months of runway; `sharp` 0.34, `bcrypt` 6 and `mongodb` 6 all support it. |
| Node 26 | 2029-04-30 | Not now: Node 25 removed `buffer.SlowBuffer`, which `buffer-equal-constant-time` 1.0.1 (under `jsonwebtoken` → `jws` 3 → `jwa` 1.4.1) reads at load, so login would break until task 123's `jws` refresh lands. |

The May 2026 pin to 20 (`c483e72`, "firebase-admin incompatible with Node 24") is re-checked here: the app,
`firebase-admin` and `jsonwebtoken` must load and sign/verify on 24, or the cause is fixed in this PR.

## Scope — one PR into `staging`

- `package.json` `engines.node` → `24.x`; `.node-version` → the current 24 patch.
- `Dockerfile`: the three `FROM node:20…` stages → `node:24.x-alpine3.23@sha256:…`; re-check whether the npm
  upgrade and the `cross-spawn` overlay are still needed with Node 24's bundled npm (Trivy decides), and update
  their comments.
- `.github/dependabot.yml`: comment says Node 24.
- `.github/workflows/*.yml`: every `node-version: 20` → 24; the conformance job then needs only one setup-node.
  `tracker-release.yml` included (it only drives electron-builder; Electron ships its own Node).
- Docs that state the version: `README.md`, `README_DOC.md`, `docs-site/admin/{requirements,install-manual,install-docker,index}.md`,
  `docs-site/developer/{index,local-setup}.md`, `docs/{ADMIN-GUIDE,DEVELOPER-GUIDE,PERFORMANCE,TESTING-E2E}.md`,
  `.claude/first-run-test-steps.md`, `Tasks/HANDOFF.md`.

## Out of scope

- Node 26 (see above), and the npm advisories of task 123.
- Upgrading Node on servers that run AlianHub without Docker (staging VPS, Render, self-hosters). `main.yml`
  already reinstalls `node_modules` when the Node major changes; the PR body tells the owner what to install.
- Historical records (`CHANGELOG.md`, `Tasks/done`, QA archives, other tasks' progress notes).

## Acceptance criteria

- On Node 24: `npm ci` (root and `frontend/`), backend Jest, frontend Vitest and `npm run build` pass, with any
  failures matching the `staging` baseline on Node 20.
- `sharp`, `bcrypt`, `mongodb`, `firebase-admin` and `jsonwebtoken` load on Node 24; the server boots.
- `docker build` succeeds and Trivy (`--severity CRITICAL --ignore-unfixed`) reports nothing on the image.
- No file outside the out-of-scope list still says Node 20.
