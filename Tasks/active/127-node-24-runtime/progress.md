# 127 — Progress

- [x] Owner confirms Node 24 (2026-12-09)
- [x] Pins, Dockerfile, workflows and docs moved
- [ ] npm ci, Jest, Vitest, build on Node 24 vs the Node 20 baseline
- [ ] Docker image built, native modules load, Trivy CRITICAL clean
- [ ] PR into staging

## Log

| Date | Step | Result |
|---|---|---|
| 2026-12-09 | Node 24.23.0, npm 11.21.3: root `npm ci` | 1268 packages. npm warns that six install scripts (`bcrypt`, `sharp`, `protobufjs`, …) are not covered by `allowScripts`; they load anyway (prebuilt binaries), but a future npm that blocks them needs a decision. |
| 2026-12-09 | Native modules on Node 24 | `bcrypt` hash/compare, `sharp` PNG (libvips 8.17.3), `mongodb` 6.20, `mongoose`, `jsonwebtoken` sign/verify, `firebase-admin` 13.0.1 `initializeApp` + `messaging()` + a signed custom token: all work. The May 2026 "firebase-admin incompatible with Node 24" pin does not reproduce. |
| 2026-12-09 | Backend Jest (unit + conventions, 1300 files) on Node 24 | 8 files fail: api-doc, upload-routes-order, visual-core, demo-team-seed, role-prompts, build-info, process-guards, knowledge-file-ingest. The same 16 tests fail on Node 20.20.2 in the same checkout (Windows baseline). |
| 2026-12-09 | Dockerfile | Node 24's npm 11.21.3 bundles tar 7.5.22 and no `cross-spawn`, so the `npm@10.9.9` install (which would now downgrade npm) and the `cross-spawn` overlay are removed. |
