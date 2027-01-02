const nodeFs = require('fs');
const os = require('os');
const path = require('path').win32;
const { execFile } = require('child_process');
const { systemTool } = require('../helpers/systemTool');

const VERSION_TIMEOUT_MS = 15000;

/* The oldest Claude Code the folder fence was tried with. An older one skips a setting it doesn't know without a word, so part of the fence could be missing. */
const LOWEST_VERSION = '2.1.353';

const run = (execFileImpl, file, args, timeout = VERSION_TIMEOUT_MS) => new Promise((resolve) => {
  execFileImpl(file, args, { windowsHide: true, timeout, encoding: 'utf8' }, (error, stdout) => {
    resolve({ ok: !error, stdout: String(stdout || ''), code: error ? error.code : 0 });
  });
});

/* Node cannot start the npm shim (claude.cmd) without a shell, and a shell would have to quote the
 * JSON arguments, so the app starts the claude.exe the shim points at. */
const exeBehindShim = (hit, fs) => {
  if (/\.exe$/i.test(hit)) return hit;
  const exe = path.join(path.dirname(hit), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  return fs.existsSync(exe) ? exe : null;
};

/* Where Anthropic's own Windows installer puts it. */
const nativeInstallPath = (home = os.homedir()) => path.join(home, '.local', 'bin', 'claude.exe');

const locate = async ({ platform = process.platform, fs = nodeFs, execFileImpl = execFile, home = os.homedir() } = {}) => {
  if (platform !== 'win32') {
    const found = await run(execFileImpl, 'which', ['claude']);
    return found.ok && found.stdout.trim() ? found.stdout.trim().split(/\r?\n/)[0] : null;
  }
  const native = nativeInstallPath(home);
  if (fs.existsSync(native)) return native;
  const found = await run(execFileImpl, systemTool('where.exe'), ['$PATH:claude']);
  if (!found.ok) return null;
  const hits = found.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  for (const hit of hits) {
    const exe = exeBehindShim(hit, fs);
    if (exe) return exe;
  }
  return null;
};

const parseVersion = (text) => {
  const match = String(text || '').match(/(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/);
  return match ? match[1] : null;
};

const partsOf = (version) => version.split(/[-+]/)[0].split('.').map(Number);

/* A version that can't be read says nothing about its age, so it isn't held back. */
const isTooOld = (version, lowest = LOWEST_VERSION) => {
  if (!version) return false;
  const [have, need] = [partsOf(version), partsOf(lowest)];
  const at = have.findIndex((part, i) => part !== need[i]);
  return at !== -1 && have[at] < need[at];
};

const claudeVersion = async (bin, { execFileImpl = execFile } = {}) => {
  const out = await run(execFileImpl, bin, ['--version']);
  return out.ok ? parseVersion(out.stdout) : null;
};

/* { found: false } or { found: true, path, version }; version is null when the program did not answer. */
const findClaude = async (options = {}) => {
  const bin = await locate(options);
  if (!bin) return { found: false, path: null, version: null };
  return { found: true, path: bin, version: await claudeVersion(bin, options) };
};

module.exports = { LOWEST_VERSION, findClaude, isTooOld, parseVersion, nativeInstallPath, run };
