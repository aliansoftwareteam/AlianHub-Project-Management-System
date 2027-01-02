const crypto = require('crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const store = require('../../Config/secrets');
const logger = require('../../Config/loggerConfig');
const { getRoleType } = require('../../Config/permissionGuard');
const { ROLE_GUEST } = require('../../Config/roleTypes');
const { recordAudit } = require('../Audit/recorder');
const { named } = require('../Agents/connectors/flag');
const socketEmitter = require('../../event/socketEventEmitter');
const { removeCache } = require('../../utils/commonFunctions');
const registry = require('./registry');
const apps = require('./apps');
const api = require('./providerApi');
const hosted = require('./hostedSignIn');
const endpoint = require('./endpoint');

/* One person's connection to their own account at one provider, one live row per person and provider. The access
 * and refresh tokens are kept in the secrets store under the kind `connector` and the row holds their handles
 * only; nothing here returns, logs, audits or emits a token, and no caller is handed anything but a handle or,
 * from `accessTokenFor`, the access token it needs for one call. */

const T = SCHEMA_TYPE.CONNECTOR_CONNECTIONS;
const LOG = '[connectors]';
const SECRET_KIND = 'connector';
const STATE_AUDIENCE = 'alianhub:connector-oauth';
const STATE_TTL_SECONDS = 600;
const MAX_STATE_LENGTH = 2000;
const MAX_CODE_LENGTH = 2048;
const EXPIRY_SKEW_MS = 60 * 1000;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const ERROR_CODE = /^[a-z0-9_]{1,60}$/;
const STATUS = Object.freeze({ PENDING: 'pending', CONNECTED: 'connected', BROKEN: 'broken', REAUTH: 'reauth_required', REVOKED: 'revoked' });
const BY = Object.freeze({
    SELF: 'self', ADMIN: 'admin', MEMBER_REMOVED: 'member_removed', SERVER_REMOVED: 'server_removed', RECONNECTED: 'reconnected', LATE_GRANT: 'late_grant',
});
const SIGN_IN = Object.freeze({ REGISTERED_APP: 'registered_app', SELF_REGISTER: 'self_register', PERSONAL_TOKEN: 'personal_token', NONE: 'no_sign_in' });
const OPEN_ACCOUNT = 'open';
const KEY_ACCOUNT = 'personal_token';
const MAX_PERSONAL_TOKEN = 4096;
const SECRET_LABEL = Object.freeze({ refresh: 'refresh token', access: 'access token' });
const REVOKE_RETRY_MS = 60 * 60 * 1000;
const MAX_REVOKE_ATTEMPTS = 7;
const MAX_CLOSE_TRIES = 3;

class ConnectionError extends Error {
    constructor(status, message, code) { super(message); this.name = 'ConnectionError'; this.status = status; this.code = code || ''; }
}

const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);
const actorOf = (actor) => (actor && typeof actor === 'object' ? actor : { id: actor });
const hash = (text) => crypto.createHash('sha256').update(String(text)).digest('hex');
const challengeOf = (verifier) => crypto.createHash('sha256').update(String(verifier)).digest('base64url');
const { apiBase, callbackPath, redirectUri } = require('./callbacks');
const fallbackOrigin = () => String(process.env.WEBURL || '').split(',').map((entry) => entry.trim().replace(/\/+$/, '')).find(Boolean) || apiBase();
const stateSecret = () => {
    const secret = String(process.env.JWT_SECRET || '');
    if (!secret) throw new ConnectionError(503, 'The server has no signing key, so a connection cannot be started.', 'no_signing_key');
    return `${secret}::connector-oauth-state`;
};

const companyAppsOf = (companyId) => apps.companyProviders(companyId).then((list) => ({ companyApps: list }));
const definitionOf = (provider) => registry.get(provider);
const custom = () => require('./customServers');
const policy = () => require('./connectPolicy');

const POLICY_REFUSED = Object.freeze({
    role_blocked: 'Your admin does not allow your role to connect this app.',
    approval_needed: 'An admin has to approve your request before you can connect this app.',
});
/* Who may connect an app (task 116), checked on the server at every step of connecting, not only on the screen. */
const refuseByPolicy = async (companyId, userId, provider) => {
    const why = await policy().refusalFor({ companyId, userId, provider });
    if (why) throw new ConnectionError(403, POLICY_REFUSED[why], why);
};

/* A catalog provider's definition is fixed at boot; a custom server's is built from its workspace's row (096). */
const definitionFor = async (companyId, provider) => definitionOf(provider) || (custom().isCustomId(provider) ? custom().definitionFor(companyId, provider) : null);
/* A server that names its own sign-in (auth.discover) is read for it at the connection's address. */
const signInAt = async ({ companyId, actor, definition, address }) => {
    try {
        return await require('./discovery').definitionAt({ companyId, actor, definition, address });
    } catch (error) {
        if (error && error.name === 'DiscoveryError') throw new ConnectionError(502, error.message, error.code);
        throw error;
    }
};
const signInFor = async ({ companyId, actor, definition, row }) => (definition && definition.auth.discover === true
    ? signInAt({ companyId, actor, definition, address: (await endpointFor({ companyId, row, definition })).url })
    : definition);
/* Apps served by one server (Zoho Mail and Zoho CRM on one Zoho MCP server) name the same `mcp.sharedAddress`, so a
 * person who connected one of them is not asked for the address again: it is copied from that connection. */
const sharedSiblingsOf = async ({ companyId, userId, definition }) => {
    const group = definition && definition.mcp && definition.mcp.sharedAddress;
    if (!group) return [];
    const siblings = registry.list().filter((other) => other.id !== definition.id && other.mcp && other.mcp.sharedAddress === group);
    const rows = await Promise.all(siblings.map((sibling) => find(companyId, userId, sibling.id)));
    // A broken or expired sibling may hold an address that no longer works, so it is asked for again.
    return rows.filter((row) => holdsToken(row) && row.status === STATUS.CONNECTED && row.handles.endpoint);
};

const sharedAddressOf = async ({ companyId, userId, definition }) => {
    for (const row of await sharedSiblingsOf({ companyId, userId, definition })) {
        // eslint-disable-next-line no-await-in-loop
        const kept = await store.resolve({ companyId, handle: row.handles.endpoint }).catch(() => null);
        try {
            const secret = kept ? JSON.parse(kept) : null;
            if (secret && typeof secret === 'object') return { ...(row.vars || {}), ...secret };
        } catch (e) {
            // An unreadable address is asked for again.
        }
    }
    return null;
};

/* Listing connectors only marks a shared address as known, so the stored address is looked up, never decrypted. */
const publicVarsFor = async ({ companyId, userId, definition }) => {
    if (!endpoint.hasVars(definition)) return {};
    let sibling = null;
    for (const row of await sharedSiblingsOf({ companyId, userId, definition })) {
        // eslint-disable-next-line no-await-in-loop
        if (await store.describe({ companyId, handle: row.handles.endpoint }).then(() => true, () => false)) { sibling = row; break; }
    }
    const known = (spec) => Boolean(sibling) && (spec.secret || Boolean((sibling.vars || {})[spec.name]));
    return { vars: endpoint.publicVars(definition).map((spec) => (known(spec) ? { ...spec, known: true } : spec)) };
};

const nameOf = (provider, definition) => (definition || definitionOf(provider) || {}).name || String(provider);

const signInsOf = async (companyId, definition) => (definition.custom ? [...definition.signIns] : registry.signIns(definition.id, await companyAppsOf(companyId)));

/* Offered needs a definition, a name in CONNECTORS, and an app. The name is checked first and the instance app
 * next, both without the database, so a provider that is off or set by the instance is answered without a company
 * app lookup; only a named provider with no instance app reads `connector_apps`. */
