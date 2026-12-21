#!/usr/bin/env node
/*
 * Nightly check: one short real job (haiku) on the Claude Code installed here, read by the app's own
 * parser. Uses the person's Claude plan, so it is never run by the tests.
 *
 *   node agents-app/scripts/claude-nightly-check.js            the check
 *   node agents-app/scripts/claude-nightly-check.js --update   `claude update` first, for the newest version
 *   node agents-app/scripts/claude-nightly-check.js --record   also keep a cleaned recording in test-fixtures/
 *
 * Exit code 0 when the parser read a whole job (a session, at least one reading step, a done end
 * with an answer), 1 otherwise.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { findClaude } = require('../main/claude/find');
const { startJob } = require('../main/claude/runner');
const { OUTCOME, KIND } = require('../main/claude/parser');

const args = process.argv.slice(2);
const JOB_TIMEOUT_MS = 180000;
const WORD = 'lighthouse';

/* Paths and ids differ every run and can name the person; the recording keeps only their shape. */
const clean = (line, { folder }) => line
  .split(folder.replace(/\\/g, '\\\\')).join('C:\\\\Agents\\\\job')
  .split(folder).join('C:\\Agents\\job')
  .split(os.homedir().replace(/\\/g, '\\\\')).join('C:\\\\Users\\\\person')
  .split(os.homedir()).join('C:\\Users\\person')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'person@example.com')
  .replace(/\b(ahp_|sk-ant-)[\w-]+/g, '$1redacted');

(async () => {
  if (args.includes('--update')) {
    const before = await findClaude();
    if (before.found) execFileSync(before.path, ['update'], { stdio: 'inherit', windowsHide: true, timeout: 300000 });
  }
  const claude = await findClaude();
  if (!claude.found) {
    process.stdout.write('FAIL: Claude Code was not found on this PC.\n');
    process.exitCode = 1;
    return;
  }
  const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ah-nightly-')));
  fs.writeFileSync(path.join(folder, 'notes.txt'), `${WORD} keeper's notes\n`);
  const lines = [];
  const unknown = [];
  const events = [];
  const job = startJob({
    bin: claude.path,
    cwd: folder,
    model: 'haiku',
    prompt: 'Read notes.txt and reply with its first word only.',
    onEvent: (event) => events.push(event),
    onLine: (line) => lines.push(line),
    log: (message) => unknown.push(message),
  });
  const timer = setTimeout(() => job.stop(), JOB_TIMEOUT_MS);
  const end = await job.done;
  clearTimeout(timer);

  const session = events.find((e) => e.type === 'session');
  const reading = events.some((e) => e.type === 'step' && e.kind === KIND.READING);
  const pass = Boolean(session) && reading && end.outcome === OUTCOME.DONE && new RegExp(WORD, 'i').test(end.text || '');
  const summary = {
    at: new Date().toISOString(),
    claudeVersion: claude.version,
    reportedVersion: session && session.version,
    steps: events.filter((e) => e.type === 'step').map((e) => e.kind),
    end: { outcome: end.outcome, text: String(end.text || '').slice(0, 80) },
    skipped: unknown,
    pass,
  };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n${pass ? 'PASS' : 'FAIL'}: Claude Code ${claude.version}\n`);

  if (args.includes('--record') && pass) {
    const file = path.join(__dirname, '..', 'test-fixtures', `claude-${claude.version}-recorded.jsonl`);
    fs.writeFileSync(file, `${lines.filter((l) => l.trim()).map((l) => clean(l, { folder })).join('\n')}\n`);
    process.stdout.write(`Recording: ${file}. Read it before committing it.\n`);
  }
  fs.rmSync(folder, { recursive: true, force: true });
  if (!pass) process.exitCode = 1;
})().catch((error) => {
  process.stderr.write(`${error.stack}\n`);
  process.exitCode = 1;
});
