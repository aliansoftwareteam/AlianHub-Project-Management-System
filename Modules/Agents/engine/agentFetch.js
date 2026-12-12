const crypto = require('crypto');
const pageAudit = require('./pageAudit');
const egressContext = require('./egressContext');
const fetcher = require('./safeFetch');
const taint = require('../taint');

const UA = 'AlianHub-Skill-Reader/1.0 (+https://alianhub.com)';

const hostOf = (url) => {
    try { return new URL(String(url)).hostname; } catch (e) { return ''; }
};

/* Owner decision of 2026-10-01: a run that has read from a connector makes no further web fetch, because a URL
 * can carry what it just read to a stranger. The connector's own provider calls (callProvider) are not web fetches. */
const refuseAfterConnectorRead = (url) => {
    const name = egressContext.connectorRead();
    if (!name) return;
    throw Object.assign(
        new Error(`connector_read: this run has read from a connector (${name}), so it makes no web fetch after that; ${hostOf(url) || 'the address'} was not contacted`),
        { code: 'connector_read', deterministic: true },
    );
};

/* Agent code reads pages through here, never through pageAudit.js directly (tests/conventions/agent-egress-callers
 * holds that). With the flag on, a read that names no workspace would fall back to the open rules and skip that
 * workspace's list without a trace, so it is refused. The refusal is logged rather than audited: an audit row
 * lives in a workspace's database, and this call has none. The logger is required on refusal only, so a skill
 * that reads pages loads nothing new while the flag is off. */
const inWorkspace = (name) => async (url, ...rest) => {
    refuseAfterConnectorRead(url);
    if (egressContext.isOn() && !(egressContext.get() || {}).companyId) {
        require('../../../Config/loggerConfig').error(`agent egress: ${name} of ${hostOf(url) || 'an unreadable URL'} refused, no workspace in the egress context`);
        throw Object.assign(new Error('this fetch names no workspace, so its egress allowlist cannot apply and it was refused — run it inside egressContext.run({ companyId, actor })'), { code: 'no_workspace' });
    }
    return pageAudit[name](url, ...rest);
};

const sourcesOf = (url, hops) => {
    const found = (Array.isArray(hops) && hops.length ? hops.map((hop) => `https://${hop.host}/`) : [url]).map(taint.fetched).filter(Boolean);
    return found.filter((source, i) => found.findIndex((other) => other.ref === source.ref) === i);
};

/* A data skill's declared read (skills/externalReads.js holds the rules). The allowlist is read live, never the
 * save-time answer; the credential is resolved here and lives only in the request header, which safeFetch drops
 * at the first hop to another origin. `fetcher.safeFetch` is looked up per call so a test server can stand in
 * for DNS. */
const readDeclared = async ({ companyId, actor, url, declaredHosts, credential, maxBytes, timeoutMs, maxRedirects }) => {
    const rules = require('../skills/externalReads');
    refuseAfterConnectorRead(url);
    if (!companyId) throw Object.assign(new Error('a declared read names no workspace, so it was refused'), { code: 'no_workspace', deterministic: true });
    const target = new URL(String(url));
    const scope = { companyId, actor, declaredHosts, listed: await rules.listedHosts(companyId) };
    rules.admitHop(scope, target, 0);
    const secret = credential ? await rules.credentialFor(companyId, credential, target) : null;
    let res;
    try {
        res = await fetcher.safeFetch(target.href, {
            method: 'get',
            timeoutMs,
            maxBytes,
            maxRedirects,
            headers: { 'User-Agent': UA, ...(secret ? { [secret.header]: secret.sent } : {}) },
            sensitiveHeaders: secret ? [secret.header] : [],
            companyId,
            actor,
            beforeHop: (next, hop) => { if (hop > 0) rules.admitHop(scope, new URL(next), hop); },
        });
    } catch (e) {
        throw rules.readFailure(e, secret);
    }
    const found = sourcesOf(target.href, res.hops);
    found.forEach(taint.note);
    const body = rules.scrub(res.body, secret);
    // Of the scrubbed body, so a stored hash can never confirm a guess at the credential.
    const sha256 = crypto.createHash('sha256').update(body).digest('hex');
    return { status: res.status, body, sha256, bytes: res.bytes, hops: res.hops || [], taint: found };
};