const isOffered = async (companyId, provider) => {
    if (custom().isCustomId(provider)) return custom().isOffered(companyId, provider);
    if (!definitionOf(provider) || !named().includes(String(provider))) return false;
    if (registry.isOffered(provider, { companyApps: [] })) return true;
    const { companyApps } = await companyAppsOf(companyId);
    return companyApps.includes(String(provider));
};

const live = (userId, provider) => ({ provider: String(provider), userId: String(userId), deletedStatusKey: { $ne: 1 } });
const find = async (companyId, userId, provider) => plain(await MongoDbCrudOpration(companyId, { type: T, data: [live(userId, provider)] }, 'findOne'));
const byId = async (companyId, connectionId) => (OBJECT_ID.test(String(connectionId || ''))
    ? plain(await MongoDbCrudOpration(companyId, { type: T, data: [{ _id: connectionId, deletedStatusKey: { $ne: 1 } }] }, 'findOne'))
    : null);
/* Writes only to a live row and answers null once it is closed, so a writer that lost a race with a disconnect
 * learns it instead of putting tokens on a closed row. */
const update = async (companyId, row, change) => plain(await MongoDbCrudOpration(companyId, {
    type: T, data: [{ _id: row._id, deletedStatusKey: { $ne: 1 } }, change, { returnDocument: 'after' }],
}, 'findOneAndUpdate'));
/* A pasted token is used as it is and never refreshed, so its row holds the access token alone. A connection to a
 * server that needs no sign-in holds no token at all, only, at most, the handle of an address that carries a key. */
const isPersonalToken = (row) => Boolean(row && row.signIn === SIGN_IN.PERSONAL_TOKEN);
const isOpen = (row) => Boolean(row && row.signIn === SIGN_IN.NONE);
const tokenHandle = (row) => {
    if (!row || !row.handles) return null;
    if (isOpen(row)) return row.handles.endpoint || null;
    return isPersonalToken(row) ? row.handles.access : (row.handles.refresh || row.handles.access);
};
const holdsToken = (row) => Boolean(tokenHandle(row)) || (isOpen(row) && Boolean(row.connectedAt));
const handlesOf = (row) => Object.fromEntries(Object.entries((row && row.handles) || {}).filter(([, handle]) => Boolean(handle)));
const retireAll = async (companyId, handles, actor) => {
    for (const handle of Object.values(handles || {}).filter(Boolean)) {
        // eslint-disable-next-line no-await-in-loop
        await store.retire({ companyId, handle, actor });
    }
};

const audit = (companyId, actor, action, provider, meta = {}, definition = null) => {
    const who = actorOf(actor);
    recordAudit(companyId, {
        actorId: String(who.id || 'system'), ...(who.ip ? { ip: String(who.ip) } : {}),
        action, entityType: 'connector', entityId: String(provider), entityName: nameOf(provider, definition), meta,
    });
};

const CACHE_KEY = (companyId, userId) => `connectors:${companyId}:${userId}`;

/* A change to a person's connections is pushed to their own sessions and clears their cached list, like a sibling
 * route. The relay to the client and the My-connections screen land with 072; the event name, module and cache
 * key are fixed here for it to read. No token or account id is ever in the payload. */
const announce = async (companyId, userId, provider, change) => {
    await removeCache(CACHE_KEY(String(companyId), String(userId)));
    socketEmitter.emit('update', {
        type: 'update', module: 'connector', companyId: String(companyId),
        data: { userId: String(userId), provider: String(provider), change },
        actor: { kind: 'person' }, depth: 1,
    });
};

/* A removed member keeps a row in the member list, so "has a row" is not "has a seat". Three answers, not two: a
 * seat, no seat, or a read that failed. The daily sweep must tell "no seat" from "could not tell", or a database
 * blip would make every member look departed and revoke them all; `hasSeat` keeps the two-value, fail-closed form
 * its callers want, where anything but a seat refuses one call. */
const SEAT = Object.freeze({ YES: 'yes', NO: 'no', UNKNOWN: 'unknown' });
const seatOf = async (companyId, userId) => {
    try {
        const role = await getRoleType(companyId, userId, { throwOnError: true });
        return role !== null && role !== undefined && role !== ROLE_GUEST ? SEAT.YES : SEAT.NO;
    } catch (e) {
        return SEAT.UNKNOWN;
    }
};
const hasSeat = async (companyId, userId) => (await seatOf(companyId, userId)) === SEAT.YES;

/* What the person sees of their own connection: the account it belongs to, never a token or its handle. */
const view = (provider, row) => {
    const connected = holdsToken(row);
    const broken = connected && row.status === STATUS.BROKEN;
    return {
        provider,
        connectionId: connected ? String(row._id) : null,
        connected,
        status: connected ? row.status || STATUS.CONNECTED : null,
        account: connected ? { label: String((row.account && row.account.label) || '') } : null,
        signIn: connected ? row.signIn || SIGN_IN.REGISTERED_APP : null,
        products: connected ? [...(row.products || [])] : [],
        scopes: connected ? [...(row.scopes || [])] : [],
        ...(connected && row.vars && Object.keys(row.vars).length ? { vars: { ...row.vars } } : {}),
        toolPermissions: connected ? (row.toolPermissions || []).map(({ key, permission }) => ({ key: String(key), permission: String(permission) })) : [],
        connectedAt: connected ? row.connectedAt || null : null,
        lastUsedAt: connected ? row.lastUsedAt || null : null,
        brokenReason: broken ? row.lastError || '' : '',
        brokenAt: broken ? row.brokenAt || null : null,
    };
};

/* What an owner or admin sees of a member's connection: that it exists and what it may do, not whose account it is. */
const memberView = (row) => ({
    userId: String(row.userId),
    provider: row.provider,
    connectionId: String(row._id),
    status: row.status || STATUS.CONNECTED,
    products: [...(row.products || [])],
    scopes: [...(row.scopes || [])],
    connectedAt: row.connectedAt || null,
    lastUsedAt: row.lastUsedAt || null,
    brokenAt: row.status === STATUS.BROKEN ? row.brokenAt || null : null,
});

/* The view, with a connection whose refresh token was revoked from the stored-secrets screen shown as ended. */
const describe = async (companyId, userId, provider) => {
    const row = await find(companyId, userId, provider);
    if (!holdsToken(row)) return view(provider, null);
    const handle = tokenHandle(row);
    const held = handle ? await store.describe({ companyId, handle }).then(() => true).catch(() => false) : true;
    return view(provider, held ? row : null);
};

const scopesForProducts = (definition, products) => registry.scopesIn(definition, Array.isArray(products) && products.length ? products : Object.keys(definition.products));

/* The state names the workspace, the person and the provider and is signed; what makes it single-use and ties it
 * to one session is the row, which keeps a hash of its id, the session that asked and the PKCE verifier. Starting
 * again replaces the earlier attempt. The app that will issue the token is recorded now (FR-6). */
/* An attempt at a pasted address holds that address in the secrets store. Once the attempt is spent, abandoned or
 * closed, a handle the connection does not also hold is retired. */
const attemptEndpointOf = (row) => {
    const handle = row && row.oauth && row.oauth.endpoint;
    return handle && handle !== (row.handles && row.handles.endpoint) ? handle : null;
};
const dropAttempt = async (companyId, row, actor) => {
    const handle = attemptEndpointOf(row);
    if (handle) await store.retire({ companyId, handle, actor }).catch(() => {});
};

