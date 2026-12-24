const apiTokens = require('../ApiTokens/controller');
const { hasScope } = require('../ApiTokens/helpers/apiTokenRules');
const { verifyCompanyMembership } = require('../../Config/jwt');
const { resolveActor } = require('../Agents/actor');
const { RefusedError } = require('../Agents/actions');
const registry = require('../Agents/registry');
const tools = require('./tools');
const jobApps = require('./jobApps');
const scopes = require('./scopes');
const manageFlag = require('./manageFlag');
const dataFlag = require('./dataFlag');
const writerLimits = require('../../event/writerLimits');
const { clientMessage } = require('./clientError');
const instructions = require('./instructions');
const prompts = require('./prompts');
const rolePlaybookOverrides = require('../Agents/rolePlaybookOverrides');
const oauthAuth = require('./oauthAuth');
const mcpOAuth = require('../../Config/mcpOAuth');
const { TOKEN_PREFIX } = require('../ApiTokens/helpers/apiTokenRules');
const logger = require('../../Config/loggerConfig');

const PROTOCOL_VERSION = '2025-06-18';
const LATEST_PROTOCOL_VERSION = '2025-11-25';
const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze([LATEST_PROTOCOL_VERSION, PROTOCOL_VERSION]);
const buildInfo = require('../../Config/buildInfo');
const { requestAddress } = require('../../utils/requestAddress');

const rpcError = (id, code, message, data) => ({
    jsonrpc: '2.0', id: id === undefined ? null : id,
    error: data === undefined ? { code, message } : { code, message, data },
});
const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const contentResult = (payload) => ({ content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] });


const NOT_A_MEMBER = 'You are no longer a member of this company';

const messagesOf = (body) => (Array.isArray(body) ? body : [body]);

const bearerOf = (req) => {
    const header = String(req.headers.authorization || '');
    return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
};

/* RFC 6750 §3.1: no error code when no credentials were sent, invalid_token when they were. */
const unauthorized = (req, res) => {
    if (!mcpOAuth.isOn()) {
        res.set('WWW-Authenticate', 'Bearer realm="alianhub-mcp"');
    } else {
        const needed = scopes.scopesFor(messagesOf(req.body));
        res.set('WWW-Authenticate', scopes.challenge({
            realm: 'alianhub-mcp',
            error: bearerOf(req) ? 'invalid_token' : '',
            resource_metadata: mcpOAuth.resourceMetadataUrl(),
            scope: (needed.length ? needed : scopes.DISCOVERY_SCOPES).join(' '),
        }));
    }
    return res.status(401).json(rpcError(null, -32001, 'A valid bearer token and companyId are required.'));
};

const QUERY_TOKEN_KEYS = ['access_token', 'token', 'bearer'];

const hasQueryToken = (req) => Object.entries(req.query || {}).some(([key, value]) =>
    QUERY_TOKEN_KEYS.includes(String(key).toLowerCase())
    || [].concat(value).some((v) => String(v).startsWith(TOKEN_PREFIX) || oauthAuth.looksLikeOAuthSecret(v)));

/* MCP 2025-11-25 "Access Token Usage": tokens never travel in the URI, where
 * proxies and access logs keep them. Refused before any lookup. */
const queryTokenRefused = (res) => {
    res.set('WWW-Authenticate', scopes.challenge({
        error: 'invalid_request',
        error_description: 'Send the access token in the Authorization header, not the query string.',
        resource_metadata: mcpOAuth.resourceMetadataUrl(),
    }));
    return res.status(400).json(rpcError(null, -32600, 'Access tokens are accepted only in the Authorization header.'));
};

/* MCP 2025-11-25 "Scope Challenge Handling": the scope parameter carries what the
 * token holds plus what it lacks, so stepping up does not drop a granted scope. */
const insufficientScope = (res, ctx, body, missing) => {
    const granted = scopes.grantedScopes(ctx.token);
    const wanted = mcpOAuth.SCOPES.filter((scope) => granted.includes(scope) || missing.includes(scope));
    const message = `This call needs the ${missing.join(' ')} scope${missing.length > 1 ? 's' : ''}.`;
    res.set('WWW-Authenticate', scopes.challenge({
        error: 'insufficient_scope',
        scope: wanted.join(' '),
        resource_metadata: mcpOAuth.resourceMetadataUrl(),
        error_description: message,
    }));
    const id = Array.isArray(body) ? null : body && body.id;
    return res.status(403).json(rpcError(id, -32004, message, { error: 'insufficient_scope', requiredScopes: missing, scope: wanted.join(' ') }));
};

const forbidden = (res) => res.status(403).json({
    ...rpcError(null, -32003, NOT_A_MEMBER), status: false, error: NOT_A_MEMBER, statusText: 'Forbidden',
});

const WRONG_WORKSPACE = 'This token is bound to another workspace than the companyId the request names.';

