# 127 — Progress

- [x] Owner confirms Node 24 (2026-12-09)
- [x] Pins, Dockerfile, workflows and docs moved
- [x] npm ci, Jest, Vitest, build on Node 24 vs the Node 20 baseline
- [x] Docker image built; native modules load in it. Trivy CRITICAL: OS layer clean, gate blocked by the pre-existing `mongodb` driver CVE (not from this change)
- [x] PR into staging (PR 1888)

## Log

| Date | Step | Result |
|---|---|---|
| 2026-12-09 | Node 24.23.0, npm 11.21.3: root `npm ci` | 1268 packages. npm warns that six install scripts (`bcrypt`, `sharp`, `protobufjs`, …) are not covered by `allowScripts`; they load anyway (prebuilt binaries), but a future npm that blocks them needs a decision. |
| 2026-12-09 | Native modules on Node 24 | `bcrypt` hash/compare, `sharp` PNG (libvips 8.17.3), `mongodb` 6.20, `mongoose`, `jsonwebtoken` sign/verify, `firebase-admin` 13.0.1 `initializeApp` + `messaging()` + a signed custom token: all work. The May 2026 "firebase-admin incompatible with Node 24" pin does not reproduce. |
| 2026-12-09 | Backend Jest (unit + conventions, 1300 files) on Node 24 | 8 files fail: api-doc, upload-routes-order, visual-core, demo-team-seed, role-prompts, build-info, process-guards, knowledge-file-ingest. The same 16 tests fail on Node 20.20.2 in the same checkout (Windows baseline). |
| 2026-12-09 | Dockerfile | Node 24's npm 11.21.3 bundles tar 7.5.22 and no `cross-spawn`, so the `npm@10.9.9` install (which would now downgrade npm) and the `cross-spawn` overlay are removed. |
| 2026-12-09 | PR 1888 CI (Node 24.22.3, Linux) | All green: backend, frontend Vitest (779 files, 12108 tests), frontend build, MCP conformance on one Node, integration and e2e shards. |
| 2026-12-09 | Docker image + Trivy | Not done: Docker Desktop here would not start with ~1.5 GB RAM free. CI does not build the Dockerfile on PRs. Open item. |
| 2026-12-10 | Docker image (local, Docker VM 3.8 GB) | Backend `npm ci` stage builds on node:24.23.0-alpine3.23 (local runs needed `npm_config_maxsockets=4`, a network limit of this machine, not added to the Dockerfile). The webpack stage cannot fit in this VM (4 GB heap), so the scanned image used an empty `frontend/dist`; Trivy does not scan the bundle. In the image: Node 24.23.0 as `node`, npm 11.21.3, yarn gone, `bcrypt`, `sharp` (libvips 8.17.3), `mongodb` 6.20.0, `mongoose` 8.24.9, `jsonwebtoken` all work. |
| 2026-12-10 | Trivy 0.69.0 `--severity CRITICAL --ignore-unfixed` | Alpine 3.23.8 OS layer: 0. Node packages: 3, all CVE-2026-126837 in the MongoDB driver (fixed in 7.8.0): `mongodb` 6.20.0, 4.17.2 under `@hokify/agenda`, 6.21.0 under `@langchain/langgraph-checkpoint-mongodb`. These versions are on staging unchanged, so a Node 20 image fails the same gate; the next release's `docker.yml` run will be blocked until the driver moves to 7.8+ (task 123 territory). |