const beginConsent = async ({ companyId, userId, sessionId, provider, definition, products, origin, app, scopes, vars = {}, endpointHandle = null }) => {
    const jti = crypto.randomBytes(32).toString('hex');
    const verifier = crypto.randomBytes(48).toString('base64url');
    const oauth = {
        stateHash: hash(jti), verifier, challenged: definition.auth.pkce === 'S256', sessionId: String(sessionId), origin: String(origin || ''), products: [...products], vars: { ...vars },
        ...(endpointHandle ? { endpoint: endpointHandle } : {}),
    };
    const existing = await find(companyId, userId, provider);
    await dropAttempt(companyId, existing, { id: String(userId) });
    // The products the person ticked ride on the attempt; a live connection keeps its own until `complete` applies them.
    const set = { oauth, provider: String(provider), app: { source: app.source, appId: app.appId } };
    if (existing) await update(companyId, existing, { $set: set });
    else {
        await MongoDbCrudOpration(companyId, {
            type: T,
            data: { _id: new mongoose.Types.ObjectId(), companyId: String(companyId), userId: String(userId), status: STATUS.PENDING, handles: {}, createdBy: String(userId), deletedStatusKey: 0, ...set },
        }, 'save');
    }
    const state = jwt.sign(
        { companyId: String(companyId), userId: String(userId), provider, jti },
        stateSecret(),
        { algorithm: 'HS256', audience: STATE_AUDIENCE, expiresIn: STATE_TTL_SECONDS },
    );
    const sent = app.source === 'hosted' ? hosted.wrapState(state) : state;
    return { url: api.consentUrl({ definition, clientId: app.clientId, redirectUri: redirectUri(provider, app), scopes, state: sent, challenge: challengeOf(verifier) }) };
};

const varsFor = (definition, given) => {
    try {
        return endpoint.readVars(definition, given);
    } catch (error) {
        if (error instanceof endpoint.EndpointError) throw new ConnectionError(error.status, error.message, error.code);
        throw error;
    }
};

const start = async ({ companyId, userId, sessionId, provider, products, origin, vars }) => {
    if (!sessionId) throw new ConnectionError(403, 'Sign in again before connecting an account.', 'no_session');
    if (!apiBase()) throw new ConnectionError(409, 'APIURL is not set on the server, so the provider cannot be told where to return.', 'apiurl_missing');
    if (!(await isOffered(companyId, provider))) throw new ConnectionError(404, 'This connector is not available.', 'provider_off');
    await refuseByPolicy(companyId, userId, provider);
    const definition = await definitionFor(companyId, provider);
    let scopes;
    try {
        scopes = scopesForProducts(definition, products);
    } catch (e) {
        throw new ConnectionError(400, 'Those products are not offered by this connector.', 'bad_products');
    }
    if (!(await signInsOf(companyId, definition)).includes(registry.SIGN_IN.OAUTH)) {
        throw new ConnectionError(409, 'This connector is connected by pasting a token of your own.', 'token_only');
    }
    const shared = definition.auth.discover === true ? await sharedAddressOf({ companyId, userId, definition }) : null;
    const { plain, secret } = varsFor(definition, { ...(shared || {}), ...(vars || {}) });
    const chosen = products || Object.keys(definition.products);
    if (definition.auth.discover === true) {
        // The address is kept in the secrets store from the start, so the attempt on the row holds only its handle.
        const found = await signInAt({ companyId, actor: userId, definition, address: endpoint.resolve(definition, { ...plain, ...secret }).url });
        const app = await apps.resolveApp({ companyId, provider, actor: userId, definition: found });
        const made = await keepSecretVars({ companyId, userId, provider, secret, who: { id: String(userId) }, definition });
        return beginConsent({ companyId, userId, sessionId, provider, definition: found, products: chosen, origin, app, scopes, vars: plain, endpointHandle: made.endpoint || null });
    }
    const app = await apps.resolveApp({ companyId, provider, actor: userId });
    return beginConsent({ companyId, userId, sessionId, provider, definition, products: chosen, origin, app, scopes, vars: plain });
};

/* Re-consents for the products the person ticked (incremental consent, FR-10). The live connection keeps its
 * current products, and is unchanged and unaudited, until the new consent completes; only the scopes the provider
 * grants are stored, so a product stays off until its consent comes back. */
const setProducts = async ({ companyId, userId, sessionId, provider, connectionId, products, origin }) => {
    if (!sessionId) throw new ConnectionError(403, 'Sign in again before changing products.', 'no_session');
    if (!(await isOffered(companyId, provider))) throw new ConnectionError(404, 'This connector is not available.', 'provider_off');
    await refuseByPolicy(companyId, userId, provider);
    const row = await find(companyId, userId, provider);
    if (!row || String(row._id) !== String(connectionId) || !holdsToken(row)) throw new ConnectionError(404, 'There is no such connection.', 'not_connected');
    const definition = await definitionFor(companyId, provider);
    let scopes;
    try {
        scopes = scopesForProducts(definition, products);
    } catch (e) {
        throw new ConnectionError(400, 'Those products are not offered by this connector.', 'bad_products');
    }
    const found = await signInFor({ companyId, actor: userId, definition, row });
    const app = await apps.resolveApp({ companyId, provider, actor: userId, definition: found });
    return beginConsent({ companyId, userId, sessionId, provider, definition: found, products, origin, app, scopes, vars: row.vars || {} });
};

const readState = (state) => {
    if (typeof state !== 'string' || !state || state.length > MAX_STATE_LENGTH) return null;
    try {
        const claims = jwt.verify(state, stateSecret(), { algorithms: ['HS256'], audience: STATE_AUDIENCE });
        const known = Boolean(claims) && (!!definitionOf(claims.provider) || custom().isCustomId(claims.provider));
        const whole = known && OBJECT_ID.test(String(claims.companyId)) && OBJECT_ID.test(String(claims.userId)) && typeof claims.jti === 'string';
        return whole ? claims : null;
    } catch (e) {
        return null;
    }
};

const pendingFilter = (claims) => ({ ...live(claims.userId, claims.provider), 'oauth.stateHash': hash(claims.jti) });

/* Answers the row as it was and clears the attempt in one write, so two requests cannot both use a state. */
const consume = async (claims) => plain(await MongoDbCrudOpration(claims.companyId, { type: T, data: [pendingFilter(claims), { $unset: { oauth: 1 } }] }, 'findOneAndUpdate'));

/* Where the public callback sends the browser. It holds no session, so it exchanges nothing: it hands the code to
 * the page the person is signed in on, in the URL fragment, which no server or referrer ever receives. */
const returnFor = async ({ provider, state, code, error }) => {
    const nowhere = (reason) => ({ origin: fallbackOrigin(), path: '/', query: { connector: String(provider || ''), result: 'error', reason } });
    const claims = readState(state);
    if (!claims || claims.provider !== provider) return nowhere('state');
    if (!(await isOffered(claims.companyId, provider))) return nowhere('off');
    const row = plain(await MongoDbCrudOpration(claims.companyId, { type: T, data: [pendingFilter(claims)] }, 'findOne'));
    if (!row) return nowhere('state');
    const target = { origin: (row.oauth && row.oauth.origin) || fallbackOrigin(), path: `/${claims.companyId}/connections` };
    const given = typeof code === 'string' && code && code.length <= MAX_CODE_LENGTH ? code : '';
    if (error || !given) {
        await dropAttempt(claims.companyId, await consume(claims), { id: String(claims.userId) });
        // The provider's error is reflected to the page, so clamp it to a code's shape as the token call does.
        const reason = error ? (ERROR_CODE.test(String(error)) ? String(error) : 'provider_error') : 'no_code';
        return { ...target, query: { connector: provider, result: 'error', reason } };
    }
    return { ...target, query: { connector: provider, state, code: given } };
};

const refusedByProvider = (definition, out) => {
    if (api.isGrantRefused(definition, out.error)) return new ConnectionError(400, 'The provider did not accept this sign-in. Start again from the Connections page.', out.error);
    return new ConnectionError(502, `The provider could not complete the connection (${out.error}${out.detail ? `: ${out.detail}` : ''}).`, out.error);
};

