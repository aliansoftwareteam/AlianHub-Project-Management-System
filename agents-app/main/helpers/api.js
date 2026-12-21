const REQUEST_TIMEOUT_MS = 15000;

/* The session JWT's audience lists the workspaces (companies) the person belongs to; the server
 * checks every request's companyid header against it. Read without verifying: the server does that. */
const companyIdsFromToken = (token) => {
  try {
    const payload = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    const aud = Array.isArray(payload.aud) ? payload.aud.join(',') : String(payload.aud || '');
    return aud.split(',').map((id) => id.trim()).filter((id) => /^[a-f0-9]{24}$/i.test(id));
  } catch {
    return [];
  }
};

const outcomeOf = (status) => {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 410) return 'removed';
  if (status === 401) return 'signedOut';
  return 'failed';
};

const createApi = ({ fetchImpl = fetch, secrets, workspace }) => {
  const send = async (method, path, { headers = {}, body } = {}) => {
    let response;
    try {
      response = await fetchImpl(`${workspace()}${path}`, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      return { status: 0, body: null };
    }
    let parsed = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed };
  };

  const exchangeCode = async ({ code, userId, verifier }) => {
    const res = await send('POST', '/api/v1/auth/loginAuthTracker', { body: { code, userId, codeVerifier: verifier } });
    const session = res.body;
    if (res.status !== 200 || !session || !session.accessToken || !session.refreshToken) return { ok: false };
    const stored = secrets.setSession({ accessToken: session.accessToken, refreshToken: session.refreshToken, userId: session.uid });
    return { ok: true, userId: String(session.uid || ''), persisted: stored.persisted };
  };

  /* The server rotates the refresh token on every use, so the new one replaces the stored one. */
  const refresh = async () => {
    const refreshToken = secrets.refreshToken();
    if (!refreshToken) return { ok: false, signOut: true };
    const res = await send('POST', '/api/v2/generateToken', { headers: { 'refresh-token': refreshToken }, body: { uid: secrets.userId() } });
    if (res.status === 200 && res.body && res.body.token) {
      secrets.setSession({ accessToken: res.body.token, refreshToken: res.body.refreshToken || refreshToken, userId: secrets.userId() });
      return { ok: true };
    }
    const signOut = res.status !== 0 && (Boolean(res.body && res.body.isLogout) || res.status === 400 || res.status === 401);
    return { ok: false, signOut };
  };

  const authorised = async (method, path, body) => {
    const attempt = () => {
      const token = secrets.accessToken();
      const [companyId] = companyIdsFromToken(token);
      const headers = { Authorization: `Bearer ${token}` };
      if (companyId) headers.companyid = companyId;
      return send(method, path, { headers, body });
    };
    if (!secrets.accessToken()) {
      const refreshed = await refresh();
      if (!refreshed.ok) return { status: refreshed.signOut ? 401 : 0, body: null, outcome: refreshed.signOut ? 'signedOut' : 'failed' };
    }
    let res = await attempt();
    if (res.status === 401) {
      const refreshed = await refresh();
      if (!refreshed.ok) return { ...res, outcome: refreshed.signOut ? 'signedOut' : 'failed' };
      res = await attempt();
    }
    return { ...res, outcome: res.status === 0 ? 'failed' : outcomeOf(res.status) };
  };

  const registerComputer = async ({ installId, name, appVersion }) => {
    const res = await authorised('POST', '/api/v2/agents/computers', { installId, name, appVersion });
    const computer = res.outcome === 'ok' && res.body && res.body.data && res.body.data.computer;
    return { outcome: res.outcome === 'ok' && !(computer && computer._id) ? 'failed' : res.outcome, computer: computer || null };
  };

  const sendAlive = async (computerId, appVersion) => {
    const res = await authorised('POST', `/api/v2/agents/computers/${encodeURIComponent(computerId)}/alive`, { appVersion });
    return { outcome: res.status === 404 ? 'unknown' : res.outcome };
  };

  /* Ends the session on the server too, so the refresh token is dead even if a copy exists. */
  const logout = () => authorised('POST', '/api/v2/logout', {}).catch(() => null);

  return { exchangeCode, refresh, registerComputer, sendAlive, logout };
};

module.exports = { companyIdsFromToken, outcomeOf, createApi };
