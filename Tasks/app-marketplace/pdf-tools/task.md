# PDF Tools Plugin

## Goal

Build a **PDF Tools** plugin — the first real plugin for AlianHub's App Marketplace. It runs entirely client-side (no server uploads) and provides a comprehensive suite of PDF operations accessible from four surfaces:

1. **Sidebar app page** — standalone workspace in `/app/alianhub-pdf-tools`
2. **Task context** — quick PDF actions from task attachments
3. **Agent actions** — agents can call PDF tools programmatically
4. **MCP tools** — external MCP clients can invoke PDF operations

Inspiration: [jellykit.site/pdf](https://jellykit.site/pdf) (63 tools, all client-side).

---

## Scope

### Phase 1 — Core plugin + essential tools (this task)

**Plugin registration:**
- Seed entry in `registry/seed.js`
- Bundled manifest in `Modules/Plugins/bundled/pdf-tools.json`
- Sidebar injection under "Apps"
- i18n keys for all strings

**PDF operations (16 tools — the high-value core):**

| # | Tool | Category | Description |
|---|------|----------|-------------|
| 1 | Merge PDF | Organize | Combine multiple PDFs into one |
| 2 | Split PDF | Organize | Split by page ranges or every N pages |
| 3 | Extract Pages | Organize | Pick specific pages into a new PDF |
| 4 | Delete Pages | Organize | Remove unwanted pages |
| 5 | Rotate Pages | Organize | Rotate individual or all pages |
| 6 | Reorder Pages | Organize | Drag-and-drop page ordering |
| 7 | Compress PDF | Optimize | Reduce file size |
| 8 | PDF to Images | Convert | Render pages to PNG/JPEG |
| 9 | Images to PDF | Convert | Combine images into a PDF |
| 10 | PDF to Text | Convert | Extract text layer |
| 11 | Add Watermark | Edit | Stamp text across pages |
| 12 | Add Page Numbers | Edit | Number pages with format/position |
| 13 | Protect PDF | Security | Encrypt with password (AES-256) |
| 14 | Unlock PDF | Security | Remove password/restrictions |
| 15 | Sign PDF | Edit | Draw/type signature and place it |
| 16 | PDF Viewer | View | Read with zoom, search, thumbnails |

**Frontend app page:**
- Tool grid/picker (like jellykit's category layout)
- Each tool opens its own workspace with:
  - File drop zone (drag-and-drop + browse)
  - Tool-specific controls
  - Live preview where applicable
  - Download result button
- All processing via [pdf-lib](https://pdf-lib.js.org/) (MIT, ~300 KB) + browser canvas for image ops
- No files leave the browser — everything is client-side

**Backend — plugin API endpoint:**
- `POST /api/v2/plugins/pdf-tools/process` — accepts a PDF buffer + operation params, returns result buffer
- Used by agents and MCP; wraps the same pdf-lib logic server-side
- Rate-limited, max 50 MB per file

**Agent action registration:**
- `pdf.merge`, `pdf.split`, `pdf.extract_pages`, `pdf.compress`, `pdf.to_images`, `pdf.to_text`, `pdf.add_watermark`, `pdf.protect`, `pdf.unlock`
- Registered in `Modules/Agents/registry.js` pattern
- Risk-rated as `write(SCOPE.WORKSPACE)` since they produce files

**MCP tool registration:**
- Same operations exposed as MCP tools in `Modules/Mcp/tools.js` pattern
- Input: file reference (attachment ID or base64) + operation params
- Output: processed file (saved to storage, returns URL)

**Task integration:**
- Attachment context menu: "PDF Tools" submenu appears on `.pdf` attachments
- Quick actions: Merge (multi-select), Compress, Extract text
- Result saved back as a new attachment on the task

### Phase 2 — Advanced tools (future)

- PDF Editor (text, images, form fill)
- PDF Annotator (highlight, underline, draw)
- Compare PDFs (side-by-side diff)
- Word/Excel/PowerPoint to PDF
- Markdown to PDF
- Bates Numbering
- Flatten Forms
- Redact
- N-up / Booklet
- Crop / Resize pages

---

## Out of Scope

- Server-side OCR (would need Tesseract, heavy dependency)
- LaTeX compilation
- PDF form creation (only form filling later)
- Cloud storage integration (use existing AlianHub storage)
- Paid/premium tier gating

---

## Architecture

```
Frontend (client-side)                    Backend (server-side)
┌──────────────────────┐                 ┌───────────────────────┐
│  PdfToolsApp.vue     │                 │  Modules/Plugins/     │
│  ├─ ToolPicker.vue   │                 │  extensions/pdf-tools/│
│  ├─ MergeTool.vue    │                 │  ├─ routes.js         │
│  ├─ SplitTool.vue    │                 │  ├─ controller.js     │
│  ├─ CompressTool.vue │                 │  ├─ operations.js     │
│  ├─ ...              │                 │  └─ (pdf-lib server)  │
│  └─ PdfPreview.vue   │                 └───────────┬───────────┘
└──────────┬───────────┘                             │
           │ (client-side pdf-lib)        ┌──────────┴──────────┐
           │                              │  Agent actions      │
           │                              │  pdf.merge          │
           │                              │  pdf.split          │
           │                              │  pdf.compress ...   │
           │                              ├─────────────────────┤
           │                              │  MCP tools          │
           │                              │  (same operations)  │
           └──────────────────────────────┴─────────────────────┘
```

**Key library:** `pdf-lib` (MIT) — works in browser and Node.js, handles merge/split/rotate/extract/watermark/encrypt/decrypt/page numbers. For image conversion (PDF→PNG), use `pdfjs-dist` (Mozilla, Apache 2.0) on frontend with canvas rendering. For compression, use image downsampling via canvas + re-embedding.

**Plugin type:** `app` (standalone page with iframe bridge not needed — this is a first-party plugin built directly into the Vue app, not an iframe)

**File flow:**
- Frontend: User drops file → ArrayBuffer → pdf-lib processes → download Blob
- Agent/MCP: File ref → fetch from storage → Node pdf-lib processes → save to storage → return URL

---

## Acceptance Criteria

1. Plugin appears in Marketplace with icon, description, install/uninstall
2. After install, "PDF Tools" shows in sidebar under Apps
3. App page shows categorized tool grid
4. Each of the 16 tools accepts file input, processes client-side, produces downloadable output
5. Merge tool handles 2+ files with drag-to-reorder
6. All operations work without any network requests (client-side)
7. Agent can call `pdf.merge` with attachment IDs and get a result
8. MCP client can call PDF tools and receive processed file URLs
9. Task attachment context menu shows "PDF Tools" on .pdf files
10. Compress reduces file size by at least 20% on typical documents
11. All UI strings go through i18n
12. All colours use design tokens
13. No file data leaves the browser for frontend operations

---

## Implementation Order

1. Plugin manifest + seed + i18n (registry infrastructure)
2. Frontend app page shell + tool picker grid
3. pdf-lib integration + core operations (merge, split, extract, delete, rotate, reorder)
4. Conversion tools (PDF↔images, PDF→text)
5. Edit tools (watermark, page numbers, sign)
6. Security tools (protect, unlock)
7. PDF viewer component
8. Compress tool (image downsampling strategy)
9. Backend operations.js (server-side pdf-lib for agent/MCP)
10. Agent action registration
11. MCP tool registration
12. Task attachment integration (context menu + quick actions)
