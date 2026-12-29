# Tool apps: Image, Developer, Text and Data Tools

## Goal

Turn the Marketplace into a real place to get apps. Ship four first-party tool apps built
the way PDF Tools is built: our own Vue pages inside AlianHub, files processed in the
browser, plus server-side versions of the useful tools for AI agents (MCP).

- **Image Tools**, **Developer Tools**, **Text Tools**, **Data Tools**: one Marketplace app
  per group, each with its own page, sidebar entry, settings panel and on/off switch.
- Reference for the kinds of tool to offer: jellykit.site (about 550 browser tools in 13
  groups). We build common tool types with our own UI, copy and tokens; nothing of
  JellyKit's text, look or branding is copied.
- Internal features as plugins (Time Tracking, done in 3.3) pause here; 3.4–3.6 come after
  these apps.

Decided 2026-12-17:
- One app per group (not one toolbox, not one listing per tool).
- First wave is all four groups.
- **Install from Marketplace**: listed in the catalog, off until an admin installs one.
  Not bundled, so a workspace never seeded has them off (unlike PDF Tools).
- **Agent tools too**: each app gets MCP tools, refused unless the app is installed and
  active and its agent setting is on.

## Scope

### 1. Shared foundation
- A generic tool-app shell taken out of `PdfToolsApp.vue`: header, category sections,
  tool cards, search across the app's tools, tool workspace with back button. PDF Tools
  moves onto it with no visible change.
- Shared pieces: file drop zone (drag, browse, paste), result preview, download (single
  file or ZIP via `jszip`), copy to clipboard, "processed on this device" badge.
- `PluginPage.vue` picks the app component from a map of first-party apps
  (`pluginId → component`) instead of one hard-coded `v-else-if` per app.
- Each app: a registry seed entry in `Modules/Plugins/registry/seed.js` (category, tags,
  changelog, sidebar, settings panel with `MCP_TOOLS_<APP>` boolean, default on), an icon,
  i18n keys under `Marketplace.*`.
- Backend helper shared by the four apps' MCP tools: refuse with code -32004 unless the
  app is installed, active and its agent setting is on; size limit on base64 input.

### 2. Image Tools (`alianhub-image-tools`), browser via Canvas
| Tool | Does |
|---|---|
| Compress | Quality slider with live size and preview |
| Convert | PNG, JPEG, WebP, AVIF where the browser can encode it |
| Resize | Pixels or percent, aspect lock |
| Crop | Free or fixed ratio, circle crop |
| Rotate & flip | 90° steps and free angle, horizontal and vertical flip |
| Batch | Resize, convert or compress many images, download as ZIP |
| Metadata | View EXIF, camera, GPS and dimensions |
| Remove metadata | Strip EXIF and GPS |
| Watermark | Text or image, position, opacity, tiling |
| Blur & pixelate | Hide chosen areas |
| Filters & adjust | Brightness, contrast, saturation, grayscale, sepia, invert, blur, sharpen |
| Border & corners | Borders, padding, rounded corners |
| Combine | Stitch images side by side or stacked |
| Split | Cut into a grid of tiles |
| Colour palette | Dominant colours as HEX and RGB |
| Compare | Slider or difference view of two images |
| Favicon & app icons | ICO and PNG icon sets from one image |
| Screenshot frame | Browser or window frame, background, shadow |
| Text on image | Captions and meme-style text |
| Image to Base64 | Data URL and Base64 out, and back |

Agents (`sharp` on the server): `image.info`, `image.resize`, `image.convert`,
`image.compress`, `image.rotate`, `image.crop`, `image.strip_metadata`, `image.watermark`.

### 3. Developer Tools (`alianhub-developer-tools`)
| Tool | Does |
|---|---|
| JSON formatter | Format, minify, validate with error position, sort keys |
| JSON diff | Differences between two JSON documents |
| YAML ⇄ JSON | Both directions |
| XML formatter | Format and validate |
| Base64 | Text and file, both directions |
| URL encode & parse | Encode, decode, split into parts and query params |
| HTML entities | Encode and decode |
| JWT decoder | Header, payload, expiry (decode only, no verification) |
| Hash | SHA-1/256/384/512 and HMAC for text and files |
| UUID & IDs | UUID v4 and v7, Nano ID, bulk |
| Timestamp | Unix ⇄ date in any time zone |
| Regex tester | Live matches, groups, replace |
| Cron | Explain an expression and list next run times |
| Number base | Binary, octal, decimal, hex |
| Random strings & secrets | Length, character sets |
| SQL formatter | Format SQL |
| Subnet calculator | CIDR, range, mask, host count |
| chmod calculator | Symbolic ⇄ octal |
| HTTP status codes | Searchable reference |

Agents: `dev.json_format`, `dev.yaml_json`, `dev.base64`, `dev.hash`, `dev.uuid`,
`dev.jwt_decode`, `dev.timestamp`, `dev.regex_test`, `dev.cron_explain`.

