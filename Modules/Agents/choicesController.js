const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const runs = require('./runs');
const access = require('./access');
const actionChoices = require('./actionChoices');
const computerRuns = require('./computerRuns');

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const ONLY_OWNER = 'Only the agent\'s owner can choose what it may do.';

const fail = (res, statusText, code, extra = {}) => res.status(code || 400).send({ status: false, statusText, message: statusText, ...extra });

const answerOf = async (companyId, agent) => ({
    agentId: String(agent._id), agentName: agent.name || '', isDefault: !actionChoices.hasChoices(agent),
    kinds: await actionChoices.rowsFor(companyId, agent),
});

/* The agent, when the caller may read its choices: its owner, or an owner or admin. Otherwise the answer is sent. */
const agentFor = async (req, res, { ownerOnly }) => {
    const companyId = String(req.headers.companyid || '');
    if (!companyId || !OBJECT_ID.test(String(req.params.id || ''))) { fail(res, 'companyId and a valid agent id are required.'); return null; }
    const caller = await access.callerOf(req, companyId);
    if (!caller.human) { fail(res, 'Agents cannot read or change what an agent may do.', 403); return null; }
    const agent = await runs.getAgent(companyId, req.params.id);
    if (!agent) { fail(res, 'Agent not found.', 404); return null; }
    const mine = String(agent.ownerId || '') === String(caller.actor.userId);
    if (!mine && (ownerOnly || !access.canManageAgents(caller))) { fail(res, ONLY_OWNER, 403); return null; }
    return { companyId, agent };
};

/* GET /api/v2/agents/:id/choices */
exports.getChoices = async (req, res) => {
    try {
        const found = await agentFor(req, res, { ownerOnly: false });
        if (!found) return undefined;
        return res.send({ status: true, statusText: 'Choices fetched.', data: await answerOf(found.companyId, found.agent) });
    } catch (e) { logger.error(`getChoices: ${e.message}`); return fail(res, 'The choices could not be read.', 500); }
};

/* PUT /api/v2/agents/:id/choices  body: { choices: { [kind]: 'self' | 'ask' | 'never' } } or { askAll: true } */
exports.putChoices = async (req, res) => {
    try {
        const found = await agentFor(req, res, { ownerOnly: true });
        if (!found) return undefined;
        const { companyId, agent } = found;
        const rows = await actionChoices.rowsFor(companyId, agent);
        const next = actionChoices.nextChoices(agent, rows, req.body || {});
        if (next.error) return fail(res, next.error, next.status, { ...(next.kind ? { kind: next.kind } : {}), ...(next.code ? { code: next.code } : {}) });
        const updated = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.AGENTS, data: [{ _id: new mongoose.Types.ObjectId(String(agent._id)) }, { $set: { actionChoices: next.choices } }, { returnDocument: 'after' }],
        }, 'findOneAndUpdate');
        if (!updated) return fail(res, 'Agent not found.', 404);
        computerRuns.tellOwner(companyId, agent.ownerId, 'agents.changed', { agentId: String(agent._id) });
        return res.send({ status: true, statusText: 'Choices saved. They apply from the agent\'s next action.', data: await answerOf(companyId, updated) });
    } catch (e) { logger.error(`putChoices: ${e.message}`); return fail(res, 'The choices could not be saved.', 500); }
};
