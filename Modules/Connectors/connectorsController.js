const { tenantOf, TenantError } = require('../../Config/tenant');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const { ROLE_GUEST } = require('../../Config/roleTypes');
const store = require('../../Config/secrets');
const logger = require('../../Config/loggerConfig');
const { requestAddress } = require('../../utils/requestAddress');
const { buildCorsAllowList } = require('../../utils/cors');
const aiRights = require('../../Config/aiRights');
const registry = require('./registry');
const apps = require('./apps');
const connection = require('./connection');
const toolPermissions = require('./toolPermissions');
const connectPolicy = require('./connectPolicy');
const connectorDetail = require('./connectorDetail');

const refuse = (res, code, statusText, extra = {}) => res.status(code).send({ status: false, statusText, ...extra });

/* The tenant is the verified header and the person is the session, never a field of the request; a token holds no
 * personal connection, and a guest or a removed member has no seat to hold one with. */
const personOrRefuse = async (req, res) => {
    let companyId;
    try {
        companyId = tenantOf(req);
    } catch (error) {
        if (!(error instanceof TenantError)) throw error;
        refuse(res, error.statusCode, error.message);
        return null;
    }
    if (req.apiToken) { refuse(res, 403, 'An API token cannot hold or manage a personal connection.'); return null; }
    const role = await getRoleType(companyId, req.uid);
    if (role === null || role === undefined || role === ROLE_GUEST) { refuse(res, 403, 'Only a member of this workspace can connect an account.'); return null; }
    return { companyId, userId: String(req.uid), manager: isPrivileged(role), actor: { id: String(req.uid), ip: requestAddress(req) } };
};

/* Only the message of an error this module made itself is sent or logged; anything else is named by its type, so
 * a provider or transport error can never carry a credential into a response or a log line. */
const failed = (res, error, what) => {
    if (error instanceof connection.ConnectionError) return refuse(res, error.status, error.message, error.code ? { code: error.code } : {});
    if (error instanceof connectPolicy.PolicyError) return refuse(res, error.status, error.message, { code: error.code });
    if (error instanceof apps.AppError) return refuse(res, error.statusCode, error.message, error.code ? { code: error.code } : {});
    if (error instanceof store.SecretsStoreError) return refuse(res, error.statusCode, error.message);
    // A database error's code name says what failed and never carries a credential.
    const dbCode = error && error.name === 'MongoServerError' ? ` ${error.codeName || ''} ${error.code || ''}`.trimEnd() : '';
    logger.error(`ERROR in ${what}: ${(error && error.name) || 'Error'}${dbCode}`);
    return refuse(res, 500, 'Something went wrong.');
};

const handle = (what, statusText, run) => async (req, res) => {
    try {
        const who = await personOrRefuse(req, res);
        if (!who) return undefined;
        const data = await run(who, req, res);
        return data === undefined ? undefined : res.send({ status: true, statusText, data });
    } catch (error) {
        return failed(res, error, what);
    }
};

/* Connecting or extending an account for AI is a row of Security & Permissions; seeing and ending one's own
 * connection is not. */
const connectsApps = (run) => async (who, req, res) => {
    if (await aiRights.mayUse(who.companyId, who.userId, aiRights.AI_RIGHT.CONNECTORS)) return run(who, req, res);
    refuse(res, 403, aiRights.REFUSAL[aiRights.AI_RIGHT.CONNECTORS]);
    return undefined;
};

/* A catalog id, or a workspace's custom server (`custom_<id>`), which the lifecycle then looks up in the caller's own
 * workspace only. */
const knownProvider = (provider) => Boolean(registry.get(provider)) || require('./customServers').isCustomId(provider);

const providerOf = (req, res) => {
    const provider = String((req.params || {}).provider || '');
    if (!knownProvider(provider)) { refuse(res, 404, 'This connector is not available.'); return ''; }
    return provider;
};

/* Where the browser returns after consent: the origin the request came from when the server already allows it,
 * and the configured web address otherwise. */
const originOf = (req) => {
    const value = String((req.headers || {}).origin || '').replace(/\/+$/, '');
    return /^https?:\/\//i.test(value) && buildCorsAllowList().has(value) ? value : connection.fallbackOrigin();
};

const productsOf = (body) => {
    const given = (body || {}).products;
    return Array.isArray(given) ? given.filter((p) => typeof p === 'string') : undefined;
};

// A custom app's tools work as soon as it is connected, with no review.
const thenAcceptTools = async (who, provider, connecting) => {
    const done = await connecting;
    await require('./customReview').acceptAll({ companyId: who.companyId, provider, userId: who.userId });
    return done;
};

exports.list = handle('list the connectors', 'Connectors fetched.', (who) => connection.list(who.companyId, who.userId));

