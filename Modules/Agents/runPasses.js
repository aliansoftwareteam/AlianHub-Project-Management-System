const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { HEX_ID } = require('../../utils/mongo-handler/objectIdKeys');
const { generateToken, hashToken, tokenPrefixOf } = require('../ApiTokens/helpers/apiTokenRules');

// Its own kind keeps a pass out of the person's token list, the connected-agents list and the expiry notices.
const RUN_PASS_KIND = 'run_pass';
const PASS_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN = ['queued', 'running', 'waiting_approval'];
const ENDED = 'This pass belongs to an agent run that has ended.';
const MCP_ONLY = 'This pass is for one job of an agent. It works over MCP only.';
const HELD = Object.freeze({
    deleted: 'The agent this pass was made for was deleted.',
    paused: 'The agent this pass was made for is paused. A person has to resume it first.',
    not_approved: 'The agent this pass was made for is not approved.',
});

const isRunPass = (token) => Boolean(token && token.runId);

/* The lead, and for a team's job each helper the team had when the job was made. */
const agentsOfRun = (run) => [String(run.agentId), ...((run && run.helperIds) || []).map(String)];

const rowOf = (companyId, type, id, fields) => (HEX_ID.test(String(id || ''))
    ? MongoDbCrudOpration(companyId, { type, data: [{ _id: new mongoose.Types.ObjectId(String(id)) }, fields] }, 'findOne')
    : null);

const AGENT_FIELDS = 'deletedStatusKey paused approval projectIds allowedActions connectors';

/* A pass works only while its run is open and its agent is still one of the run's agents and may work. What it
 * reaches is its agent's as it is now, not as it was when the pass was made. Answers { token } or { refusal }. */
const inUse = async (companyId, token) => {
    const run = await rowOf(companyId, SCHEMA_TYPE.AGENT_RUNS, token.runId, 'status agentId helperIds');
    if (!run || !OPEN.includes(run.status) || !agentsOfRun(run).includes(String(token.agentId || ''))) return { refusal: ENDED };
    const agent = await rowOf(companyId, SCHEMA_TYPE.AGENTS, token.agentId, AGENT_FIELDS);
    const held = agent ? require('./computerAgents').heldBackOf(agent) : 'deleted';
    return held ? { refusal: HELD[held] } : { token: withReachOf(token, agent) };
};

const revoke = (companyId, runId) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.API_TOKENS, data: [{ runId: String(runId), active: true }, { $set: { active: false } }],
}, 'updateMany');

const validProjectIds = (ids) => (Array.isArray(ids) ? ids.map(String).filter((id) => HEX_ID.test(id)) : []);

const ROLE = Object.freeze({ LEAD: 'lead', HELPER: 'helper' });

/* The opt-in scopes that let a pass reach connected apps at all, for an agent given at least one app. Which apps and
 * tools stays the agent's own ticks, read again on every call (Mcp/jobApps.js). */
const connectorGrantsOf = (agent) => {
    const given = (Array.isArray(agent.connectors) ? agent.connectors : []).some((entry) => entry && Array.isArray(entry.tools) && entry.tools.length);
    if (!given) return [];
    const { READ_SCOPE, WRITE_SCOPE } = require('../Mcp/connectorTools');
    return [READ_SCOPE, WRITE_SCOPE];
};

const reachOf = (agent) => ({
    projectIds: validProjectIds(agent.projectIds),
    allowedActions: Array.isArray(agent.allowedActions) ? agent.allowedActions.map(String) : [],
    grants: connectorGrantsOf(agent),
});

const withReachOf = (token, agent) => ({ ...(typeof token.toObject === 'function' ? token.toObject() : token), ...reachOf(agent) });

const mintOne = async (companyId, { run, agent, role, ownerId, computerName, expiresAt, now }) => {
    const raw = generateToken();
    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.API_TOKENS,
        data: {
            name: String(agent.name || 'Agent').slice(0, 80), tokenHash: hashToken(raw), prefix: tokenPrefixOf(raw),
            scopes: ['read', 'write'], userId: String(ownerId), active: true, kind: RUN_PASS_KIND,
            agentId: String(agent._id), runId: String(run._id),
            ...(run.computerId ? { computerId: String(run.computerId), computerName: String(computerName || '').slice(0, 80) } : {}),
            agentAccount: { mode: 'personal', provider: 'claude-code', linkedAt: now, label: String(agent.name || '').slice(0, 80) },
            ...reachOf(agent), expiresAt,
        },
    }, 'save');
    return { agentId: String(agent._id), name: String(agent.name || ''), role, token: raw, prefix: tokenPrefixOf(raw), expiresAt };
};

/* One pass per agent of the job, each with that agent's own actions and projects, never another's, for the person
 * it works for. `agents` is [{ agent, role }], the lead first; alone, `agent` is the lead. Earlier passes of the run are
 * taken back first. The raw tokens leave here once; only their hashes are kept. */
const mint = async (companyId, { run, agent, agents, ownerId, computerName = '', now = new Date() }) => {
    await revoke(companyId, run._id);
    const expiresAt = new Date(now.getTime() + PASS_DAYS * DAY_MS);
    const each = agents || [{ agent, role: ROLE.LEAD }];
    const passes = [];
    for (const member of each) {
        // eslint-disable-next-line no-await-in-loop
        passes.push(await mintOne(companyId, { run, agent: member.agent, role: member.role, ownerId, computerName, expiresAt, now }));
    }
    return passes;
};

module.exports = { RUN_PASS_KIND, ROLE, ENDED, MCP_ONLY, isRunPass, agentsOfRun, inUse, withReachOf, revoke, mint };
