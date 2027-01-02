const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const runs = require('./runs');
const computerRuns = require('./computerRuns');

// "Change it" after the job that asked has ended: a short new job for the agent that asked, on the PC that
// ran the first one, with the first request and the person's words. It waits in the queue like any other job.

const TRIGGER = computerRuns.CHANGE;
const NOTE_MAX = 2000;
const { STATUS } = runs;

const REFUSAL = Object.freeze({
    AGENT_GONE: 'The agent that asked was deleted or no longer works on your computer. Decline the question instead.',
    TASK_BUSY: 'This agent already has a job on this task. Change it when that job ends, or decline it.',
});

const askingAgent = async (companyId, userId, proposal, run) => {
    const agent = await computerRuns.agentOnComputer(companyId, proposal.agentId || run.agentId);
    return agent && String(agent.ownerId) === String(userId) ? agent : null;
};

const openOnTask = async (companyId, agentId, taskId) => {
    if (!taskId) return null;
    return MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS, data: [{ agentId: String(agentId), taskId: String(taskId), status: { $in: runs.OPEN } }, '_id'],
    }, 'findOne');
};

const insertChange = async (companyId, { agent, userId, proposal, run, computerId, words, now }) => {
    const note = computerRuns.noteOf(run);
    return MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: {
            ...(await computerRuns.newRun(companyId, { agent, userId, trigger: TRIGGER, now })), status: STATUS.QUEUED,
            taskId: run.taskId ? String(run.taskId) : null, projectId: run.projectId ? String(run.projectId) : null,
            computerId: null, forComputerId: String(computerId), takenAt: null, lastSeenAt: null,
            changeOf: String(proposal._id), fromRunId: String(run._id), changeWords: words, changeWas: String(proposal.what || '').slice(0, NOTE_MAX),
            ...(note ? { actions: [{ action: 'mention', note: String(note).slice(0, NOTE_MAX), at: now }] } : {}),
        },
    }, 'save');
};

/* Every refusal comes before the old version is closed, and a job that cannot be saved opens it again, so a change that
 * did not happen leaves the question open. */
const queue = async (companyId, { userId, personName, proposal, run, words, ip, now = new Date() }) => {
    const agent = await askingAgent(companyId, userId, proposal, run);
    if (!agent) return { error: REFUSAL.AGENT_GONE, status: 409, code: 'agent_gone' };
    const computerId = String(proposal.computerId || run.computerId || '');
    const pc = await computerRuns.ownComputer(companyId, userId, computerId);
    if (pc.error) return pc;
    const aiRights = require('../../Config/aiRights');
    if (!(await aiRights.mayUse(companyId, userId, aiRights.AI_RIGHT.AGENT_USE))) return { error: aiRights.REFUSAL[aiRights.AI_RIGHT.AGENT_USE], status: 403 };
    const check = await runs.canStart(agent, { trigger: TRIGGER, companyId, projectId: run.projectId || undefined, startedBy: userId });
    if (!check.ok) return { error: check.reason, status: 409, ...(check.code ? { code: check.code } : {}) };
    const taskBusy = { error: REFUSAL.TASK_BUSY, status: 409, code: 'task_busy' };
    if (await openOnTask(companyId, agent._id, run.taskId)) return taskBusy;

    const closed = await require('./proposals').supersede(companyId, proposal._id, {
        decider: { kind: 'human', userId: String(userId), personName: personName || '' }, words, ip,
        next: () => insertChange(companyId, { agent, userId, proposal, run, computerId: pc.computer._id, words, now }),
    }).catch((e) => { if (!runs.isDuplicateKey(e)) throw e; return taskBusy; });
    if (closed.error) return closed;
    const queued = closed.made;
    runs.emitRun(companyId, queued);
    computerRuns.announceWaiting(companyId, agent, queued);
    return {
        proposalId: String(proposal._id), status: closed.proposal.status, queued: true,
        runId: String(queued._id), fromRunId: String(run._id), agentId: String(agent._id), computerId: String(pc.computer._id),
    };
};

const isEnded = (run) => runs.TERMINAL.includes(run.status);

module.exports = { TRIGGER, REFUSAL, queue, isEnded };