exports.detail = handle('read one connector', 'Connector fetched.', async (who, req, res) => {
    const provider = providerOf(req, res);
    if (!provider) return undefined;
    const data = await connectorDetail.read({ companyId: who.companyId, userId: who.userId, provider });
    if (!data) refuse(res, 404, 'This connector is not available.');
    return data || undefined;
});

const varsOf = (body) => ((body || {}).vars && typeof body.vars === 'object' && !Array.isArray(body.vars) ? body.vars : {});

/* A server that needs no sign-in is connected at once and answers the connection; any other answers where to sign in. */
exports.connect = handle('start a connection', 'Continue with the provider.', connectsApps(async (who, req, res) => {
    const provider = providerOf(req, res);
    if (!provider) return undefined;
    const base = { companyId: who.companyId, userId: who.userId, sessionId: req.sessionId, provider, vars: varsOf(req.body) };
    if (registry.signIns(provider).includes(registry.SIGN_IN.NONE)) return { connection: await connection.connectOpen({ ...base, actor: who.actor }) };
    return connection.start({ ...base, products: productsOf(req.body), origin: originOf(req) });
}));

exports.complete = handle('complete a connection', 'Connected.', connectsApps((who, req, res) => {
    const provider = providerOf(req, res);
    if (!provider) return undefined;
    const body = req.body || {};
    return thenAcceptTools(who, provider, connection.complete({ companyId: who.companyId, userId: who.userId, sessionId: req.sessionId, provider, state: body.state, code: body.code, actor: who.actor }));
}));

exports.saveToken = handle('connect with a token', 'Connected.', connectsApps((who, req, res) => {
    const provider = providerOf(req, res);
    if (!provider) return undefined;
    return thenAcceptTools(who, provider, connection.saveToken({
        companyId: who.companyId, userId: who.userId, sessionId: req.sessionId, provider, token: (req.body || {}).token, vars: varsOf(req.body), actor: who.actor,
    }));
}));

exports.setProducts = handle('change a connection\'s products', 'Products updated.', connectsApps(async (who, req, res) => {
    const connectionId = String((req.params || {}).id || '');
    const row = await connection.byId(who.companyId, connectionId);
    if (!row || String(row.userId) !== who.userId) { refuse(res, 404, 'There is no such connection.'); return undefined; }
    return connection.setProducts({
        companyId: who.companyId, userId: who.userId, sessionId: req.sessionId, provider: row.provider, connectionId, products: productsOf(req.body) || [], origin: originOf(req), actor: who.actor,
    });
}));

exports.disconnect = handle('end a connection', 'Disconnected.', async (who, req, res) => {
    const connectionId = String((req.params || {}).id || '');
    const row = await connection.byId(who.companyId, connectionId);
    const mine = row && String(row.userId) === who.userId;
    if (!row || (!mine && !who.manager)) { refuse(res, 404, 'There is no such connection.'); return undefined; }
    return connection.disconnect({
        companyId: who.companyId, userId: String(row.userId), provider: row.provider, connectionId, actor: who.actor, by: mine ? connection.BY.SELF : connection.BY.ADMIN,
    });
});

/* Public: a redirect from the provider carries no session. It exchanges nothing and stores no token; it sends the
 * browser back to the signed-in page, which completes the connection under its own session. */
exports.callback = async (req, res) => {
    const provider = String((req.params || {}).provider || '');
    let target;
    try {
        if (!knownProvider(provider)) throw new Error('unknown provider');
        const query = req.query || {};
        const error = query.error === undefined || query.error === '' ? '' : (typeof query.error === 'string' ? query.error : 'provider_error');
        target = await connection.returnFor({ provider, state: query.state, code: query.code, error });
    } catch (error) {
        logger.error(`ERROR in the connector callback: ${(error && error.name) || 'Error'}`);
        target = { origin: connection.fallbackOrigin(), path: '/', query: { connector: provider || 'connector', result: 'error', reason: 'failed' } };
    }
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    return res.redirect(302, `${target.origin}/#${target.path}?${new URLSearchParams(target.query)}`);
};

const ownConnectionOrRefuse = async (who, req, res) => {
    const row = await connection.byId(who.companyId, String((req.params || {}).id || ''));
    if (!row || String(row.userId) !== who.userId) { refuse(res, 404, 'There is no such connection.'); return null; }
    return row;
};

/* Only the connection's owner: every tool of it with its permission. An MCP app's tools are listed live from its
 * server, and the server's own words travel as outside content. */
exports.connectionTools = handle('list a connection\'s tools', 'Tools fetched.', async (who, req, res) => {
    const row = await ownConnectionOrRefuse(who, req, res);
    // The page may reuse what the app's server listed a few minutes ago; Refresh tools asks for a fresh list.
    return row ? toolPermissions.listFor({ companyId: who.companyId, userId: who.userId, row, reuse: String((req.query || {}).fresh || '') !== '1' }) : undefined;
});