const wrongWorkspace = (res) => res.status(403).json(rpcError(null, -32003, WRONG_WORKSPACE));

/* MCP 2025-11-25 "Protocol Version Header": a version the server does not support is a 400. Absent,
 * the client predates the header and negotiated through initialize. */
const unsupportedVersion = (req) => {
    const version = req.headers['mcp-protocol-version'];
    if (version === undefined || SUPPORTED_PROTOCOL_VERSIONS.includes(String(version))) return '';
    return String(version).slice(0, 40);
};

const versionRefused = (res, version) => res.status(400).json(rpcError(null, -32600,
    `Unsupported MCP-Protocol-Version "${version}"; this server speaks ${SUPPORTED_PROTOCOL_VERSIONS.join(', ')}.`));

const refusedAtTheDoor = (req, res) => {
    if (!mcpOAuth.isOn()) return false;
    if (hasQueryToken(req)) { queryTokenRefused(res); return true; }
    const version = unsupportedVersion(req);
    if (version) { versionRefused(res, version); return true; }
    return false;
};

const refusedCaller = (req, res, ctx) => {
    if (!ctx) { unauthorized(req, res); return true; }
    if (ctx.forbidden) { forbidden(res); return true; }
    if (ctx.wrongWorkspace) { wrongWorkspace(res); return true; }
    return false;
};

const toolNamesOf = (messages) => messages
    .filter((message) => message && message.method === 'tools/call')
    .map((message) => String((message.params && message.params.name) || '').slice(0, 100));

/* One row per tool call, naming the tool and, for a run pass, its agent and run; one row for a request that calls none. */
const logActivity = (ctx, statusCode, messages = []) => {
    const entry = { method: 'POST', path: '/mcp', statusCode, durationMs: 0, ip: ctx.ip };
    const tokenId = ctx.oauth ? null : ctx.token._id;
    const who = ctx.oauth
        ? { clientId: ctx.oauth.clientId, grantId: ctx.oauth.grantId, userId: ctx.userId }
        : {
            ...(ctx.token.agentId ? { agentId: String(ctx.token.agentId) } : {}), ...(ctx.token.runId ? { runId: String(ctx.token.runId) } : {}),
            ...(ctx.token.computerId ? { computerId: String(ctx.token.computerId) } : {}),
        };
    const tools = toolNamesOf(messages);
    if (!tools.length) apiTokens.logTokenActivity(ctx.companyId, tokenId, { ...entry, ...who });
    tools.forEach((tool) => apiTokens.logTokenActivity(ctx.companyId, tokenId, { ...entry, ...who, tool }));
};

/* Only the Authorization header counts: a session cookie or an Mcp-Session-Id
 * is never authorization (MCP 2025-11-25, "Session Hijacking"). Membership is
 * checked on every call, so a removed member is cut off on the next request,
 * not when the token expires. */
const namedCompanies = (req) => [req.query.companyId, req.headers.companyid].filter(Boolean).map(String); // tenant-scoping: MCP clients name the workspace in the endpoint URL; the bearer token must be issued for it and its user must hold a seat there

const calledTool = (req) => {
    const call = messagesOf(req.body).find((message) => message && message.method === 'tools/call');
    return call && call.params && call.params.name ? String(call.params.name).slice(0, 100) : 'mcp';
};

const refuseForWaitingSteps = (req, raw) => require('../Workflows/externalSession')
    .refuseRevokedToken(raw, { action: calledTool(req), ip: requestAddress(req) })
    .catch((error) => logger.error(`mcp: closing the step sessions of a refused token failed: ${error.message}`));

const authenticate = async (req) => {
    const raw = bearerOf(req);
    const mode = mcpOAuth.mode();
    if (raw && mode !== mcpOAuth.MODE.OFF && oauthAuth.isAccessToken(raw)) {
        const ctx = await oauthAuth.authenticate(req, raw, { namedCompanies: namedCompanies(req) });
        if (!ctx) await refuseForWaitingSteps(req, raw);
        return ctx && !ctx.forbidden && !ctx.wrongWorkspace ? { ...ctx, ip: requestAddress(req) } : ctx;
    }
    if (mode === mcpOAuth.MODE.ONLY) return null;
    const companyId = namedCompanies(req)[0] || '';
    if (!raw || !companyId) return null;

    const token = await apiTokens.verifyToken(companyId, raw);
    if (!token) return null;
    if (token.runId && req.headers['x-agent-run'] && String(req.headers['x-agent-run']) !== String(token.runId)) return null;
    if (!(await verifyCompanyMembership(String(token.userId || ''), companyId))) return { forbidden: true };

    req.apiToken = token;
    req.uid = String(token.userId || '');
    req.mcp = true;
    const actor = await resolveActor(req);
    return {
        companyId,
        userId: String(token.userId || ''),
        actor,
        token,
        canWrite: hasScope(token, 'write'),
        projectIds: Array.isArray(token.projectIds) ? token.projectIds.map(String) : [],
        allowedActions: Array.isArray(token.allowedActions) && token.allowedActions.length ? token.allowedActions.map(String) : undefined,
        ip: requestAddress(req),
    };
};

