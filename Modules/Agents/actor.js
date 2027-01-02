const mongoose = require('mongoose');
const { dbCollections } = require('../../Config/collections');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { myCache } = require('../../Config/config');
const serviceIdentity = require('./serviceIdentity');
const { toolNameOf, VIA_EXTERNAL, VIA_PERSONAL } = require('./actingAgent');

// Who is calling. Three kinds:
//   human   — a web session (JWT) or a plain personal token used by a script
//   agent   — a token minted for a coding agent, a workspace agent run, or any MCP call
//   service — the platform's own components (engine, worker, indexer, router),
//             built in process by serviceActor(); never resolved from a request
// The distinction decides whether the registry applies. It is derived from what
// authenticated the request, never from a header the caller can set.

const ACTOR_HUMAN = 'human';
const ACTOR_AGENT = 'agent';
const { ACTOR_SERVICE, SERVICES, SERVICE_LABELS, serviceIdOf, looksLikeServiceIdentity, stepCredentialsEnabled, serviceStamp } = serviceIdentity;
const VIA = Object.freeze(['workspace', 'personal', 'local']);
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

const isAgentToken = (tokenDoc) => Boolean(tokenDoc && (
    tokenDoc.kind === ACTOR_AGENT ||
    tokenDoc.agentId ||
    (tokenDoc.agentAccount && tokenDoc.agentAccount.mode)
));

const headerRunOf = (req) => (req.headers && req.headers['x-agent-run'] && OBJECT_ID.test(String(req.headers['x-agent-run'])) ? String(req.headers['x-agent-run']) : null);

const viaFromMode = (mode) => (VIA.includes(mode) ? mode : null);

const userAgentAccount = async (userId) => {
    if (!OBJECT_ID.test(String(userId || ''))) return null;
    const key = `agentAccount:${userId}`;
    const cached = myCache.get(key);
    if (cached !== undefined) return cached;
    let account = null;
    try {
        const user = await MongoDbCrudOpration(dbCollections.GLOBAL, {
            type: dbCollections.USERS,
            data: [{ _id: new mongoose.Types.ObjectId(String(userId)) }, 'agentAccount Employee_Name'],
        }, 'findOne');
        account = user ? { ...(user.agentAccount || {}), name: user.Employee_Name || '' } : null;
    } catch (e) { account = null; }
    myCache.set(key, account, 60);
    return account;
};

const invalidateAgentAccountCache = (userId) => myCache.del(`agentAccount:${userId}`);

/* Build the actor for a request. `req.agentRun` (set by the run engine) and
 * `req.mcp` (set by the MCP server) both mark the caller as an agent. */
const resolveActor = async (req) => {
    const token = req.apiToken || null;
    const userId = String(req.uid || '');
    const base = { userId, tokenId: token ? String(token._id) : null, tokenName: token ? token.name : null, runId: null, agentId: null, agentName: null };

    if (req.agentRun) {
        return {
            ...base, kind: ACTOR_AGENT, runId: String(req.agentRun._id || req.agentRun.runId || ''),
            agentId: String(req.agentRun.agentId || ''), agentName: req.agentRun.agentName || 'Agent',
            viaAccount: viaFromMode(req.agentRun.viaAccount) || 'workspace',
        };
    }
    if (token && (isAgentToken(token) || req.mcp)) {
        const account = await userAgentAccount(userId);
        const plainTokenViaMcp = !isAgentToken(token);
        return {
            ...base, kind: ACTOR_AGENT,
            agentId: token.agentId ? String(token.agentId) : null,
            agentName: token.name || (account && account.label) || (plainTokenViaMcp ? 'MCP' : 'CLI agent'),
            viaAccount: viaFromMode(token.agentAccount && token.agentAccount.mode) || viaFromMode(account && account.mode) || 'personal',
            provider: (token.agentAccount && token.agentAccount.provider) || (account && account.provider) || null,
            personName: (account && account.name) || '',
            projectIds: Array.isArray(token.projectIds) ? token.projectIds.map(String) : [],
            runId: token.runId ? String(token.runId) : headerRunOf(req),
            ...(token.computerId ? { computerId: String(token.computerId), computerName: token.computerName || '' } : {}),
        };
    }
    return { ...base, kind: ACTOR_HUMAN, viaAccount: 'workspace' };
};