### 4. Text Tools (`alianhub-text-tools`)
| Tool | Does |
|---|---|
| Counter | Words, characters, sentences, paragraphs, reading time |
| Case converter | UPPER, lower, Title, Sentence, camel, snake, kebab and more |
| Find & replace | Plain or regex, case option |
| Line tools | Dedupe, sort, reverse, shuffle, remove empty, trim, number lines |
| Text diff | Side-by-side and inline |
| Markdown | Live preview, Markdown → HTML, HTML → Markdown |
| Strip HTML | Plain text from HTML |
| Extract | Emails, URLs, numbers, hashtags, mentions |
| Slug | URL slugs |
| Lorem ipsum | Words, sentences or paragraphs |
| Redact | Mask emails, phone numbers and chosen words |
| Fancy text | Unicode bold, italic, script and similar styles |

Agents: `text.stats`, `text.case`, `text.lines`, `text.diff`, `text.markdown_html`,
`text.extract`.

### 5. Data Tools (`alianhub-data-tools`)
| Tool | Does |
|---|---|
| CSV viewer | Sortable, filterable table |
| JSON viewer | Collapsible tree with search and path copy |
| CSV ⇄ JSON | Both directions, header options |
| Delimiter converter | CSV, TSV, semicolon, pipe |
| CSV cleaner | Trim, remove empty and duplicate rows |
| Columns | Pick, reorder, split and merge columns |
| Sort & filter | Multi-column sort, filter rules, export |
| Quick stats | Count, mean, median, min, max, std dev per column |
| Quick chart | Bar, line or pie from two columns |
| CSV to SQL | INSERT statements |
| Mock data | Rows of fake names, emails, dates, numbers as CSV or JSON |

Agents: `data.csv_to_json`, `data.json_to_csv`, `data.csv_clean`, `data.csv_stats`.

## Out of scope
- JellyKit's other groups: Design, Files, Utilities, Business, Social, Security, Media,
  and more PDF tools. Candidates for later waves.
- ML-based tools (background removal, upscaling), GIF and video encoding, audio, HEIC
  input, LaTeX.
- Task attachments integration ("open this attachment in Image Tools"): later wave.
- Workspace-wide history of processed files; recent files stay in the browser only.

## Delivery
Foundation first in this session, then the four apps in parallel, each in its own session.

1. **Foundation** (this session): branch `feat/marketplace-tool-apps` off
   `feat/app-marketplace-phase-3`, pushed, no PR. Besides the shell, it lays down one
   slot per app so the parallel sessions never edit the same lines:
   - a catalog entry per app (`Modules/Plugins/registry/toolApps/<app>.js`);
   - a map entry (`frontend/src/views/Marketplace/firstPartyApps.js`) and an empty app
     page per app (`views/Marketplace/ToolApps/<App>/<App>App.vue`, tools under `tools/`);
   - an agent tool file per app (`Modules/Mcp/toolApps/<app>.js`, gated by
     `Modules/Mcp/toolApps/index.js`) and an agent action file
     (`Modules/Agents/registry/<app>App.js`);
   - its own i18n namespace per app in `en.js` (`ImageTools`, `DevTools`, `TextTools`,
     `DataTools`), placed apart in the file so new keys land in separate blocks.
   - Server flags: `MCP_TOOLS_IMAGE`, `MCP_TOOLS_DEVELOPER`, `MCP_TOOLS_TEXT`,
     `MCP_TOOLS_DATA_FILES` (`MCP_TOOLS_DATA` already belongs to the workspace data tools).
2. **One session per app** (Image, Developer, Text, Data), started from the foundation
   commit, each in its own worktree on its own branch
   (`feat/marketplace-tool-apps-<app>`), pushed, no PR. Each touches only its app's
   folder, seed file, MCP file, namespace and tests. This session starts them, follows
   their reports and checks each branch before telling you it is done.
3. **Merging** the four branches into `feat/marketplace-tool-apps` happens only when you
   say so. Locale and lockfile conflicts are expected and mechanical: keep both sides,
   re-run `npm run i18n:backfill` and `npm install`.

New npm dependencies are kept small and named in each commit (likely `js-yaml`,
`papaparse`, `marked`, `diff`, `cron-parser`, `sql-formatter`).

## Acceptance criteria
1. The four apps are listed in the Marketplace catalog, not installed in a new workspace.
2. Installing one adds its sidebar entry and page live; deactivating or uninstalling
   removes them, and its page then opens the plugin page.
3. Every tool in the tables works in the browser with no file upload (checked in the
   network panel for file tools).
4. PDF Tools looks and works as before on the shared shell.
5. Each app's MCP tools work while it is installed, active and its agent setting is on,
   and are refused otherwise.
6. Unit tests for every tool's core functions (frontend and backend), backend tests for
   the agent gate, and an e2e spec per app: install, open, run one tool, download,
   uninstall.
7. All strings in i18n; `i18n:check`, `style:check` and lint pass.
