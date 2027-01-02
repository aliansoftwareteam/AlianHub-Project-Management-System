const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const runPasses = require('./runPasses');

// The person's conversation with the team of a job on their PC: each turn the app posts is kept on the run,
// and only the run's owner reads it back. Everyone else, a workspace owner or admin too, gets not found.

const FROM = Object.freeze({ PERSON: 'person', AGENT: 'agent' });
const TEXT_MAX = 4000;
const TURNS_KEPT = 200;
const NOTE = 'run.talk';

const REFUSAL = Object.freeze({
    FROM: `from must be ${Object.values(FROM).join(' or ')}.`,
    TEXT: `text must be the words of the turn, up to ${TEXT_MAX} characters.`,
    AGENT: 'agentId must name an agent of this job.',
    AGENT_NEEDED: 'A turn from an agent names the agent.',
    NOT_COMPUTER: 'A job\'s conversation is read-only here: only the computer running the job adds to it.',
});

const computerRuns = () => require('./computerRuns');

const agentNameOf = async (companyId, run, agentId) => {
    if (!agentId) return '';
    if (String(agentId) === String(run.agentId)) return run.agentName || '';
    const agent = await require('./runs').getAgent(companyId, agentId).catch(() => null);
    return agent ? agent.name || '' : '';
};

const turnOf = (row) => ({ from: row.from, agentId: row.agentId || null, agentName: row.agentName || '', text: row.text, at: row.at });

/* The words of a talk with one agent reach the server twice, in the call that starts or ends it and as the PC's own
 * turn: they are kept once. */
const keep = (companyId, run, turn) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.AGENT_RUNS,
    data: [
        { _id: run._id, ...(run.trigger === computerRuns().TALK ? { $nor: [{ talk: { $elemMatch: { from: turn.from, text: turn.text } } }] } : {}) },
        { $push: { talk: { $each: [turn], $slice: -TURNS_KEPT } } },
    ],
}, 'updateOne');

const keepAnswer = (companyId, run, text, now) => keep(companyId, run, {
    from: FROM.AGENT, agentId: String(run.agentId), agentName: run.agentName || '', text: computerRuns().textOf(text.slice(0, TEXT_MAX), TEXT_MAX), at: now,
});

const answerOf = (run) => ((run.talk || []).filter((turn) => turn.from === FROM.AGENT).pop() || {}).text || null;

/* A computerId the app leaves out is read from the session its PC registered with. A session no PC registered with
 * (the web app) gets none, so the thread it shows stays read-only. */
const sentFromComputer = async (companyId, { ownerId, computerId, sessionId }) => {
    if (computerId) return true;
    if (!sessionId) return false;
    const pc = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_COMPUTERS, data: [{ ownerId: String(ownerId), sessionId: String(sessionId), removedAt: { $exists: false } }],
    }, 'findOne').catch(() => null);
    return Boolean(pc);
};

/* A turn from the person's own PC. A computerId that names another PC than the one that took the run is refused, so a
 * second PC cannot write into a job it is not running. */
const post = async (companyId, { ownerId, runId, from, agentId, text, computerId, sessionId, now = new Date() }) => {
    if (!Object.values(FROM).includes(from)) return { error: REFUSAL.FROM, status: 400, code: 'from' };
    const words = computerRuns().textOf(text, TEXT_MAX + 1);
    if (!words || words.length > TEXT_MAX) return { error: REFUSAL.TEXT, status: 400, code: 'text' };
    const run = await computerRuns().ownedRun(companyId, ownerId, runId);
    if (!run) return { error: computerRuns().REFUSAL.RUN_NOT_FOUND, status: 404 };
    if (computerId && String(computerId) !== String(run.computerId || '')) return { error: computerRuns().REFUSAL.TAKEN, status: 409 };
    if (!(await sentFromComputer(companyId, { ownerId, computerId, sessionId }))) return { error: REFUSAL.NOT_COMPUTER, status: 403, code: 'read_only' };
    if (from === FROM.AGENT && !agentId) return { error: REFUSAL.AGENT_NEEDED, status: 400, code: 'agent' };
    if (agentId && !runPasses.agentsOfRun(run).includes(String(agentId))) return { error: REFUSAL.AGENT, status: 400, code: 'agent' };
    const turn = { from, agentId: agentId ? String(agentId) : null, agentName: await agentNameOf(companyId, run, agentId), text: words, at: now };
    await keep(companyId, run, turn);
    computerRuns().tellOwner(companyId, ownerId, NOTE, { runId: String(run._id), agentId: turn.agentId });
    return { turn: turnOf(turn) };
};

const list = async (companyId, { ownerId, runId }) => {
    const run = await computerRuns().ownedRun(companyId, ownerId, runId);
    if (!run) return { error: computerRuns().REFUSAL.RUN_NOT_FOUND, status: 404 };
    return { runId: String(run._id), turns: (run.talk || []).map(turnOf) };
};

module.exports = { FROM, TEXT_MAX, TURNS_KEPT, NOTE, REFUSAL, post, list, keepAnswer, answerOf };
