const crypto = require('crypto');
const agentFetch = require('../Agents/engine/agentFetch');
const egressContext = require('../Agents/engine/egressContext');
const endpoint = require('./endpoint');

/* A server reached at an address each person pastes (Zoho's MCP servers) names its own sign-in: its protected
 * resource metadata (RFC 9728) points at an authorization server, whose metadata (RFC 8414) gives the endpoints.
 * Every endpoint read must be on a host the definition names, so a pasted address never sends a token elsewhere. */
const TIMEOUT_MS = 8000;
const MAX_BYTES = 256 * 1024;
const TTL_MS = 10 * 60 * 1000;
const cache = new Map();

class DiscoveryError extends Error {
    constructor(message) { super(message); this.name = 'DiscoveryError'; this.code = 'sign_in_unknown'; }
}

const httpsUrl = (text) => {
    try {
        const url = new URL(String(text));
        return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
    } catch (e) {
        return null;
    }
};

const readJson = async ({ companyId, actor, url }) => {
    try {
        const res = await egressContext.run(
            { companyId: String(companyId), actor: String(actor || '') },
            () => agentFetch.callApi(url.href, { hosts: [url.hostname], timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES }),
        );
        if (res.status < 200 || res.status >= 300) return null;
        const body = JSON.parse(res.body);
        return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    } catch (e) {
        return null;
    }
};

const firstJson = async (context, urls) => {
    for (const url of urls) {
        // eslint-disable-next-line no-await-in-loop
        const body = await readJson({ ...context, url });
        if (body) return body;
    }
    return null;
};

/* RFC 9728 and 8414 put the well-known segment between the host and the path; servers that ignore the path answer
 * at the root, so both are tried. */
const wellKnown = (base, name) => {
    const path = base.pathname.replace(/\/+$/, '');
    return [...(path ? [new URL(`${base.origin}/.well-known/${name}${path}`)] : []), new URL(`${base.origin}/.well-known/${name}`)];
};

const allowed = (definition, text) => {
    const url = httpsUrl(text);
    return url && endpoint.hostAllowed(definition.egressHosts, url.hostname) ? url : null;
};

const metadataOf = async (context, definition, address) => {
    const resource = await firstJson(context, wellKnown(address, 'oauth-protected-resource'));
    const servers = resource && Array.isArray(resource.authorization_servers) ? resource.authorization_servers : [];
    const issuer = allowed(definition, servers[0]);
    if (!issuer) return null;
    return firstJson(context, [...wellKnown(issuer, 'oauth-authorization-server'), ...wellKnown(issuer, 'openid-configuration')]);
};

const keep = (key, definition) => {
    const now = Date.now();
    for (const [old, entry] of cache) if (entry.until <= now) cache.delete(old);
    cache.set(key, { definition, until: now + TTL_MS });
};

/* The definition this connection signs in with: the endpoints its server named, its own host and theirs as the
 * only hosts, and a registration of its own, since each server keeps its own clients. A grant is kept without a
 * refresh token when the server issues none. */
const definitionAt = async ({ companyId, actor, definition, address }) => {
    const at = httpsUrl(address);
    if (!at || !endpoint.hostAllowed(definition.egressHosts, at.hostname)) throw new DiscoveryError(`${definition.name} cannot be reached at that address.`);
    const key = `${definition.id} ${at.origin}${at.pathname}`;
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.definition;

    const meta = await metadataOf({ companyId, actor }, definition, at);
    const unknown = new DiscoveryError(`${definition.name} did not say how to sign in at that address.`);
    if (!meta) throw unknown;
    const authorize = allowed(definition, meta.authorization_endpoint);
    const token = allowed(definition, meta.token_endpoint);
    const registration = allowed(definition, meta.registration_endpoint);
    const methods = Array.isArray(meta.code_challenge_methods_supported) ? meta.code_challenge_methods_supported : ['S256'];
    if (!authorize || !token || !registration || !methods.includes('S256')) throw unknown;

    const found = {
        ...definition,
        auth: {
            ...definition.auth,
            discover: undefined,
            discovered: true,
            authorizeUrl: authorize.href,
            tokenUrl: token.href,
            registration: 'dynamic',
            registrationUrl: registration.href,
            pkce: 'S256',
            noRefresh: true,
        },
        egressHosts: [...new Set([at.hostname, authorize.hostname, token.hostname, registration.hostname])],
        registrationKey: `${definition.id}@${crypto.createHash('sha256').update(registration.href).digest('hex').slice(0, 24)}`,
    };
    keep(key, found);
    return found;
};

module.exports = { definitionAt, DiscoveryError, cache };
