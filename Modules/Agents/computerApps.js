const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const agentConnectors = require('./agentConnectors');

// The apps a person's agents on their PC may use (PRD F18): every app the workspace offers on its Connectors screen,
// connected or not. Each is reached through this server on its person's own connection; switching one for an agent is
// the agent's connector ticks, saved through PUT /api/v2/agents/:id.

const WEB_BROWSER = 'web_browser';
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const READ = 'read';

const REFUSAL = Object.freeze({
    ON: 'on must be true or false.',
    READS: 'reads must be true or false.',
    LATER: 'Agents can\'t use a web browser yet.',
    AGENT: 'Agent not found.',
    OWNER: 'Only the agent\'s owner can choose the apps it may use.',
    APP: 'This app is not connected in AlianHub.',
    NO_TOOLS: 'This app offers agents nothing to use yet. Connect it in AlianHub first.',
    NO_READS: 'This app offers agents nothing to read, so it cannot be given for reading only.',
});

const ticksOf = (agent, provider) => {
    const entry = (Array.isArray(agent.connectors) ? agent.connectors : []).find((e) => e && e.provider === provider);
    return entry && Array.isArray(entry.tools) ? entry.tools.map(String) : [];
};

const readKeysOf = (app) => app.tools.filter((tool) => tool.kind === READ).map((tool) => tool.key);

/* `readsOnly` is an agent given exactly the app's reads; `partly` is any other agent given less than all of it. */
const useOf = (agent, app) => {
    const ticked = ticksOf(agent, app.provider);
    const offered = app.tools.map((tool) => tool.key);
    const reads = readKeysOf(app);
    const readsOnly = reads.length > 0 && reads.length < offered.length && ticked.length === reads.length && reads.every((key) => ticked.includes(key));
    return { agentId: String(agent._id), name: agent.name || '', on: ticked.length > 0, partly: !readsOnly && ticked.length > 0 && offered.some((key) => !ticked.includes(key)), readsOnly };
};

const toolRow = (tool) => ({ key: tool.key, label: tool.label, kind: tool.kind === READ ? READ : 'write', live: Boolean(tool.live), description: String(tool.description || '').slice(0, 300) });

const myComputerAgents = async (companyId, userId) => (await MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.AGENTS, data: [{ ownerId: String(userId), runsOn: 'computer', deletedStatusKey: { $ne: 1 } }, {}, { sort: { createdAt: 1 } }],
}, 'find')) || [];

const browserRow = (agents) => ({
    key: WEB_BROWSER, name: 'Web browser', status: 'later', later: true, tools: [],
    agents: agents.map((agent) => ({ agentId: String(agent._id), name: agent.name || '', on: false, partly: false, readsOnly: false })),
});

const appRow = (app, agents) => ({
    key: app.provider, name: app.name, status: app.status, later: false, live: Boolean(app.live), custom: Boolean(app.custom),
    ...(app.custom ? { servers: app.servers } : {}),
    tools: app.tools.map(toolRow), agents: agents.map((agent) => useOf(agent, app)),
});

const list = async (companyId, { userId }) => {
    const [apps, agents] = await Promise.all([agentConnectors.offered(companyId, userId), myComputerAgents(companyId, userId)]);
    return {
        agents: agents.map((agent) => ({ agentId: String(agent._id), name: agent.name || '' })),
        apps: [...apps.map((app) => appRow(app, agents)), browserRow(agents)],
    };
};

/* The agent's ticks with one app switched, all of it or only its reads; `save(connectors)` stores them the way an
 * edit of the agent does. */
const setApp = async (companyId, { userId, agentId, appKey, on, reads = false, save }) => {
    if (typeof on !== 'boolean') return { error: REFUSAL.ON, status: 400, code: 'on' };
    if (typeof reads !== 'boolean') return { error: REFUSAL.READS, status: 400, code: 'reads' };
    if (appKey === WEB_BROWSER && on) return { error: REFUSAL.LATER, status: 400, code: 'later' };
    const agent = OBJECT_ID.test(String(agentId || ''))
        ? await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: new mongoose.Types.ObjectId(String(agentId)), runsOn: 'computer', deletedStatusKey: { $ne: 1 } }] }, 'findOne')
        : null;
    if (!agent) return { error: REFUSAL.AGENT, status: 404 };
    if (String(agent.ownerId || '') !== String(userId)) return { error: REFUSAL.OWNER, status: 403 };
    if (appKey === WEB_BROWSER) return { app: { key: WEB_BROWSER, ...browserRow([agent]).agents[0] }, waiting: false, pendingRevision: null };
    const app = (await agentConnectors.offered(companyId, userId, { provider: String(appKey) })).find((offered) => offered.provider === appKey);
    if (!app) return { error: REFUSAL.APP, status: 404, code: 'app' };
    const others = (Array.isArray(agent.connectors) ? agent.connectors : []).filter((entry) => entry && entry.provider !== appKey);
    if (on && !app.tools.length) return { error: REFUSAL.NO_TOOLS, status: 409, code: 'no_tools' };
    const given = reads ? readKeysOf(app) : app.tools.map((tool) => tool.key);
    if (on && !given.length) return { error: REFUSAL.NO_READS, status: 409, code: 'no_reads' };
    const next = on ? [...others, { provider: appKey, tools: given }] : others;
    const saved = await save(next);
    if (saved.error) return saved;
    const now = saved.agent || agent;
    return { app: { key: appKey, ...useOf(now, app) }, waiting: Boolean(saved.pendingRevision), pendingRevision: saved.pendingRevision || null, statusText: saved.statusText };
};

module.exports = { WEB_BROWSER, REFUSAL, list, setApp };