/* An outside client holding an OAuth grant, acting for the person who granted it. Built by the MCP
 * server from the verified grant, never from the request, and kept out of VIA so no token's
 * agentAccount can claim it. */
const externalClientActor = async ({ userId, clientId, clientName, grantId }) => {
    const account = await userAgentAccount(userId);
    return {
        kind: ACTOR_AGENT, userId: String(userId), tokenId: null, tokenName: null, runId: null, agentId: null,
        agentName: clientName || String(clientId), viaAccount: VIA_EXTERNAL, provider: null,
        personName: (account && account.name) || '', projectIds: [],
        clientId: String(clientId), grantId: String(grantId), delegatedBy: String(userId),
    };
};

/* A component acting on its own account. `userId` is the person the work is on
 * behalf of, when there is one (the run's starter), never who the actor is. */
const serviceActor = (service, { runId = null, userId = '', traceId = null, workerId = null } = {}) => {
    serviceIdOf(service);
    return Object.freeze({
        kind: ACTOR_SERVICE, service, userId: userId ? String(userId) : '', tokenId: null, tokenName: null,
        runId: runId ? String(runId) : null, agentId: null, agentName: SERVICE_LABELS[service], viaAccount: 'workspace',
        ...(traceId ? { traceId } : {}), ...(workerId ? { workerId: String(workerId) } : {}),
    });
};

const isAgent = (actor) => Boolean(actor && actor.kind === ACTOR_AGENT);
const isService = (actor) => Boolean(actor && actor.kind === ACTOR_SERVICE);

const onComputer = (actor, label) => (actor.computerName ? `${label} on ${actor.computerName}` : label);

/* How attribution reads everywhere (27c): person, tool, account type. `label` is the audit log's wording.
 * What people read on a task is `shownAs` (./actingAgent), built from the same tool name. */
const attribution = (actor) => {
    if (isService(actor)) return { actorId: serviceIdOf(actor.service), actorType: ACTOR_SERVICE, service: actor.service, label: SERVICE_LABELS[actor.service] };
    if (!isAgent(actor)) return { actorId: actor.userId, actorType: ACTOR_HUMAN, label: actor.personName || '' };
    if (actor.viaAccount === VIA_EXTERNAL) {
        return { actorId: actor.clientId, actorType: ACTOR_AGENT, agentId: null, viaAccount: VIA_EXTERNAL,
                 clientId: actor.clientId, grantId: actor.grantId, delegatedBy: actor.delegatedBy,
                 label: `${toolNameOf(actor)} for ${actor.personName || 'Member'}` };
    }
    if (actor.viaAccount === VIA_PERSONAL) {
        return { actorId: actor.userId, actorType: ACTOR_AGENT, agentId: actor.agentId, viaAccount: VIA_PERSONAL,
                 label: onComputer(actor, `${actor.personName || 'Member'} via ${toolNameOf(actor)}`) };
    }
    return { actorId: actor.agentId || actor.userId, actorType: ACTOR_AGENT, agentId: actor.agentId, viaAccount: actor.viaAccount,
             label: toolNameOf(actor) };
};

module.exports = {
    ACTOR_HUMAN, ACTOR_AGENT, ACTOR_SERVICE, SERVICES, VIA, VIA_EXTERNAL, isAgentToken, resolveActor, externalClientActor, isAgent, isService, serviceActor, attribution,
    serviceIdOf, looksLikeServiceIdentity, stepCredentialsEnabled, serviceStamp, userAgentAccount, invalidateAgentAccountCache,
};
