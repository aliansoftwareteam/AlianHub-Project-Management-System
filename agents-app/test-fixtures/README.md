# Claude Code output samples

Stream lines for the parser tests (`tests/agents-app-claude-parser.test.js`). Step 1 kept only summaries of its real jobs, not the raw lines, so these are written by hand in the shapes Claude Code 2.1.353 printed then (the kinds listed in the step 1 report), plus older and newer shapes. `node agents-app/scripts/claude-nightly-check.js --record` adds a real, cleaned recording here.

No tokens, e-mail addresses or names of real people.

`claude-offline.jsonl` (no connection to Anthropic) and `claude-overloaded.jsonl` (a server error) are written by hand too; `tests/agents-app-team-screen.test.js` feeds every file here through the job loop and checks that only words from `locales/en.json` reach the screen. The frame-rate probe plays `claude-2.1.353-helpers.jsonl` by default.
