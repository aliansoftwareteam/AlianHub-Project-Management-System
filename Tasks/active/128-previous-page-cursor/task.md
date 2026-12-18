---
id: 128
title: Previous-page cursor for Everything and the AI-app list tools
status: active
priority: low
depends_on: []
created: 2026-12-17
---

# Previous-page cursor for Everything and the AI-app list tools

## Goal
An API client can step back one page from any page of a paged list, without storing every cursor it has seen and without repeated or skipped rows. It closes Feature 12 of the Plane gap report while keeping AlianHub's keyset paging, signed cursors tied to the query, and no total count.

## Scope
- `POST /api/v2/tasks/everything` returns `prevCursor` and `hasPrevious`; a `prevCursor` sent back as `cursor` reads the page before, from the same indexes walked in reverse.
- A previous cursor carries `d: "b"` in its signed part, and its query hash covers the direction, so a server without this feature refuses it with 400.
- When nothing is left before a previous cursor's position, the first page comes back, with its counts.
- The AI-app cursor helper (`Modules/Mcp/cursor.js`) issues a previous cursor (start of the current page, "before" direction, signed, 1-hour expiry), and every paged tool passes `prevCursor` through: the 12 list tools behind `MCP_TOOLS_V2` and `page.versions.list`.
- Cursor input descriptions, `scripts/api-doc.meta.json` and `docs/MCP-AGENT-GUIDE.md` describe the new field.

## Out of scope
- The web app: the Everything view keeps loading forward as you scroll.
- Jump to page N, last page, total counts.
- Skip-and-limit and page-number routes.
- Paging for `GET /api/public-v1/tasks` (phase 3, its own PRD).
- Plane's cursor format or field names.
- Regenerating `docs/API.md` and `docs/api/openapi.json`: that is the follow-up docs PR into `staging` (Rule 4).

## Acceptance criteria
The 25 criteria of section 15 of the PRD (`resources/Feature12_PrevCursor_PRD.pdf`). In short:

- [ ] AC-1 to AC-3: a first page has no previous cursor; page 2's `prevCursor` returns page 1 exactly; N pages forward then N back return the same rows, each backward page carrying `nextCursor`, `prevCursor` and `hasPrevious`.
- [ ] AC-4 to AC-7: new tasks inside the range show up going back; going back from the first undated task reaches the last dated ones; both sort keys in both directions; ties broken by `_id`.
- [ ] AC-8, AC-9: nothing left before the position returns the first page with counts; any other cursor page has `groups: null`.
- [ ] AC-10 to AC-12: a previous cursor for another filter, sort, person or workspace, or one that was edited, or one read by today's code, is a 400 with `field: "cursor"`; next cursors issued before the release keep working.
- [ ] AC-13 to AC-15: no readable project gives no rows and no cursors; the backward query reads off the index with up to 200 projects; cursors stay within 1,024 (Everything) and 2,000 (AI-app) characters.
- [ ] AC-16 to AC-21: AI-app tools leave `prevCursor` out on a first page; offset 50 with page size 25 goes back to rows 25 to 49; a changed page size never overlaps; edited, expired or foreign previous cursors are refused; every paged tool returns `prevCursor`; the tool list shows the new cursor text.
- [ ] AC-22 to AC-25: API meta and MCP guide describe `prevCursor`; the web app's Everything view and its tests are unchanged; no new index or migration.

## Constraints & notes
- Open questions of PRD section 13 are taken as proposed: a forward page reached by cursor assumes a page before exists; a backward page reaching the start returns no counts; Everything cursors do not expire; AI-app tools return no `hasPrevious`; AlianHub's field names stay.
- When an AI-app previous cursor finds no rows (the list shrank), the tool answers with its first page, the same rule FR-7 sets for Everything.

## Resources
- `resources/Feature12_PrevCursor_PRD.pdf` — the PRD (17 December 2026): requirements FR-1 to FR-16, NFR-1 to NFR-5, edge cases, acceptance criteria.
