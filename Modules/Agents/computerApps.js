const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const agentConnectors = require('./agentConnectors');

// The apps a person's agents on their PC may use (PRD F18). Every app is the one connected in AlianHub and reached through
// this server; switching one for an agent is the agent's connector ticks, saved through PUT /api/v2/agents/:id.

const WEB_BROWSER = 'web_browser';
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const REFUSAL = Object.freeze({
    ON: 'on must be true or false.',
    LATER: 'Agents can\'t use a web browser yet.',
    AGENT: 'Agent not found.',
    OWNER: 'Only the agent\'s owner can choose the apps it may use.',
    APP: 'This app is not connected in AlianHub.',
    NO_TOOLS: 'This app offers agents nothing to use yet. Connect it in AlianHub first.',
});

const ticksOf = (agent, provider) => {
    const entry = (Array.isArray(agent.connectors) ? agent.connectors : []).find((e) => e && e.provider === provider);
    return entry && Array.isArray(entry.tools) ? entry.tools.map(String) : [];
};

const useOf = (agent, app) => {
    const ticked = ticksOf(agent, app.provider);
    const offered = app.tools.map((tool) => tool.key);
    return { agentId: String(agent._id), name: agent.name || '', on: ticked.length > 0, partly: ticked.length > 0 && offered.some((key) => !ticked.includes(key)) };
};

const myComputerAgents = async (companyId, userId) => (await MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.AGENTS, data: [{ ownerId: String(userId), runsOn: 'computer', deletedStatusKey: { $ne: 1 } }, {}, { sort: { createdAt: 1 } }],
}, 'find')) || [];

const browserRow = (agents) => ({
    key: WEB_BROWSER, name: 'Web browser', status: 'later', later: true,
    agents: agents.map((agent) => ({ agentId: String(agent._id), name: agent.name || '', on: false, partly: false })),
});

const list = async (companyId, { userId }) => {
    const [apps, agents] = await Promise.all([agentConnectors.offered(companyId, userId), myComputerAgents(companyId, userId)]);
    return {
        agents: agents.map((agent) => ({ agentId: String(agent._id), name: agent.name || '' })),
        apps: [
            ...apps.map((app) => ({ key: app.provider, name: app.name, status: app.status, later: false, agents: agents.map((agent) => useOf(agent, app)) })),
            browserRow(agents),
        ],
    };
};

/* The agent's ticks with one app switched; `save(connectors)` stores them the way an edit of the agent does. */
const setApp = async (companyId, { userId, agentId, appKey, on, save }) => {
    if (typeof on !== 'boolean') return { error: REFUSAL.ON, status: 400, code: 'on' };
    if (appKey === WEB_BROWSER && on) return { error: REFUSAL.LATER, status: 400, code: 'later' };
    const agent = OBJECT_ID.test(String(agentId || ''))
        ? await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: new mongoose.Types.ObjectId(String(agentId)), runsOn: 'computer', deletedStatusKey: { $ne: 1 } }] }, 'findOne')
        : null;
    if (!agent) return { error: REFUSAL.AGENT, status: 404 };
    if (String(agent.ownerId || '') !== String(userId)) return { error: REFUSAL.OWNER, status: 403 };
    if (appKey === WEB_BROWSER) return { app: { key: WEB_BROWSER, ...browserRow([agent]).agents[0] }, waiting: false, pendingRevision: null };
    const app = (await agentConnectors.offered(companyId, userId)).find((offered) => offered.provider === appKey);
    if (!app) return { error: REFUSAL.APP, status: 404, code: 'app' };
    const others = (Array.isArray(agent.connectors) ? agent.connectors : []).filter((entry) => entry && entry.provider !== appKey);
    if (on && !app.tools.length) return { error: REFUSAL.NO_TOOLS, status: 409, code: 'no_tools' };
    const next = on ? [...others, { provider: appKey, tools: app.tools.map((tool) => tool.key) }] : others;
    const saved = await save(next);
    if (saved.error) return saved;
    const now = saved.agent || agent;
    return { app: { key: appKey, ...useOf(now, app) }, waiting: Boolean(saved.pendingRevision), pendingRevision: saved.pendingRevision || null, statusText: saved.statusText };
};

module.exports = { WEB_BROWSER, REFUSAL, list, setApp };
