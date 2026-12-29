# Progress: Developer platform (4.1–4.5)

- [x] PRD and API contract
- [x] Part A and B: central store in `alianhub-cloud` (portal, review, ratings, analytics, store API)
- [x] Part C: AlianHub servers read the catalog, send reviews and daily counts, and stop blocked apps
- [x] Part C: stars, Reviews tab, stopped-app notices, "Build an app" link
- [x] Part D: `@alianhub/plugin-sdk`, `create-alianhub-plugin`, `docs-site/developer/apps/`
- [x] The three parts tested together
- [ ] Owner review, then PRs in both repositories (the owner decides when)
- [ ] Deploy the store; publish the two packages to npm (both need Alian's own accounts)

## Where it is

| Repository | Branch |
|---|---|
| AlianHub | `feat/marketplace-developer-platform` |
| alianhub-cloud | `claude/app-marketplace-phase-1-5855d5` |

Merge and deploy the store first: a server that finds no store logs a warning and goes on without it.

## Decisions made while building

- The manifest rules are generated from `Modules/Plugins/helpers/` into the SDK and the store
  (`scripts/plugin-manifest-rules.js`; `--check` fails when a copy drifts).
- A setting's `pattern` runs on its own default with a deadline in the store and the SDK: one manifest
  could otherwise freeze the store.
- A server registers again when its token is refused, and a reviewer's code is made from that token, so
  a lost token never opens someone else's reviews.
- Publishing to a server's own catalog (`POST /api/v2/registry/plugins`) needs the instance owner now.
- `languageTagOf` maps our language codes to real ones: `Intl` throws for `ptBr`, which broke widgets
  and ratings in Portuguese.
- The licence of the two packages is still AGPL-3.0-or-later. Their code is copied into other people's
  apps, so the owner should choose before they are published.

## Found, not changed

- `project.created`, `project.updated` and `project.archived` pass the manifest rules, but nothing sends them.
- `taskType` is always `null` in task events: `event/domainEventBus.js` reads `taskType`, the field is `TaskType`.
- `comment.*` and `page.*` webhooks go out only when `KNOWLEDGE_INDEXER` is on.
- A task's new name, list or lead reaches no app: a manifest cannot name those events.
- `getTasks` and `getProjects` answer archived items without saying so.
- `/:cid/project/:projectId/plugins` is not linked from any screen.
