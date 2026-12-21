const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { generateToken, hashToken, tokenPrefixOf } = require('../ApiTokens/helpers/apiTokenRules');

// Its own kind keeps a pass out of the person's token list, the connected-agents list and the expiry notices.
const RUN_PASS_KIND = 'run_pass';
const PASS_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN = ['queued', 'running', 'waiting_approval'];
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const ENDED = 'This pass belongs to an agent run that has ended.';

const isRunPass = (token) => Boolean(token && token.runId);

/* A pass works only while its run is open and its agent is still the run's agent. */
const stillValid = async (companyId, token) => {
    if (!isRunPass(token)) return true;
    if (!OBJECT_ID.test(String(token.runId))) return false;
    const run = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_RUNS, data: [{ _id: new mongoose.Types.ObjectId(String(token.runId)) }, 'status agentId'] }, 'findOne');
    return Boolean(run && OPEN.includes(run.status) && String(run.agentId) === String(token.agentId || ''));
};

const revoke = (companyId, runId) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.API_TOKENS, data: [{ runId: String(runId), active: true }, { $set: { active: false } }],
}, 'updateMany');

const validProjectIds = (ids) => (Array.isArray(ids) ? ids.map(String).filter((id) => OBJECT_ID.test(id)) : []);

/* One pass per agent of the job, with that agent's own actions and projects, for the person it works for.
 * The raw token leaves here once; only its hash is kept. */
const mint = async (companyId, { run, agent, ownerId, computerName = '', now = new Date() }) => {
    await revoke(companyId, run._id);
    const raw = generateToken();
    const expiresAt = new Date(now.getTime() + PASS_DAYS * DAY_MS);
    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.API_TOKENS,
        data: {
            name: String(agent.name || 'Agent').slice(0, 80), tokenHash: hashToken(raw), prefix: tokenPrefixOf(raw),
            scopes: ['read', 'write'], userId: String(ownerId), active: true, kind: RUN_PASS_KIND,
            agentId: String(agent._id), runId: String(run._id),
            ...(run.computerId ? { computerId: String(run.computerId), computerName: String(computerName || '').slice(0, 80) } : {}),
            agentAccount: { mode: 'personal', provider: 'claude-code', linkedAt: now, label: String(agent.name || '').slice(0, 80) },
            projectIds: validProjectIds(agent.projectIds),
            allowedActions: Array.isArray(agent.allowedActions) ? agent.allowedActions.map(String) : [],
            grants: [], expiresAt,
        },
    }, 'save');
    return [{ agentId: String(agent._id), role: 'lead', token: raw, prefix: tokenPrefixOf(raw), expiresAt }];
};

module.exports = { RUN_PASS_KIND, ENDED, isRunPass, stillValid, revoke, mint };
