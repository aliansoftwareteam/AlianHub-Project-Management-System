const HANDSHAKE_PATH = '/api/v2/tracker/handshake';
const HANDSHAKE_TIMEOUT_MS = 10000;
/* The first AlianHub release whose handshake carries the agentsApp block. */
const MIN_SERVER_VERSION = '15.2.0';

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
    return { outcome: 'serverTooOld', needsServer: MIN_SERVER_VERSION, workspace };
  }
  const minAppVersion = String(agentsApp.minAppVersion);
  if (compareVersions(appVersion, minAppVersion) < 0) return { outcome: 'appTooOld', minAppVersion, workspace };
  return { outcome: 'ok', minAppVersion, workspace };
};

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
  return interpretHandshake({ body }, appVersion);
};

module.exports = { HANDSHAKE_PATH, MIN_SERVER_VERSION, compareVersions, interpretHandshake, runHandshake };
