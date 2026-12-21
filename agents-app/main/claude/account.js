const { execFile, spawn } = require('child_process');
const { run } = require('./find');

const STATUS_TIMEOUT_MS = 20000;
const SIGN_IN_WAYS = Object.freeze({ claude: [], console: ['--console'], sso: ['--sso'] });

/* Plans Claude Code refuses. Anything else, a missing plan included (an API key or a cloud
 * provider), is let through: a refusal at work time is still caught by the stream parser. */
const PLANS_WITHOUT_CLAUDE_CODE = /^(free|claude_free|none)$/i;

/* Only what the app needs is kept: never the e-mail address, organisation or folders it reports. */
const readStatus = (text) => {
  let parsed;
  try {
    parsed = JSON.parse(String(text || '').trim());
  } catch {
    return { known: false, signedIn: false, method: null, plan: null, planOk: true };
  }
  const signedIn = parsed.loggedIn === true;
  const method = typeof parsed.authMethod === 'string' ? parsed.authMethod : null;
  const plan = typeof parsed.subscriptionType === 'string' ? parsed.subscriptionType : null;
  return { known: true, signedIn, method, plan, planOk: !(signedIn && plan && PLANS_WITHOUT_CLAUDE_CODE.test(plan)) };
};

/* Asks Claude Code itself; its own files are never read. */
const signInStatus = async (bin, { execFileImpl = execFile } = {}) => {
  const out = await run(execFileImpl, bin, ['auth', 'status', '--json'], STATUS_TIMEOUT_MS);
  return readStatus(out.stdout);
};

/* Claude's own sign-in, in its own window; the app never sees what is typed there. */
const openSignIn = (bin, { way = 'claude', spawnImpl = spawn } = {}) => new Promise((resolve) => {
  const args = ['auth', 'login', ...(SIGN_IN_WAYS[way] || SIGN_IN_WAYS.claude)];
  let child;
  try {
    child = spawnImpl(bin, args, { detached: true, stdio: 'ignore', windowsHide: false, shell: false });
  } catch {
    resolve({ ok: false });
    return;
  }
  child.on('error', () => resolve({ ok: false }));
  child.on('exit', (code) => resolve({ ok: code === 0, code }));
});

module.exports = { SIGN_IN_WAYS, PLANS_WITHOUT_CLAUDE_CODE, readStatus, signInStatus, openSignIn };