const keep = async ({ companyId, userId, provider, handle, key, value, actor, definition = null }) => {
    if (handle) {
        try {
            return (await store.rotate({ companyId, handle, value, actor })).handle;
        } catch (error) {
            if (!['revoked', 'not_found'].includes(error.code)) throw error;
        }
    }
    const name = `${nameOf(provider, definition)} connection of ${userId}: ${SECRET_LABEL[key]}`;
    return (await store.create({ companyId, name, kind: SECRET_KIND, value, actor })).handle;
};

const lifetimeOf = (seconds) => {
    const n = Number(seconds);
    return new Date(Date.now() + (Number.isFinite(n) && n > 0 ? n : 0) * 1000);
};

/* Another live connection of the same person to the same account at the same provider shares one grant, and
 * revoking any token of a grant ends all of it. The live-row index keeps this to the transient reconnect window. */
const sharesGrant = async (companyId, row) => {
    const id = row.account && row.account.id;
    if (!id) return false;
    const others = ((await MongoDbCrudOpration(companyId, { type: T, data: [{ provider: String(row.provider), userId: String(row.userId), deletedStatusKey: { $ne: 1 } }] }, 'find')) || []).map(plain);
    return others.some((other) => String(other._id) !== String(row._id) && holdsToken(other) && other.account && other.account.id === id);
};

/* Which token the revoke call uses. Google revokes the refresh token in a form field; Slack takes no refresh token
 * and revokes an access token, refreshing an expired one first; Dropbox revokes an access token in a bearer header.
 * `auth.revokeWith: 'access'` selects resolving an access token here; `auth.revokeAuth` (in providerApi) selects how
 * it is sent. The access-token path bypasses the seat check on purpose — member removal must revoke a departed
 * person's grant — and never throws, so a disconnect is not blocked by a mint that fails. */
const revokeToken = async ({ companyId, actor, provider, row, definition }) => {
    if (!row.handles.refresh) return row.handles.access ? store.resolve({ companyId, handle: row.handles.access }).catch(() => null) : null;
    const refreshToken = await store.resolve({ companyId, handle: row.handles.refresh }).catch(() => null);
    if (definition.auth.revokeWith !== 'access') return refreshToken;
    const fresh = row.handles.access && row.accessExpiresAt && new Date(row.accessExpiresAt).getTime() - EXPIRY_SKEW_MS > Date.now();
    if (fresh) return store.resolve({ companyId, handle: row.handles.access }).catch(() => null);
    const app = refreshToken ? await apps.resolveApp({ companyId, provider }).catch(() => null) : null;
    if (!app) return null;
    const out = await api.refresh({ definition, companyId, actor: actorOf(actor).id, client: app, refreshToken });
    return out.ok ? api.tokensOf(definition, out.body).access_token || null : null;
};

/* A pasted token was made by the person at the provider, and only they can revoke it there. */
const revokeAtProvider = async ({ companyId, actor, provider, row }) => {
    if (!holdsToken(row) || isPersonalToken(row) || isOpen(row)) return 'skipped';
    const definition = await definitionFor(companyId, provider);
    if (!definition) return 'skipped';
    if (await sharesGrant(companyId, row)) return 'shared';
    const token = await revokeToken({ companyId, actor, provider, row, definition });
    if (!token) return 'skipped';
    const out = await api.revoke({ definition, companyId, actor: actorOf(actor).id, token, viaService: Boolean(row.app && row.app.source === 'hosted') });
    return out.ok ? (out.skipped ? 'no_endpoint' : 'revoked') : 'failed';
};

/* A grant still to be revoked rides on a closed row as `revokeRetry`: written in the same step that takes the
 * handles off a live row, so a crash or a provider that is down leaves something the sweep finds, and on a closed
 * row, so no lookup ever hands its token out. After a failed attempt only the token the revoke call needs stays. */
const pendingRevoke = (handles, by) => ({ handles, attempts: 0, nextAt: new Date(Date.now() + REVOKE_RETRY_MS), by });
const neededToRevoke = (definition, handles) => ({
    ...(handles.refresh ? { refresh: handles.refresh } : {}),
    ...((!handles.refresh || (definition && definition.auth.revokeWith === 'access')) && handles.access ? { access: handles.access } : {}),
});

const revokeParked = async (companyId, row, actor) => {
    const retry = row.revokeRetry;
    // Claimed by its attempt count, so two sweeps never both spend an attempt on one grant.
    const claimed = plain(await MongoDbCrudOpration(companyId, { type: T, data: [
        { _id: row._id, deletedStatusKey: 1, 'revokeRetry.attempts': retry.attempts },
        { $inc: { 'revokeRetry.attempts': 1 }, $set: { 'revokeRetry.nextAt': new Date(Date.now() + REVOKE_RETRY_MS) } },
        { returnDocument: 'after' },
    ] }, 'findOneAndUpdate'));
    if (!claimed) return null;
    const { attempts: attempt, handles } = claimed.revokeRetry;
    const definition = await definitionFor(companyId, row.provider).catch(() => null);
    const result = await revokeAtProvider({ companyId, actor, provider: row.provider, row: { ...claimed, handles } }).catch(() => 'failed');
    const again = result === 'failed' && attempt < MAX_REVOKE_ATTEMPTS;
    const kept = again ? neededToRevoke(definition, handles) : {};
    await retireAll(companyId, Object.fromEntries(Object.entries(handles).filter(([key]) => !kept[key])), actor);
    await MongoDbCrudOpration(companyId, {
        type: T, data: [{ _id: row._id, deletedStatusKey: 1 }, again ? { $set: { 'revokeRetry.handles': kept } } : { $unset: { revokeRetry: 1 } }],
    }, 'updateOne');
    const outcome = result === 'failed' && !again ? 'gave_up' : result;
    audit(companyId, actor, 'connector.revoke', row.provider, { userId: String(row.userId), by: retry.by, provider: outcome, attempt, ...(again ? { retry: true } : {}) }, definition);
    return outcome;
};

/* A grant that no live row holds any more (an earlier account's on a reconnect, or one granted to a row that was
 * closed meanwhile) gets a closed row of its own to ride on. */
const parkAndRevoke = async ({ companyId, from, handles, by, actor }) => {
    if (!Object.keys(handles).length) return null;
    const row = {
        _id: new mongoose.Types.ObjectId(), companyId: String(companyId), userId: String(from.userId), provider: String(from.provider),
        status: STATUS.REVOKED, signIn: from.signIn, kind: from.kind, account: from.account, app: from.app, accessExpiresAt: from.accessExpiresAt,
        handles: {}, deletedStatusKey: 1, disconnectedAt: new Date(), disconnectedBy: by, createdBy: String(actorOf(actor).id || ''),
        revokeRetry: pendingRevoke(handles, by),
    };
    await MongoDbCrudOpration(companyId, { type: T, data: row }, 'save');
    return revokeParked(companyId, row, actor);
};

const retryRevokes = async (companyId) => {
    const due = ((await MongoDbCrudOpration(companyId, { type: T, data: [{ deletedStatusKey: 1, 'revokeRetry.nextAt': { $lte: new Date(Date.now()) } }] }, 'find')) || []).map(plain);
    for (const row of due) {
        // eslint-disable-next-line no-await-in-loop
        await revokeParked(companyId, row, { id: 'system' }).catch((error) => {
            logger.error(`${LOG} retrying a provider revoke failed: ${(error && error.name) || 'Error'}`);
        });
    }
};