/* MCP lifecycle: answer with the requested version when supported, otherwise the latest supported. */
const negotiatedVersion = (requested) => {
    if (!mcpOAuth.isOn()) return PROTOCOL_VERSION;
    return SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL_VERSION;
};

/* What the connection is held to, from its verified token and never from a message: the events of its writes say so
 * (event/writerLimits). */
const heldTo = (ctx) => (Array.isArray(ctx.projectIds) && ctx.projectIds.length
    ? { userId: ctx.userId, projectIds: ctx.projectIds, chat: dataFlag.enabled() && manageFlag.holdsGrant(ctx.token, mcpOAuth.CHAT_SCOPE) }
    : null);

const handleRpc = async (ctx, message) => {
    const { id, method, params = {} } = message || {};

    switch (method) {
        case 'initialize':
            return rpcResult(id, {
                protocolVersion: negotiatedVersion(params.protocolVersion),
                capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
                serverInfo: { name: 'alianhub', version: buildInfo.get().version },
                instructions: instructions.forCaller(ctx),
            });

        case 'notifications/initialized':
        case 'notifications/cancelled':
            return null;

        case 'ping':
            return rpcResult(id, {});

        case 'tools/list':
            return rpcResult(id, { tools: [...tools.manifest(ctx), ...(await jobApps.manifest(ctx))] });

        case 'resources/list':
            return rpcResult(id, { resources: [] });

        case 'prompts/list':
            return rpcResult(id, { prompts: prompts.list(ctx, await rolePlaybookOverrides.forCompany(ctx.companyId)) });

        case 'prompts/get': {
            const prompt = prompts.get(ctx, params.name, params.arguments, await rolePlaybookOverrides.forCompany(ctx.companyId));
            return prompt ? rpcResult(id, prompt) : rpcError(id, -32602, `Unknown prompt "${String(params.name === undefined ? '' : params.name).slice(0, 100)}"`);
        }

        case 'tools/call': {
            const name = String(params.name || '');
            try {
                const out = await writerLimits.duringCall(heldTo(ctx), () => tools.call(ctx, name, params.arguments || {}));
                return rpcResult(id, contentResult(out));
            } catch (error) {
                if (error instanceof RefusedError) {
                    return rpcResult(id, {
                        ...contentResult({
                            refused: true,
                            action: name,
                            reason: error.message,
                            auditId: error.auditId || null,
                            neverAvailable: manageFlag.neverFor(ctx, registry.NEVER),
                        }),
                        isError: true,
                    });
                }
                if (error && (error.code === -32601 || error.code === -32602)) return rpcError(id, error.code, error.message);
                return rpcResult(id, { ...contentResult({ error: clientMessage(error, `tools/call ${name}`) }), isError: true });
            }
        }

        default:
            return rpcError(id, -32601, `Method not found: ${method}`);
    }
};

/* POST /mcp — Streamable HTTP transport: one JSON-RPC message (or a batch) per
 * request, answered with JSON. Notifications get 202 and no body. */
const post = async (req, res) => {
    try {
        const oauth = mcpOAuth.isOn();
        if (refusedAtTheDoor(req, res)) return undefined;
        const ctx = await authenticate(req);
        if (refusedCaller(req, res, ctx)) return undefined;

        const body = req.body;
        const batch = Array.isArray(body);
        const messages = messagesOf(body);

        const missing = oauth ? scopes.missingScopes(ctx.token, messages) : [];
        if (missing.length) {
            logActivity(ctx, 403, messages);
            return insufficientScope(res, ctx, body, missing);
        }

        const replies = [];
        for (const message of messages) {
            const reply = await handleRpc(ctx, message);
            if (reply) replies.push(reply);
        }

        logActivity(ctx, 200, messages);

        if (!replies.length) return res.status(202).end();
        return res.json(batch ? replies : replies[0]);
    } catch (error) {
        logger.error(`mcp post: ${error && error.stack ? error.stack : error}`);
        return res.status(500).json(rpcError(null, -32603, 'Internal error'));
    }
};

/* GET /mcp — clients probe this for a server-sent stream. This server answers
 * every request in the POST response, so there is no stream to open. */
const get = async (req, res) => {
    if (refusedAtTheDoor(req, res)) return undefined;
    const ctx = await authenticate(req);
    if (refusedCaller(req, res, ctx)) return undefined;
    return res.status(405).json(rpcError(null, -32000, 'This server replies on POST; no SSE stream is offered.'));
};

module.exports = { post, get, authenticate, handleRpc, PROTOCOL_VERSION, LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS };
