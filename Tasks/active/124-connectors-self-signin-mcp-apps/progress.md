# Progress: Connectors — 19 MCP apps that sign in by themselves

## Checklist
- [x] Read each server's sign-in metadata and confirm it registers itself
- [x] Communication: Granola, Fireflies.ai
- [x] Design: Miro, Lucid (Gamma moved to 125)
- [x] Development: GitLab, Railway, Cloudflare, Webflow, Neon, Postman, Hugging Face, Wix (PagerDuty and Render moved to 125)
- [x] Analytics: PostHog, Mixpanel, Amplitude
- [x] Sales and marketing: Attio, Klaviyo, Ahrefs, Jotform
- [x] Catalog categories (new: analytics, marketing)
- [x] Logos and tiles (every app has a logo; Granola, Fireflies, Attio, Klaviyo, Ahrefs and Jotform were added from each vendor's site on 2026-12-07)
- [x] i18n keys and backfill
- [x] Test lists updated, scoped tests pass
- [x] Docs updated
- [x] Live check up to the vendor sign-in (all 19)
- [ ] One manual connection per app (needs an account at each): 17 of 19 done 2026-12-09; Mixpanel and Attio not tested yet

## Last step
Live check done: all 19 reach the vendor sign-in. Gamma moved to 125. Open: small wordmark logos; manual connections for Mixpanel and Attio (17 of 19 connected live on 2026-12-09).

## Blockers
- Manual runs: an account at each app.

## Log

### 2026-12-05
- Task created from the connector list in `resources/connectors-list.md` (phase 1 of 3). Work on branch `feat/task-122-124-new-mcp-connectors`.
- Read each server's published sign-in metadata (RFC 9728 protected resource, then RFC 8414 authorization server):
  - 20 publish a registration endpoint with PKCE S256 and fit as self-registering providers.
  - **PagerDuty** (`app.pagerduty.com/global/oauth`) and **Render** (`api.render.com/v1/oauth`) publish no registration endpoint, so they need a registered OAuth app: moved to 125.
  - Miro, GitLab and Hugging Face take only confidential clients at the token endpoint: `registrationAuth: 'client_secret_post'`.
  - Ahrefs names no token sign-in method: registered as a public client (confirmed live: its registration returns `token_endpoint_auth_method: none` with no secret).
  - Scopes from each server's `WWW-Authenticate` hint or protected-resource metadata. Read-only where the server allows it: Neon `read`, Amplitude `all:read`, Jotform `readOnly`, PostHog a read subset, Fireflies `askfred.read`.
- Added `Modules/Connectors/providers/<id>/index.js` for: granola, fireflies, miro, lucid, gamma, gitlab, railway, cloudflare, webflow, neon, postman, huggingface, wix, posthog, mixpanel, amplitude, attio, klaviyo, ahrefs, jotform.
- `connectorCatalog.js`: categories for the 20; new categories `analytics` and `marketing`.
- `en.js`: 20 provider names, 14 product names, `_about` and `_line` for each, 2 category names (76 keys); `npm run i18n:backfill` filled them in every locale.
- `tests/connector-mcp-apps.test.js`: the 20 ids added to `MCP_APPS` and `SELF_REGISTERING`.
- Docs: `docs/connectors/mcp-apps.md`, `docs-site/admin/connectors.md`, `docs-site/user-guide/connectors.md`.
- Checks: 4 connector test suites, 71 tests pass; `npm run i18n:check` 0 missing; `style:check` 0 findings.
- Logos: 13 SVGs from Iconify (`logos:*` CC0, `thesvg:lucid` MIT) in `ConnectorTile.vue`, `connectorTile.spec.js` and `CREDITS.md`.
- Live check (API on 4000, web on 8080, demo workspace):
  - `GET /api/v2/connectors` offers all 20 with `oauth`.
  - Connectors screen: all 20 cards, 13 logos load (none broken), 7 initials, categories Analytics and Marketing and forms shown, no raw i18n keys.
  - Each server's MCP endpoint answers 401 with OAuth metadata (Hugging Face 200: it allows anonymous use); dynamic registration 200/201 for 19.
  - Requested scopes and client auth method match each server's metadata.
  - `POST /api/v2/connectors/<id>/connect` returns a consent URL (PKCE S256, `/api/v1/connector-oauth/<id>/callback`) for 19; following them reaches the vendor sign-in or consent page.
  - **Gamma** answers 502 "did not accept AlianHub's sign-up (invalid_redirect_uri)".
  - Mixpanel, Webflow and Wix logos are wide wordmarks (about 3:1 to 4:1) and read very small in the 22px tile.
- Gamma moved to task 125 (owner's choice): its registration accepts only redirect addresses Gamma allowlisted, so it needs a client from Gamma.
- 2026-12-07: PagerDuty and Render had not reached 125; built there now (PagerDuty as a registered app, Render by API key).

### 2026-12-09
- Review of PR 1877 answered; details in 125 and 126 progress. Branch and test names keep the old task numbers (122–124).

### 2026-12-09 (real connections)
- The owner connected 17 of the 19 apps with real accounts on the local dev server (API 4000, web 8080): Granola, Fireflies.ai, Miro, Lucid, GitLab, Railway, Cloudflare, Webflow, Neon, Postman, Hugging Face, Wix, PostHog, Amplitude, Klaviyo, Ahrefs, Jotform. Your connectors lists each as a built-in connector, none needing attention.
- Not tested yet: Mixpanel and Attio.

### 2026-12-09 (merged)
- PR 1877 merged into `staging` as build 11 (`15.0.0-beta.11`), merge commit `511263de2`. The task stays active until Mixpanel and Attio are connected.
