const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { recordAudit } = require('../Audit/recorder');
const telemetry = require('../../Config/telemetry');
const runs = require('./runs');
const computerRuns = require('./computerRuns');
const { FROM } = require('./computerTalk');
const outsideWords = require('./outsideWords');

// A free helper's own short conversation with the person on their PC: a run of that agent alone, taken by
// the PC at once, so the PC gets that agent's own pass and nothing more. Its words are the turns of its `talk` and
// nothing else, since those are read by the run's owner alone.

const TRIGGER = computerRuns.TALK;
const TEXT_MAX = 4000;
const AUDIT_KEY = 'agent.talk_started';
const OBJECT_ID = /^[a-f0-9]{24}$/i;
// The PC answers a message within five minutes of the last answer in the same conversation.
const SAME_TALK_MS = 10 * 60 * 1000;
const { STATUS } = runs;

const REFUSAL = Object.freeze({
    AGENT_NOT_FOUND: 'Agent not found.',
    TEXT: `text must be the person's words, up to ${TEXT_MAX} characters.`,
    BUSY: 'This agent is working on a job now. Your message goes through the job\'s lead instead.',
});

const ownAgent = async (companyId, ownerId, agentId) => {
    if (!OBJECT_ID.test(String(agentId || ''))) return null;
    return MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENTS,
        data: [{ _id: new mongoose.Types.ObjectId(String(agentId)), ownerId: String(ownerId), runsOn: runs.RUNS_ON.COMPUTER, deletedStatusKey: { $ne: 1 } }],
    }, 'findOne');
};

/* Any running computer run the agent is in, a talk included: an agent talks or works, one at a time. */
const busyRuns = async (companyId, agentId) => (await MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.AGENT_RUNS,
    data: [{ status: STATUS.RUNNING, runsOn: runs.RUNS_ON.COMPUTER, $or: [{ agentId: String(agentId) }, { helperIds: String(agentId) }] }, '_id'],
}, 'find')) || [];

/* The app has one talk at a time, so one still open on its PC was cut off, as when the app closed in the middle of it. */
const endLeftOpen = async (companyId, agentId, computerId, now) => {
    const open = (await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: [{ trigger: TRIGGER, agentId: String(agentId), computerId: String(computerId), status: STATUS.RUNNING }, '_id startedAt'],
    }, 'find')) || [];
    await Promise.all(open.map((talk) => computerRuns.endTalk(companyId, talk, now)));
};

const messageBefore = async (companyId, agentId, computerId, now) => ((await MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.AGENT_RUNS,
    data: [
        { trigger: TRIGGER, agentId: String(agentId), computerId: String(computerId), finishedAt: { $gte: new Date(now.getTime() - SAME_TALK_MS) } },
        'connectorReads tainted taintSources', { sort: { finishedAt: -1 }, limit: 1 },
    ],
}, 'find')) || [])[0];

const insertTalk = async (companyId, { agent, ownerId, computerId, words, now }) => {
    const pinned = await require('./revisions').pinFor(companyId, agent, null);
    return MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: {
            agentId: String(agent._id), agentName: agent.name, taskId: null, projectId: null, skill: null, trigger: TRIGGER,
            status: STATUS.RUNNING, viaAccount: 'personal', triggerDepth: 0, startedBy: String(ownerId), startedAt: now, elapsedMs: 0,
            spend: { tokens: 0, usd: 0, model: null, billedToWorkspace: false }, reservedUsd: 0,
            runsOn: runs.RUNS_ON.COMPUTER, computerId: String(computerId), takenAt: now, lastSeenAt: now, waitReason: null,
            talk: [{ from: FROM.PERSON, agentId: String(agent._id), agentName: agent.name || '', text: words, at: now }],
            actions: [], proposals: [], refusals: 0, decisions: [], notifyMe: false,
            agentRevision: pinned.agentRevision, skillRevision: pinned.skillRevision,
            ...outsideWords.carriedFrom(await messageBefore(companyId, agent._id, computerId, now)),
            traceId: telemetry.traceIdNow() || telemetry.newTraceId(),
        },
    }, 'save');
};

const start = async (companyId, { ownerId, agentId, computerId, text, ip = '', now = new Date() }) => {
    const words = computerRuns.textOf(text, TEXT_MAX + 1);
    if (!words || words.length > TEXT_MAX) return { error: REFUSAL.TEXT, status: 400, code: 'text' };
    const agent = await ownAgent(companyId, ownerId, agentId);
    if (!agent) return { error: REFUSAL.AGENT_NOT_FOUND, status: 404 };
    const pc = await computerRuns.ownComputer(companyId, ownerId, computerId);
    if (pc.error) return pc;
    const { isOn } = require('./computerAgents');
    if (!isOn(pc.computer, agent, ownerId)) return { error: computerRuns.REFUSAL.AGENT_OFF, status: 403, code: computerRuns.AGENT_OFF };
    const aiRights = require('../../Config/aiRights');
    if (!(await aiRights.mayUse(companyId, ownerId, aiRights.AI_RIGHT.AGENT_USE))) return { error: aiRights.REFUSAL[aiRights.AI_RIGHT.AGENT_USE], status: 403 };
    const check = await runs.canStart(agent, { trigger: TRIGGER, companyId, startedBy: ownerId });
    if (!check.ok) return { error: check.reason, status: 409, ...(check.code ? { code: check.code } : {}) };
    await endLeftOpen(companyId, agent._id, pc.computer._id, now);
    if ((await busyRuns(companyId, agent._id)).length) return { error: REFUSAL.BUSY, status: 409, code: `${computerRuns.BUSY.AGENT}_busy` };

    const run = await insertTalk(companyId, { agent, ownerId, computerId: pc.computer._id, words, now });
    if ((await busyRuns(companyId, agent._id)).some((other) => String(other._id) !== String(run._id))) {
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.AGENT_RUNS, data: [{ _id: run._id }, { $set: { ...runs.terminalUpdate(STATUS.FAILED, now), outcome: REFUSAL.BUSY, error: REFUSAL.BUSY } }],
        }, 'updateOne');
        return { error: REFUSAL.BUSY, status: 409, code: `${computerRuns.BUSY.AGENT}_busy` };
    }
    runs.emitRun(companyId, run);
    recordAudit(companyId, {
        actorId: String(ownerId), ip, action: AUDIT_KEY, entityType: 'agent_run', entityId: String(run._id), entityName: agent.name || '',
        meta: { agentId: String(agent._id), agentName: agent.name || null, computerId: String(pc.computer._id), computerName: pc.computer.name || '' },
    });
    return {
        run: await computerRuns.viewOf(companyId, run),
        agent: { _id: String(agent._id), name: agent.name || '', description: agent.description || '', model: agent.model || null },
    };
};

module.exports = { TRIGGER, TEXT_MAX, AUDIT_KEY, REFUSAL, start };