/* The account a connection belongs to: from the token answer, or with one call when the answer names none. */
const accountFrom = async ({ definition, companyId, userId, answer, accessToken }) => {
    const unnamed = () => new ConnectionError(502, 'The provider did not identify the account.', 'no_account');
    let account = { id: '', label: '' };
    if (typeof definition.readAccount === 'function') {
        try {
            const read = definition.readAccount({ tokenResponse: answer }) || {};
            account = { id: String(read.id || ''), label: String(read.label || '').slice(0, 254) };
        } catch (e) {
            if (!definition.account) throw unnamed();
        }
    }
    if (!account.id && definition.account) {
        const out = await api.readAccountWith({ definition, companyId, actor: userId, token: accessToken });
        if (out.ok) account = out.account;
    }
    if (!account.id) throw unnamed();
    return account;
};

/* Only the session that started the attempt completes it. The state is used up before anything is checked against
 * it, so a refused attempt cannot be tried again. Only the scopes the provider actually granted are stored. */
const complete = async ({ companyId, userId, sessionId, provider, state, code, actor }) => {
    const refused = (reason = 'state_invalid') => new ConnectionError(400, 'This connection attempt is no longer valid. Start again from the Connections page.', reason);
    const definition = await definitionFor(companyId, provider);
    if (!definition || (definition.custom && !(await isOffered(companyId, provider)))) throw new ConnectionError(404, 'This connector is not available.', 'provider_off');
    const claims = readState(state);
    if (!claims || claims.companyId !== String(companyId) || claims.userId !== String(userId) || claims.provider !== provider) throw refused();
    const given = typeof code === 'string' ? code.trim() : '';
    if (!given || given.length > MAX_CODE_LENGTH) throw refused('no_code');
    const row = await consume(claims);
    if (!row) throw refused('state_used');
    const pending = row.oauth || {};
    const who = actor || { id: String(userId) };
    const endpointHandle = pending.endpoint || (row.handles && row.handles.endpoint) || null;
    const asSent = { ...row, vars: pending.vars || row.vars || {}, handles: { ...(row.handles || {}), ...(endpointHandle ? { endpoint: endpointHandle } : {}) } };
    try {
        if (!sessionId || pending.sessionId !== String(sessionId)) throw refused();
        if (definition.auth.pkce === 'S256' && !pending.verifier) throw refused('no_verifier');
        await refuseByPolicy(companyId, userId, provider);
        const signedInWith = await signInFor({ companyId, actor: userId, definition, row: asSent });
        return await completeWith({ companyId, userId, provider, row, pending, given, who, definition: signedInWith, endpointHandle });
    } catch (error) {
        const kept = await find(companyId, userId, provider).catch(() => null);
        const inUse = kept && kept.handles && kept.handles.endpoint === pending.endpoint;
        if (pending.endpoint && !inUse) await store.retire({ companyId, handle: pending.endpoint, actor: who }).catch(() => {});
        throw error;
    }
};

/* A verifier goes only with an attempt whose consent sent a challenge. An attempt begun before `challenged` was
 * recorded sent one for every PKCE provider but Slack, which first asked with PKCE in that release. */
const sentChallenge = (pending, definition) => (typeof pending.challenged === 'boolean'
    ? pending.challenged
    : definition.auth.pkce === 'S256' && definition.id !== 'slack');

const completeWith = async ({ companyId, userId, provider, row, pending, given, who, definition, endpointHandle }) => {
    const app = await apps.resolveApp({ companyId, provider, actor: userId, definition });
    const verifier = sentChallenge(pending, definition) ? pending.verifier : undefined;
    const out = await api.exchange({ definition, companyId, actor: userId, client: app, code: given, verifier, redirectUri: redirectUri(provider, app) });
    if (!out.ok && app.source === 'registered' && out.error === 'invalid_client') {
        await require('./registrations').forget({ companyId, definition, actor: userId });
        throw new ConnectionError(409, `${definition.name} no longer knows AlianHub's sign-up. Start again from the Connections page.`, 'registration_dropped');
    }
    if (!out.ok) throw refusedByProvider(definition, out);
    const answer = out.body;
    const tokens = api.tokensOf(definition, answer);
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) throw new ConnectionError(502, 'The provider sent no access token.', 'no_access_token');
    const noRefresh = definition.auth.noRefresh === true;
    if (!noRefresh && (typeof tokens.refresh_token !== 'string' || !tokens.refresh_token)) {
        throw new ConnectionError(409, 'The provider sent no refresh token, so the connection could not be kept. Start again and allow offline access.', 'no_refresh_token');
    }
    const account = await accountFrom({ definition, companyId, userId, answer, accessToken: tokens.access_token });

    // New handles, never the row's own: a disconnect that lands meanwhile takes the row's handles, and rotating
    // the new tokens into them would leave the old grant with no token to revoke it by.
    const handles = endpointHandle ? { endpoint: endpointHandle } : {};
    const kept = noRefresh && !tokens.refresh_token ? [['access', tokens.access_token]] : [['refresh', tokens.refresh_token], ['access', tokens.access_token]];
    for (const [key, value] of kept) {
        // eslint-disable-next-line no-await-in-loop
        handles[key] = await keep({ companyId, userId, provider, handle: null, key, value, actor: who, definition });
    }
    const scopes = api.scopesOf(tokens.scope);
    const was = row.products || [];
    const products = Array.isArray(pending.products) ? pending.products : was;
    const fields = {
        status: STATUS.CONNECTED, handles, scopes, account, app: row.app || { source: app.source, appId: app.appId },
        accessExpiresAt: kept.length === 1 && !(Number(tokens.expires_in) > 0) ? null : lifetimeOf(tokens.expires_in),
        products: [...products], connectedAt: new Date(), lastError: '', brokenAt: null, updatedBy: String(userId),
        signIn: app.source === 'registered' ? SIGN_IN.SELF_REGISTER : SIGN_IN.REGISTERED_APP, kind: definition.transport || 'api',
        vars: { ...(pending.vars || row.vars || {}) },
    };
    const saved = await update(companyId, row, { $set: fields });
    if (!saved) {
        await parkAndRevoke({ companyId, from: { ...row, ...fields }, handles, by: BY.LATE_GRANT, actor: who });
        throw new ConnectionError(409, 'This connection was ended while it was being made. Start again from the Connections page.', 'connection_ended');
    }
    const earlier = Object.fromEntries(Object.entries(handlesOf(row)).filter(([, handle]) => handle !== endpointHandle));
    const before = row.account && row.account.id;
    if (holdsToken(row) && before && before !== account.id) await parkAndRevoke({ companyId, from: row, handles: earlier, by: BY.RECONNECTED, actor: who });
    else await retireAll(companyId, earlier, who);
    audit(companyId, who, 'connector.connect', provider, { userId: String(userId), products: [...(saved.products || [])], scopes }, definition);
    await policy().noteConnected({ companyId, userId, provider });
    await announce(companyId, userId, provider, 'connected');
    // A re-consent that changed the products of an already-connected account is also a product change (FR-10).
    if (holdsToken(row) && (was.length !== products.length || products.some((product) => !was.includes(product)))) {
        audit(companyId, who, 'connector.products_changed', provider, { userId: String(userId), connectionId: String(row._id), products: [...products] }, definition);
        await announce(companyId, userId, provider, 'products_changed');
    }
    return view(provider, saved);
};

/* Closes the row only while it still holds the handles it was read with, so a token written since is never
 * closed over unseen; the handles it takes are parked for the revoke in the same write. Null when it lost a race. */
const close = async (companyId, row, by, actor) => {
    const attempt = attemptEndpointOf(row);
    const handles = handlesOf(row);
    const parked = attempt ? { ...handles, attempt } : handles;
    return plain(await MongoDbCrudOpration(companyId, { type: T, data: [
        {
            _id: row._id, deletedStatusKey: { $ne: 1 },
            'handles.refresh': handles.refresh || null, 'handles.access': handles.access || null, 'handles.endpoint': handles.endpoint || null,
        },
        {
            $set: {
                status: STATUS.REVOKED, handles: {}, deletedStatusKey: 1, disconnectedAt: new Date(), disconnectedBy: by, updatedBy: String(actorOf(actor).id || ''),
                ...(Object.keys(parked).length ? { revokeRetry: pendingRevoke(parked, by) } : {}),
            },
            $unset: { oauth: 1 },
        },
        { returnDocument: 'after' },
    ] }, 'findOneAndUpdate'));
};

