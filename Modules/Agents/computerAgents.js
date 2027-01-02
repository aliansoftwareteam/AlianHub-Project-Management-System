const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { HEX_ID } = require('../../utils/mongo-handler/objectIdKeys');
const socketEmitter = require('../../event/socketEventEmitter');
const { roleName } = require('../AssignmentRules/dispatcher/settings');
const audience = require('./agentAudience');
const agentApproval = require('./agentApproval');
const runs = require('./runs');
const abilities = require('./agentAbilities');

// The agents a person's PC offers: each set to run on a computer that the person may use, with this PC's own
// switch. The person's own agents start on; one shared with them stays off until they say yes.

const NOTE = 'agents.changed';
const HELD_BACK = Object.freeze({ PAUSED: 'paused', DELETED: 'deleted', NOT_APPROVED: 'not_approved' });
const oid = (id) => new mongoose.Types.ObjectId(String(id));

const REFUSAL = Object.freeze({
    AGENT_NOT_FOUND: 'Agent not found.',
    ON: 'on must be true or false.',
});

const isMine = (agent, userId) => Boolean(agent) && String(agent.ownerId || '') === String(userId || '');

const isOn = (computer, agent, userId) => {
    if (!agent) return false;
    const stored = ((computer && computer.agentSwitches) || {})[String(agent._id)];
    return typeof stored === 'boolean' ? stored : isMine(agent, userId);
};

const heldBackOf = (agent) => {
    if (agent.deletedStatusKey === 1) return HELD_BACK.DELETED;
    if (agent.paused) return HELD_BACK.PAUSED;
    if (!agentApproval.isApproved(agent)) return HELD_BACK.NOT_APPROVED;
    return null;
};

/* Why the person may not change an agent: their role builds no agents, or someone else made it. */
const EDIT_BLOCK = Object.freeze({ ROLE: 'role', MAKER: 'maker', BUILT_IN: 'builtIn' });

/* What every view needs once per list: the skill library, and what the person may do with agents. */
const lookupsFor = async (companyId, userId) => {
    const access = require('./access');
    const [library, caller] = await Promise.all([abilities.libraryOf(companyId), access.personOf(companyId, userId)]);
    return { library, caller, rights: await access.agentRightsOf(companyId, caller) };
};

const editOf = (agent, { caller, rights }) => {
    if (agent.builtIn) return { mayEdit: false, editBlock: EDIT_BLOCK.BUILT_IN };
    if (require('./access').canEditAgent(caller, rights, agent)) return { mayEdit: true, editBlock: null };
    return { mayEdit: false, editBlock: rights && rights.build ? EDIT_BLOCK.MAKER : EDIT_BLOCK.ROLE };
};

const viewOf = (computer, agent, userId, lookups) => ({
    _id: String(agent._id), name: agent.name || '', description: agent.description || '', role: agent.role || null,
    roleName: roleName(agent.role), skills: abilities.skillsOf(agent, lookups.library, { described: true, withOff: true }),
    ownerId: agent.ownerId ? String(agent.ownerId) : null, mine: isMine(agent, userId),
    on: isOn(computer, agent, userId), heldBack: heldBackOf(agent), ...editOf(agent, lookups),
});

/* A deleted agent stays in the list only for its owner, or where this PC had switched it on, so its reason can be shown. */
const offered = (computer, agent, person) => {
    if (!audience.mayUse(agent, person)) return false;
    if (agent.deletedStatusKey !== 1) return true;
    return isMine(agent, person.userId) || ((computer.agentSwitches || {})[String(agent._id)] === true);
};

const list = async (companyId, { ownerId, computer }) => {
    const [rows, person, lookups] = await Promise.all([
        MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ runsOn: runs.RUNS_ON.COMPUTER }, {}, { sort: { createdAt: 1 } }] }, 'find'),
        audience.personOf(companyId, ownerId),
        lookupsFor(companyId, ownerId),
    ]);
    return (rows || []).filter((agent) => offered(computer, agent, person)).map((agent) => viewOf(computer, agent, ownerId, lookups));
};

/* Tells the sockets of everyone who may use the agent, before or after the change, that the list moved. */
const tellChanged = (companyId, before, after) => {
    const agent = after || before;
    if (!agent || !(runs.onComputer(before) || runs.onComputer(after))) return;
    const reach = (a) => (a ? { ownerId: a.ownerId ? String(a.ownerId) : '', visibility: a.visibility, sharedWith: a.sharedWith } : null);
    socketEmitter.emit('update', {
        type: 'update', module: 'agent', companyId: String(companyId),
        data: { kind: NOTE, agentId: String(agent._id), audiences: [reach(before), reach(after)].filter(Boolean) },
        updatedFields: { kind: NOTE }, actor: { kind: 'person' }, depth: 1,
    });
};

const setSwitch = async (companyId, { ownerId, computer, agentId, on }) => {
    if (typeof on !== 'boolean') return { error: REFUSAL.ON, status: 400 };
    const agent = HEX_ID.test(String(agentId || ''))
        ? await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: oid(agentId), runsOn: runs.RUNS_ON.COMPUTER }] }, 'findOne')
        : null;
    if (!agent || !offered(computer, agent, await audience.personOf(companyId, ownerId))) return { error: REFUSAL.AGENT_NOT_FOUND, status: 404 };
    const updated = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_COMPUTERS,
        data: [{ _id: computer._id, removedAt: { $exists: false } }, { $set: { [`agentSwitches.${agent._id}`]: on } }, { returnDocument: 'after' }],
    }, 'findOneAndUpdate');
    if (!updated) return { error: require('./computers').REFUSAL.REMOVED, status: 410 };
    require('./computerRuns').tellOwner(companyId, ownerId, NOTE, { agentId: String(agent._id) });
    return { agent: viewOf(updated, agent, ownerId, await lookupsFor(companyId, ownerId)) };
};

module.exports = { NOTE, HELD_BACK, EDIT_BLOCK, REFUSAL, isOn, heldBackOf, list, setSwitch, tellChanged };