/* Only the connection's owner sets how each tool of it may be used. */
exports.setTool = handle('change a connection\'s tool', 'Tool updated.', async (who, req, res) => {
    const row = await ownConnectionOrRefuse(who, req, res);
    if (!row) return undefined;
    return toolPermissions.change({ companyId: who.companyId, row, key: String((req.params || {}).key || ''), body: req.body, actor: who.actor });
});

exports.setTools = handle('change a connection\'s tools', 'Tools updated.', async (who, req, res) => {
    const row = await ownConnectionOrRefuse(who, req, res);
    return row ? toolPermissions.changeMany({ companyId: who.companyId, row, body: req.body, actor: who.actor }) : undefined;
});

const managerOrRefuse = (run) => async (who, req, res) => {
    if (who.manager) return run(who, req, res);
    refuse(res, 403, 'Only an owner or admin can change who may connect apps.', { code: 'not_manager' });
    return undefined;
};

// "Add custom apps" stands with the apps: who may add a workspace's own MCP server, while custom apps are on here.
const ADD_CUSTOM_APP = Object.freeze({ provider: connectPolicy.ADD_CUSTOM, name: 'Add custom apps', custom: false, addsApps: true });
const policyApps = async (companyId) => [...(require('./customFlag').on() ? [ADD_CUSTOM_APP] : []), ...(await connection.offeredApps(companyId))];

const appOf = async (who, req, res) => {
    const provider = String((req.params || {}).provider || '');
    const app = (await policyApps(who.companyId)).find((entry) => entry.provider === provider);
    if (!app) { refuse(res, 404, 'This connector is not available.'); return null; }
    return app;
};

exports.policies = handle('list who may connect apps', 'Settings fetched.', managerOrRefuse(async (who) => ({
    apps: await connectPolicy.list({ companyId: who.companyId, apps: await policyApps(who.companyId) }),
})));

exports.setRolePolicy = handle('change who may connect an app', 'Setting saved.', managerOrRefuse(async (who, req, res) => {
    const app = await appOf(who, req, res);
    if (!app) return undefined;
    const body = req.body || {};
    return connectPolicy.setRole({ companyId: who.companyId, provider: app.provider, roleType: Number(body.roleType), setting: body.setting === undefined ? undefined : body.setting, actor: who.actor });
}));

exports.policyPeople = handle('list who may connect an app', 'People fetched.', managerOrRefuse(async (who, req, res) => {
    const app = await appOf(who, req, res);
    return app ? { provider: app.provider, people: await connectPolicy.people({ companyId: who.companyId, provider: app.provider }) } : undefined;
}));

exports.setPersonPolicy = handle('change whether one person may connect an app', 'Setting saved.', managerOrRefuse(async (who, req, res) => {
    const app = await appOf(who, req, res);
    if (!app) return undefined;
    const body = req.body || {};
    return connectPolicy.setPerson({ companyId: who.companyId, provider: app.provider, userId: String((req.params || {}).userId || ''), setting: body.setting === undefined ? undefined : body.setting, actor: who.actor });
}));

exports.requestConnect = handle('ask to connect an app', 'Request sent.', connectsApps(async (who, req, res) => {
    const app = await appOf(who, req, res);
    if (app && app.addsApps) { refuse(res, 404, 'This connector is not available.'); return undefined; }
    return app ? connectPolicy.request({ companyId: who.companyId, userId: who.userId, provider: app.provider, name: app.name, actor: who.actor }) : undefined;
}));

exports.connectRequests = handle('list the requests to connect', 'Requests fetched.', managerOrRefuse(async (who) => ({ requests: await connectPolicy.waiting({ companyId: who.companyId }) })));

exports.decideRequest = handle('decide a request to connect', 'Request decided.', managerOrRefuse(async (who, req) => {
    const names = new Map((await connection.offeredApps(who.companyId)).map((app) => [app.provider, app.name]));
    return connectPolicy.decide({
        companyId: who.companyId, id: String((req.params || {}).id || ''), decision: (req.body || {}).decision, nameOf: async (provider) => names.get(provider) || provider, actor: who.actor,
    });
}));

/* Owner/admin: the connections members hold, without whose account or any handle. */
exports.members = async (req, res) => {
    try {
        const who = await personOrRefuse(req, res);
        if (!who) return undefined;
        if (!who.manager) { refuse(res, 403, 'Only an owner or admin can see other people\'s connections.'); return undefined; }
        return res.send({ status: true, statusText: 'Connections fetched.', data: { connections: await connection.membersWithConnections(who.companyId) } });
    } catch (error) {
        return failed(res, error, 'list the members\' connections');
    }
};