/* The row closes first and the provider is then asked once to end the grant; a refusal leaves the grant parked
 * for the sweep. Answers whether a connection holding a token was ended. */
const endRow = async ({ companyId, row, actor, by }) => {
    let current = row;
    for (let tries = 0; current && tries < MAX_CLOSE_TRIES; tries += 1) {
        // eslint-disable-next-line no-await-in-loop
        const closed = await close(companyId, current, by, actor);
        if (closed) {
            if (!closed.revokeRetry) {
                if (!isOpen(closed)) return false;
                await announce(companyId, closed.userId, closed.provider, 'disconnected');
                return true;
            }
            // eslint-disable-next-line no-await-in-loop
            await revokeParked(companyId, closed, actor);
            await announce(companyId, closed.userId, closed.provider, 'disconnected');
            return true;
        }
        // eslint-disable-next-line no-await-in-loop
        current = await byId(companyId, current._id);
    }
    if (current) throw new ConnectionError(409, 'The connection changed while it was being ended. Try again.', 'connection_busy');
    return false;
};

const disconnect = async ({ companyId, userId, provider, connectionId, actor, by = BY.SELF }) => {
    const row = await find(companyId, userId, provider);
    if (!row || (!Object.keys(handlesOf(row)).length && !holdsToken(row) && !attemptEndpointOf(row))) throw new ConnectionError(404, 'There is no connection to end.', 'not_connected');
    if (connectionId && String(row._id) !== String(connectionId)) throw new ConnectionError(404, 'There is no such connection.', 'not_connected');
    await endRow({ companyId, row, actor, by });
    return view(provider, null);
};

const endOne = async ({ companyId, row, actor, by }) => {
    await endRow({ companyId, row, actor, by });
    return view(row.provider, null);
};

const SECRET_VARS_LABEL = 'server address';

/* The address of this connection's MCP server and the hosts a call may reach. An address with a key in it is read
 * from the secrets store for each use. */
const endpointFor = async ({ companyId, row, definition: given = null }) => {
    const definition = given || (await definitionFor(companyId, row.provider));
    if (!definition) throw new ConnectionError(404, 'This connector is not available.', 'provider_off');
    if (!endpoint.hasVars(definition)) return endpoint.resolve(definition);
    const kept = row.handles && row.handles.endpoint ? await store.resolve({ companyId, handle: row.handles.endpoint }).catch(() => null) : null;
    let secret = {};
    try { secret = kept ? JSON.parse(kept) : {}; } catch (e) { secret = {}; }
    try {
        return endpoint.resolve(definition, { ...(row.vars || {}), ...secret });
    } catch (error) {
        if (error instanceof endpoint.EndpointError) throw new ConnectionError(409, `Reconnect ${definition.name}: its address is no longer one it can use.`, 'endpoint_unusable');
        throw error;
    }
};

const endpointOf = async ({ companyId, connectionId, definition }) => {
    const row = await byId(String(companyId), connectionId);
    if (!row) throw new ConnectionError(404, 'There is no such connection.', 'not_connected');
    return endpointFor({ companyId: String(companyId), row, definition });
};

// An MCP server names no account, so being let in is the check.
const checkByListing = async ({ companyId, userId, provider, at, token = null }) => {
    try {
        await require('../Agents/engine/egressContext').run(
            { companyId: String(companyId), actor: String(userId) },
            () => require('./mcpClient').listTools({ provider, url: at.url, hosts: at.hosts, token }),
        );
        return true;
    } catch (e) {
        return false;
    }
};

/* The one live row a person holds for a provider is replaced: a connection already held is ended first. */
const keepConnection = async ({ companyId, userId, provider, definition, fields, made, who }) => {
    const existing = await find(companyId, userId, provider);
    if (holdsToken(existing)) await disconnect({ companyId, userId, provider, actor: who });
    const pending = await find(companyId, userId, provider);
    let saved;
    if (pending) {
        saved = await update(companyId, pending, { $set: fields, $unset: { oauth: 1 } });
        if (!saved) {
            await retireAll(companyId, made, who);
            throw new ConnectionError(409, 'This connection was ended while it was being made. Connect again from the Connections page.', 'connection_ended');
        }
    } else {
        await MongoDbCrudOpration(companyId, {
            type: T,
            data: { _id: new mongoose.Types.ObjectId(), companyId: String(companyId), userId: String(userId), provider: String(provider), createdBy: String(userId), deletedStatusKey: 0, ...fields },
        }, 'save');
        saved = await find(companyId, userId, provider);
    }
    audit(companyId, who, 'connector.connect', provider, { userId: String(userId), signIn: fields.signIn, products: fields.products, scopes: fields.scopes }, definition);
    await policy().noteConnected({ companyId, userId, provider });
    await announce(companyId, userId, provider, 'connected');
    return view(provider, saved);
};

const keepSecretVars = async ({ companyId, userId, provider, secret, who, definition }) => (Object.keys(secret).length
    ? { endpoint: (await store.create({ companyId, name: `${nameOf(provider, definition)} connection of ${userId}: ${SECRET_VARS_LABEL}`, kind: SECRET_KIND, value: JSON.stringify(secret), actor: who })).handle }
    : {});

const baseFields = (definition, userId) => {
    const products = Object.keys(definition.products);
    return {
        status: STATUS.CONNECTED, kind: definition.transport || 'api', products, scopes: registry.scopesIn(definition, products),
        accessExpiresAt: null, connectedAt: new Date(), lastError: '', brokenAt: null, updatedBy: String(userId),
    };
};

/* A token the person made at the provider and pasted here (FR-42). One read checks it and names its account before
 * anything is kept; it is never shown again, logged or refreshed. */
const saveToken = async ({ companyId, userId, sessionId, provider, token, vars, actor }) => {
    if (!sessionId) throw new ConnectionError(403, 'Sign in again before connecting an account.', 'no_session');
    if (!(await isOffered(companyId, provider))) throw new ConnectionError(404, 'This connector is not available.', 'provider_off');
    const definition = await definitionFor(companyId, provider);
    if (definition.auth.personalToken !== true) throw new ConnectionError(409, `${definition.name} is connected by signing in, not with a pasted token.`, 'oauth_only');
    await refuseByPolicy(companyId, userId, provider);
    const given = typeof token === 'string' ? token.trim() : '';
    if (!given || given.length > MAX_PERSONAL_TOKEN || /\s/.test(given)) throw new ConnectionError(400, 'That is not a token this connector can use.', 'bad_token');
    const { plain, secret } = varsFor(definition, vars);
    let checked;
    // A custom server names no account to read, so its definition checks the token itself.
    if (typeof definition.checkToken === 'function') checked = await definition.checkToken({ companyId, actor: userId, token: given });
    else if (definition.account) checked = await api.readAccountWith({ definition, companyId, actor: userId, token: given });
    else {
        const at = endpoint.resolve(definition, { ...plain, ...secret });
        const ok = await checkByListing({ companyId, userId, provider, at, token: given });
        checked = { ok, account: { id: ok ? KEY_ACCOUNT : '', label: '' } };
    }
    if (!checked.ok || !checked.account.id) throw new ConnectionError(400, `${definition.name} did not accept that token.`, 'token_refused');

    const who = actor || { id: String(userId) };
    const access = await keep({ companyId, userId, provider, handle: null, key: 'access', value: given, actor: who, definition });
    const made = { access, ...(await keepSecretVars({ companyId, userId, provider, secret, who, definition })) };
    const fields = {
        ...baseFields(definition, userId), signIn: SIGN_IN.PERSONAL_TOKEN, handles: made, account: checked.account, vars: plain, app: { source: 'personal', appId: null },
    };
    return keepConnection({ companyId, userId, provider, definition, fields, made, who });
};

