const nodeCrypto = require('crypto');
const { normaliseWorkspaceAddress } = require('./workspaceAddress');

const TTL_MS = 10 * 60 * 1000;
const RETURN_SCHEME = 'alianhub-agents';

const signInPageUrl = (workspaceUrl, { challenge, state }) =>
  `${workspaceUrl}/#/oauth2?code_challenge=${encodeURIComponent(challenge)}&state=${encodeURIComponent(state)}&scheme=${RETURN_SCHEME}`;

/* One browser sign-in at a time. The verifier never leaves the main process; a link is only taken
 * when it carries the state of the sign-in this app started, for the workspace it started it on. */
const createSignInStore = ({ now = Date.now, ttlMs = TTL_MS, randomBytes = nodeCrypto.randomBytes } = {}) => {
  let pending = null;
  let arrived = null;
  const fresh = (entry) => Boolean(entry) && now() - entry.at < ttlMs;

  const begin = (workspace) => {
    const normalised = normaliseWorkspaceAddress(workspace);
    if (!normalised.ok) throw new Error(`Cannot sign in to an unusable address (${normalised.reason})`);
    const verifier = randomBytes(32).toString('base64url');
    const state = randomBytes(24).toString('base64url');
    pending = { state, verifier, workspace: normalised.url, at: now() };
    arrived = null;
    const challenge = nodeCrypto.createHash('sha256').update(verifier).digest('base64url');
    return { state, challenge, url: signInPageUrl(normalised.url, { challenge, state }) };
  };

  const receive = ({ code, userId, state, workspace } = {}) => {
    const entry = pending;
    if (!fresh(entry) || !code || !state || state !== entry.state) return false;
    if (workspace) {
      const named = normaliseWorkspaceAddress(workspace);
      if (!named.ok || named.url !== entry.workspace) return false;
    }
    pending = null;
    arrived = { code: String(code), userId: String(userId || ''), verifier: entry.verifier, workspace: entry.workspace, at: now() };
    return true;
  };

  const take = () => {
    if (!fresh(arrived)) {
      arrived = null;
      return null;
    }
    const { code, userId, verifier, workspace } = arrived;
    arrived = null;
    return { code, userId, verifier, workspace };
  };

  const cancel = () => {
    pending = null;
    arrived = null;
  };

  return { begin, receive, take, cancel };
};

module.exports = { TTL_MS, RETURN_SCHEME, signInPageUrl, createSignInStore };