/* A connector's call to its provider: the host is fixed in code, never taken from a task or a model, and the call
 * always names a workspace, so that workspace's egress list applies to it like any other agent fetch. A token
 * lives only in the Authorization header, which safeFetch drops at the first hop to another origin, and no
 * redirect is followed. A token endpoint takes its credentials in the form, or as HTTP Basic (`basic`) where it accepts
 * only that (RFC 6749 2.3.1). Nothing read here enters a run's context, so no host is noted as a taint source. */
const basicAuth = ({ id, secret }) => `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64')}`;

const callProvider = async (url, { form = {}, token, basic, timeoutMs, maxBytes } = {}) => {
    if (!(egressContext.get() || {}).companyId) {
        throw Object.assign(new Error('a connector call names no workspace, so it was refused'), { code: 'no_workspace' });
    }
    const res = await fetcher.safeFetch(String(url), {
        method: 'post',
        data: new URLSearchParams(form).toString(),
        timeoutMs,
        maxBytes,
        maxRedirects: 0,
        // GitHub answers a token call as a form unless JSON is asked for; the other providers answer JSON either way.
        headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(basic ? { Authorization: basicAuth(basic) } : {}) },
    });
    return { status: res.status, headers: res.headers || {}, body: res.body };
};

/* Only a host the provider's definition names is reached, and no redirect is followed, so a tool cannot carry the
 * token anywhere else. */
const declaredTarget = (url, hosts) => {
    if (!(egressContext.get() || {}).companyId) {
        throw Object.assign(new Error('a connector call names no workspace, so it was refused'), { code: 'no_workspace' });
    }
    const target = new URL(String(url));
    if (target.protocol !== 'https:' || !hosts.includes(target.hostname)) {
        throw Object.assign(new Error(`${target.hostname || 'that address'} is not a host of this connector, so it was not contacted`), { code: 'host_not_declared', deterministic: true });
    }
    return target;
};

const callApi = async (url, { method = 'get', query = {}, json, token, hosts = [], timeoutMs, maxBytes } = {}) => {
    const target = declaredTarget(url, hosts);
    Object.entries(query).forEach(([name, value]) => target.searchParams.set(name, String(value)));
    const res = await fetcher.safeFetch(target.href, {
        method,
        data: json === undefined ? undefined : JSON.stringify(json),
        timeoutMs,
        maxBytes,
        maxRedirects: 0,
        headers: { 'User-Agent': UA, Accept: 'application/json', ...(json === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        sensitiveHeaders: ['Authorization'],
    });
    return { status: res.status, headers: res.headers || {}, body: res.body };
};

const MCP_HEADERS = /^(accept|content-type|mcp-session-id|mcp-protocol-version|last-event-id)$/i;

/* One request of an app's MCP server, sent as the MCP client built it. Only its protocol headers pass, so the token is
 * the one set here, and it goes only to the connector's own hosts, with no redirect. */
const callMcp = async (url, { method = 'post', body, headers = {}, token, hosts = [], timeoutMs, maxBytes } = {}) => {
    const target = declaredTarget(url, hosts);
    const passed = Object.fromEntries(Object.entries(headers).filter(([name]) => MCP_HEADERS.test(name)));
    const res = await fetcher.safeFetch(target.href, {
        method,
        data: body,
        timeoutMs,
        maxBytes,
        maxRedirects: 0,
        headers: { 'User-Agent': UA, ...passed, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        sensitiveHeaders: ['Authorization'],
    });
    return { status: res.status, headers: res.headers || {}, body: res.body };
};

module.exports = { audit: inWorkspace('audit'), postJson: inWorkspace('postJson'), readDeclared, callProvider, callApi, callMcp };