/* A server that needs no sign-in (task 126). Its address is checked by one listing of its tools before anything is
 * kept, so a mistyped organisation or a revoked address is refused at once. */
const connectOpen = async ({ companyId, userId, sessionId, provider, vars, actor }) => {
    if (!sessionId) throw new ConnectionError(403, 'Sign in again before connecting an account.', 'no_session');
    if (!(await isOffered(companyId, provider))) throw new ConnectionError(404, 'This connector is not available.', 'provider_off');
    const definition = await definitionFor(companyId, provider);
    if (!definition || definition.auth.none !== true) throw new ConnectionError(409, 'This connector is connected by signing in.', 'sign_in_needed');
    await refuseByPolicy(companyId, userId, provider);
    const { plain, secret } = varsFor(definition, vars);
    const at = endpoint.resolve(definition, { ...plain, ...secret });
    if (!(await checkByListing({ companyId, userId, provider, at }))) {
        throw new ConnectionError(400, `${definition.name} could not be reached at that address.`, 'server_refused');
    }
    const who = actor || { id: String(userId) };
    const made = await keepSecretVars({ companyId, userId, provider, secret, who, definition });
    const fields = {
        ...baseFields(definition, userId), signIn: SIGN_IN.NONE, handles: made, account: { id: OPEN_ACCOUNT, label: '' }, vars: plain, app: { source: 'none', appId: null },
    };
    return keepConnection({ companyId, userId, provider, definition, fields, made, who });
};

/* A REST app's tool permission. The caller has checked the key is a tool of the row's provider and the row is the
 * person's own. Only a choice that differs from the default is kept, so a default changed later reaches everyone else. */
const setToolPermissions = async ({ companyId, row, choices, actor }) => {
    if (!holdsToken(row)) throw new ConnectionError(404, 'There is no such connection.', 'not_connected');
    const named = new Set(choices.map((choice) => String(choice.key)));
    const kept = (row.toolPermissions || []).filter((entry) => entry && !named.has(entry.key));
    const chosen = choices.filter((choice) => !choice.isDefault).map((choice) => ({ key: String(choice.key), permission: String(choice.permission) }));
    const saved = await update(companyId, row, { $set: { toolPermissions: [...kept, ...chosen], updatedBy: String(actorOf(actor).id || '') } });
    choices.forEach((choice) => audit(companyId, actor, 'connector.tool_permission_changed', row.provider, {
        userId: String(row.userId), connectionId: String(row._id), tool: String(choice.key), permission: String(choice.permission),
    }));
    await announce(companyId, row.userId, row.provider, 'tools_changed');
    return saved;
};

const setToolPermission = ({ key, permission, isDefault, ...rest }) => setToolPermissions({ ...rest, choices: [{ key, permission, isDefault }] });

const markBroken = async (companyId, row, reason) => {
    if (!(await update(companyId, row, { $set: { status: STATUS.BROKEN, lastError: String(reason || '').slice(0, 60), brokenAt: new Date() } }))) return;
    audit(companyId, null, 'connector.broken', row.provider, { userId: String(row.userId), reason: String(reason || '').slice(0, 60) });
    await announce(companyId, row.userId, row.provider, 'broken');
};

/* Without a refresh (resolveConnection): the row that may be used now, or the reason there is none. The seat is
 * checked every time; a connection the provider refused is not offered again until the person reconnects. */
const findUsable = async ({ companyId, userId, provider }) => {
    const none = (reason) => ({ row: null, reason });
    if (!(await isOffered(companyId, provider))) return none('off');
    if (!(await hasSeat(companyId, userId))) return none('no_seat');
    const row = await find(companyId, userId, provider);
    if (!holdsToken(row)) return none('not_connected');
    if (row.status === STATUS.BROKEN) return none('broken');
    if (row.status === STATUS.REAUTH) return none('reauth_required');
    // A role set to Block stops the connections it already holds; they are kept, so lifting it restores them.
    const refused = await policy().refusalFor({ companyId, userId, provider });
    if (refused) return none(refused);
    return { row, reason: '' };
};

/* What a tool calls before each use through getAccessToken: an access token good now, or the reason there is
 * none. An expired token is refreshed with one attempt; a dead grant marks the connection `broken`. */
const accessTokenFor = async ({ companyId, userId, provider }) => {
    const none = (reason) => ({ token: null, reason });
    const found = await findUsable({ companyId, userId, provider });
    if (found.reason) return none(found.reason);
    const { row } = found;
    const handles = row.handles;
    if (isOpen(row)) {
        if (!(await update(companyId, row, { $set: { lastUsedAt: new Date() } }))) return none('not_connected');
        return { token: null, reason: '' };
    }
    if (isPersonalToken(row)) {
        const token = await store.resolve({ companyId, handle: handles.access }).catch(() => null);
        if (!token) return none('token_unavailable');
        if (!(await update(companyId, row, { $set: { lastUsedAt: new Date() } }))) return none('not_connected');
        return { token, reason: '' };
    }
    // A provider that issues no refresh token (auth.noRefresh) leaves an access token that lasts until it expires,
    // or, when it named no lifetime, until a call is refused; then the person reconnects.
    const accessOnly = !handles.refresh;
    const held = await store.describe({ companyId, handle: accessOnly ? handles.access : handles.refresh }).then(() => true).catch(() => false);
    if (!held) return none('token_unavailable');
    const fresh = handles.access && (accessOnly && !row.accessExpiresAt
        ? true
        : row.accessExpiresAt && new Date(row.accessExpiresAt).getTime() - EXPIRY_SKEW_MS > Date.now());
    if (!fresh && accessOnly) {
        await markBroken(companyId, row, 'token_expired');
        return none('broken');
    }
    if (fresh) {
        const token = await store.resolve({ companyId, handle: handles.access }).catch(() => null);
        if (!token) return none('token_unavailable');
        if (!(await update(companyId, row, { $set: { lastUsedAt: new Date() } }))) return none('not_connected');
        return { token, reason: '' };
    }
    const refreshToken = await store.resolve({ companyId, handle: handles.refresh }).catch(() => null);
    if (!refreshToken) return none('token_unavailable');
    const declared = await definitionFor(companyId, provider);
    if (!declared) return none('off');
    const definition = await signInFor({ companyId, actor: userId, definition: declared, row }).catch(() => null);
    if (!definition) return none('refresh_failed');
    const app = await apps.resolveApp({ companyId, provider, definition }).catch(() => null);
    if (!app) return none('token_unavailable');
    const out = await api.refresh({ definition, companyId, actor: userId, client: app, refreshToken });
    if (!out.ok) {
        if (!api.isGrantRefused(definition, out.error)) return none('refresh_failed');
        await markBroken(companyId, row, out.error);
        return none('broken');
    }
    const tokens = api.tokensOf(definition, out.body);
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) return none('refresh_failed');
    const actor = { id: String(userId) };
    const next = { ...handles, access: await keep({ companyId, userId, provider, handle: handles.access, key: 'access', value: tokens.access_token, actor, definition }) };
    if (typeof tokens.refresh_token === 'string' && tokens.refresh_token) {
        next.refresh = await keep({ companyId, userId, provider, handle: handles.refresh, key: 'refresh', value: tokens.refresh_token, actor, definition });
    }
    const accessExpiresAt = lifetimeOf(tokens.expires_in);
    const saved = await update(companyId, row, { $set: { handles: next, accessExpiresAt, lastRefreshedAt: new Date(), lastUsedAt: new Date() } });
    if (!saved) {
        // Closed while refreshing: the disconnect took the row's own handles, so only a handle made here is left,
        // made when the old one was already retired. A new refresh token among them is a grant of its own.
        const made = Object.fromEntries(Object.entries(next).filter(([key, handle]) => handle && handle !== handles[key]));
        if (made.refresh) await parkAndRevoke({ companyId, from: { ...row, accessExpiresAt }, handles: made, by: BY.LATE_GRANT, actor });
        else await retireAll(companyId, made, actor);
        return none('not_connected');
    }
    return { token: tokens.access_token, reason: '' };
};

