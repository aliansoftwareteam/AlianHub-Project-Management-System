const nodeFs = require('fs');
const os = require('os');
const path = require('path').win32;
const { execFile } = require('child_process');

const VERSION_TIMEOUT_MS = 15000;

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

const locate = async ({ env = process.env, platform = process.platform, fs = nodeFs, execFileImpl = execFile, home = os.homedir() } = {}) => {
  if (env.AH_CLAUDE_BIN) return fs.existsSync(env.AH_CLAUDE_BIN) ? env.AH_CLAUDE_BIN : null;
  if (platform !== 'win32') {
    const found = await run(execFileImpl, 'which', ['claude']);
    return found.ok && found.stdout.trim() ? found.stdout.trim().split(/\r?\n/)[0] : null;
  }
  const native = nativeInstallPath(home);
  if (fs.existsSync(native)) return native;
  const found = await run(execFileImpl, 'where', ['claude']);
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

module.exports = { findClaude, locate, claudeVersion, parseVersion, nativeInstallPath, exeBehindShim, run };
