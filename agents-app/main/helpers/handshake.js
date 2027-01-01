const { normaliseWorkspaceAddress } = require('./workspaceAddress');

const HANDSHAKE_PATH = '/api/v2/tracker/handshake';
const HANDSHAKE_TIMEOUT_MS = 10000;

const versionParts = (version) => String(version || '').split('-')[0].split('.').map((n) => Number(n) || 0);

const compareVersions = (a, b) => {
  const [x, y] = [versionParts(a), versionParts(b)];
  for (let i = 0; i < 3; i += 1) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  }
  return 0;
};

/* Only no answer at all means unreachable; a proxy's error page or another site is "not AlianHub". */
const interpretHandshake = ({ body, error } = {}, appVersion) => {
  if (error) return { outcome: 'unreachable' };
  const data = body && typeof body === 'object' ? body.data : null;
  if (!data || data.app !== 'alianhub') return { outcome: 'notAlianHub' };
  const workspace = { name: String(data.name || ''), version: String(data.version || '') };
  const agentsApp = data.agentsApp;
  if (!agentsApp || typeof agentsApp !== 'object' || !agentsApp.minAppVersion) {
    return { outcome: 'serverTooOld', workspace };
  }
  const minAppVersion = String(agentsApp.minAppVersion);
  if (compareVersions(appVersion, minAppVersion) < 0) return { outcome: 'appTooOld', minAppVersion, workspace };
  return { outcome: 'ok', minAppVersion, workspace };
};

/* The app can't know which release will be the first with agentsApp, so an old server is told by the version it runs. */
const refusalOf = ({ outcome, minAppVersion, workspace }) => ({
  key: `errors.${outcome}`,
  params: { version: minAppVersion || (workspace && workspace.version) || '' },
});

/* Where the answer came from: a typed address may lead on to https, to www or into a folder. */
const answeredAt = (responseUrl, workspaceUrl) => {
  const address = String(responseUrl || '').split(/[?#]/)[0].replace(/\/+$/, '');
  return normaliseWorkspaceAddress(address.endsWith(HANDSHAKE_PATH) ? address.slice(0, -HANDSHAKE_PATH.length) : workspaceUrl);
};

/* No token goes with this request, so it may follow any redirect. The address it ends at, `url`, is the one to sign in to. */
const runHandshake = async (workspaceUrl, appVersion, fetchImpl = fetch) => {
  let response;
  try {
    response = await fetchImpl(`${workspaceUrl}${HANDSHAKE_PATH}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(HANDSHAKE_TIMEOUT_MS),
    });
  } catch (error) {
    return interpretHandshake({ error }, appVersion);
  }
  let body = null;
  try {
    body = response.ok ? await response.json() : null;
  } catch {
    body = null;
  }
  const result = interpretHandshake({ body }, appVersion);
  if (result.outcome !== 'ok') return result;
  const address = answeredAt(response.url, workspaceUrl);
  return address.ok ? { ...result, url: address.url } : { outcome: address.reason };
};

module.exports = { HANDSHAKE_PATH, compareVersions, interpretHandshake, refusalOf, runHandshake };