/* A tool call the provider refused for a dead token (Slack answers `invalid_auth` on the call, not on a refresh). */
const markBrokenById = async ({ companyId, connectionId, reason }) => {
    const row = await byId(String(companyId), connectionId);
    if (row && holdsToken(row) && row.status !== STATUS.BROKEN) await markBroken(String(companyId), row, reason);
};

const markBackoff = async ({ companyId, connectionId, until }) => {
    if (!companyId || !connectionId) return;
    await MongoDbCrudOpration(String(companyId), { type: T, data: [{ _id: connectionId }, { $set: { backoffUntil: until ? new Date(until) : null } }] }, 'updateOne');
};

/* A call already in flight can finish after a refresh marked the row broken, and `lastError` on a broken row is the
 * reason the person is shown, so a broken row is left alone. */
const recordHealth = async ({ companyId, connectionId, lastUsedAt, lastError }) => {
    if (!companyId || !connectionId) return;
    const fields = {
        ...(lastUsedAt === undefined ? {} : { lastUsedAt: new Date(lastUsedAt) }),
        ...(lastError === undefined ? {} : { lastError: String(lastError).slice(0, 60) }),
    };
    if (!Object.keys(fields).length) return;
    await MongoDbCrudOpration(String(companyId), { type: T, data: [{ _id: connectionId, status: { $ne: STATUS.BROKEN } }, { $set: fields }] }, 'updateOne');
};

/* Every provider offered to this workspace, with the person's own connection on each (FR, GET /api/v2/connectors).
 * A workspace's custom servers follow the catalog, marked as such and named by their row. */
const list = async (companyId, userId) => {
    const appsHere = await companyAppsOf(companyId);
    const offered = registry.offered(appsHere);
    const customs = await custom().offered(companyId);
    const connections = [];
    const allowed = {};
    for (const definition of [...offered, ...customs]) {
        // eslint-disable-next-line no-await-in-loop
        connections.push(await describe(companyId, userId, definition.id));
        // eslint-disable-next-line no-await-in-loop
        allowed[definition.id] = await policy().stateFor({ companyId, userId, provider: definition.id });
    }
    // Named for this install but with no way to sign in yet, so the screen can say an owner or admin has to set it up.
    const unavailable = registry.list().filter((d) => named().includes(d.id) && !offered.includes(d)).map((d) => ({ provider: d.id }));
    return {
        providers: [
            ...(await Promise.all(offered.map(async (d) => ({
                provider: d.id, products: Object.keys(d.products), signIn: registry.signIns(d.id, appsHere), ...(await publicVarsFor({ companyId, userId, definition: d })),
            })))),
            ...customs.map((d) => ({ provider: d.id, products: Object.keys(d.products), signIn: [...d.signIns], custom: true, name: d.name })),
        ],
        connections,
        unavailable,
        allowed,
    };
};

// Every app a member of the workspace can connect here, catalog and custom, with its name.
const offeredApps = async (companyId) => [
    ...registry.offered(await companyAppsOf(companyId)).map((d) => ({ provider: d.id, name: d.name, custom: false })),
    ...(await custom().offered(companyId)).map((d) => ({ provider: d.id, name: d.name, custom: true })),
];

// A custom app is named as its adder named it, with its picture, so an admin can tell which app a member holds.
const membersWithConnections = async (companyId) => {
    const apps = new Map((await offeredApps(companyId)).map((app) => [app.provider, app]));
    const icons = new Map((await custom().rowsOf(companyId)).filter((row) => row.icon).map((row) => [custom().providerOf(row._id), String(row.icon)]));
    const found = ((await MongoDbCrudOpration(companyId, { type: T, data: [{ provider: { $in: [...apps.keys()] }, deletedStatusKey: { $ne: 1 } }] }, 'find')) || []).map(plain);
    return found.filter(holdsToken).map((row) => {
        const app = apps.get(row.provider);
        return { ...memberView(row), name: app.name, custom: app.custom, icon: icons.get(row.provider) || '' };
    });
};

/* A departure ends every module row of the person, whether or not its provider is offered now: one switched off
 * or left without an app still holds a token and a grant. Rows from before the module carry no `provider`. */
const moduleRows = (filter) => ({ ...filter, provider: { $type: 'string' }, deletedStatusKey: { $ne: 1 } });

/* Called where a member is removed or deactivated. It never throws into that flow; one row that cannot be ended
 * leaves the rest to end and itself to the daily sweep. */
const endForMember = async (companyId, userId) => {
    if (!OBJECT_ID.test(String(companyId || '')) || !userId) return 0;
    let found;
    try {
        found = ((await MongoDbCrudOpration(String(companyId), { type: T, data: [moduleRows({ userId: String(userId) })] }, 'find')) || []).map(plain);
    } catch (error) {
        logger.error(`${LOG} reading the connections of a departed member failed: ${(error && error.name) || 'Error'}`);
        return 0;
    }
    let ended = 0;
    for (const row of found) {
        try {
            // eslint-disable-next-line no-await-in-loop
            if (await endRow({ companyId: String(companyId), row, actor: { id: 'system' }, by: BY.MEMBER_REMOVED })) ended += 1;
        } catch (error) {
            logger.error(`${LOG} ending a connection of a departed member failed: ${(error && error.name) || 'Error'}`);
        }
    }
    return ended;
};

/* The idempotent daily sweep (067): ends the connections of anyone in this company who still holds one but no
 * longer has a seat, the safety net for a removal whose end-one-member call never finished, then retries the
 * provider revokes that are due. A closed row is not open on the next pass and a settled revoke is not due again,
 * so a second run ends nothing. A member who still has their seat is left alone. */
const sweepCompany = async (companyId) => {
    if (!OBJECT_ID.test(String(companyId || ''))) return 0;
    let ended = 0;
    try {
        const open = ((await MongoDbCrudOpration(String(companyId), { type: T, data: [moduleRows({}), 'userId'] }, 'find')) || []).map(plain);
        const userIds = [...new Set(open.filter((row) => row.userId).map((row) => String(row.userId)))];
        for (const userId of userIds) {
            // End only on a definite "no seat"; a read that failed is left for the next pass, never revoked on a blip.
            // eslint-disable-next-line no-await-in-loop
            if ((await seatOf(String(companyId), userId)) === SEAT.NO) ended += await endForMember(String(companyId), userId);
        }
    } catch (error) {
        logger.error(`${LOG} the departed-member connection sweep failed for a company: ${(error && error.name) || 'Error'}`);
    }
    try {
        await retryRevokes(String(companyId));
    } catch (error) {
        logger.error(`${LOG} retrying provider revokes failed for a company: ${(error && error.name) || 'Error'}`);
    }
    return ended;
};

module.exports = {
    STATUS, BY, SIGN_IN, STATE_TTL_SECONDS, SECRET_KIND, ConnectionError,
    isOffered, definitionFor, fallbackOrigin, redirectUri, callbackPath, byId, publicVarsFor,
    describe, list, offeredApps, membersWithConnections, start, setProducts, setToolPermission, setToolPermissions, announce, returnFor, complete, disconnect, endOne, saveToken, connectOpen, endpointFor, endpointOf,
    findUsable, accessTokenFor, markBrokenById, markBackoff, recordHealth, endForMember, sweepCompany, MAX_REVOKE_ATTEMPTS,
};
