const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');

// What needs the person, as AlianHub Agents on their PC shows it (PRD F11): the open proposals of their computer runs,
// "Change it", and a note to the run owner's sockets whenever one of them changes, so the app and the Inbox agree.

const NOTE = Object.freeze({ CHANGED: 'proposal.changed', CHANGE: 'proposal.change' });
const WORDS_MAX = 2000;
const LIST_MAX = 100;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const BODY_KEYS = Object.freeze(['body', 'text', 'message', 'description', 'content']);

const REFUSAL = Object.freeze({
    NOT_FOUND: 'Proposal not found.',
    NOT_COMPUTER: 'Only a question from a job on your computer can be sent back with changes. Decline it and ask again instead.',
    WORDS: `Say what to change, in up to ${WORDS_MAX} characters.`,
});

const computerRuns = () => require('./computerRuns');
const plain = (row) => (row && typeof row.toObject === 'function' ? row.toObject() : row);

/* The owner of the computer run a proposal came from hears every change of its status. It never throws. */
const tellRunOwner = async (companyId, proposal) => {
    const p = plain(proposal);
    if (!p || !p.computerId || !OBJECT_ID.test(String(p.runId || ''))) return;
    try {
        const run = await require('./runs').get(companyId, p.runId);
        if (!run) return;
        const ownerId = await computerRuns().ownerOfRun(companyId, run);
        computerRuns().tellOwner(companyId, ownerId, NOTE.CHANGED, { proposalId: String(p._id), status: p.status, runId: String(p.runId) });
    } catch (e) {
        logger.error(`[agent-questions] ${p._id}: the run's owner was not told: ${e.message}`);
    }
};

/* A proposal of one of `ownerId`'s computer runs; anyone else's answers as not found. */
const ownProposal = async (companyId, ownerId, proposalId) => {
    if (!OBJECT_ID.test(String(proposalId || ''))) return { error: REFUSAL.NOT_FOUND, status: 404 };
    const p = await require('./proposals').get(companyId, proposalId);
    if (!p) return { error: REFUSAL.NOT_FOUND, status: 404 };
    const run = p.runId ? await computerRuns().ownedRun(companyId, ownerId, p.runId) : null;
    if (!run) return p.computerId ? { error: REFUSAL.NOT_FOUND, status: 404 } : { error: REFUSAL.NOT_COMPUTER, status: 400, code: 'not_computer_run' };
    return { proposal: p, run };
};

/* "Change it": the old version is closed for good. A job still running is told the words; an ended one gets a new job. */
const change = async (companyId, { userId, personName, proposalId, words, ip }) => {
    const text = computerRuns().textOf(words, WORDS_MAX + 1);
    if (!text || text.length > WORDS_MAX) return { error: REFUSAL.WORDS, status: 400, code: 'words' };
    const own = await ownProposal(companyId, userId, proposalId);
    if (own.error) return own;
    const later = require('./computerChange');
    if (later.isEnded(own.run)) return later.queue(companyId, { userId, personName, proposal: own.proposal, run: own.run, words: text, ip });
    const out = await require('./proposals').supersede(companyId, proposalId, { decider: { kind: 'human', userId: String(userId), personName: personName || '' }, words: text, ip });
    if (out.error) return out;
    const runId = String(own.run._id);
    computerRuns().tellOwner(companyId, userId, NOTE.CHANGE, { proposalId: String(proposalId), runId, agentId: String(own.proposal.agentId || ''), words: text });
    return { proposalId: String(proposalId), status: out.proposal.status, queued: false, runId, agentId: String(own.proposal.agentId || '') };
};

const bodyOf = (params) => {
    const key = BODY_KEYS.find((k) => params && typeof params[k] === 'string' && params[k].trim());
    return key ? params[key].trim() : '';
};

const projectNameOf = async (companyId, projectId) => {
    if (!OBJECT_ID.test(String(projectId || ''))) return '';
    const row = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PROJECTS, data: [{ _id: new mongoose.Types.ObjectId(String(projectId)) }, { ProjectName: 1 }] }, 'findOne').catch(() => null);
    return row ? row.ProjectName || '' : '';
};

/* Where the change goes: a connected app, else the task, else the project. */
const whereOf = async (companyId, p) => {
    const sent = (p.changes || []).map((c) => require('../Connectors/tools').get(c && c.action)).find(Boolean);
    if (sent) return { kind: 'app', name: sent.definition.name, appKey: sent.provider };
    const task = await computerRuns().taskOf(companyId, p.taskId);
    if (task) return { kind: 'task', name: task.name, taskId: task._id, key: task.key };
    const name = await projectNameOf(companyId, p.projectId);
    return name ? { kind: 'project', name, projectId: String(p.projectId) } : { kind: null, name: '' };
};

const questionOf = async (companyId, row) => {
    const p = plain(row);
    const proposals = require('./proposals');
    const shown = require('./proposalText').shown(p);
    const details = (p.changes || []).map((c) => bodyOf(c && c.params)).filter(Boolean);
    return {
        proposalId: String(p._id), runId: String(p.runId), agentId: String(p.agentId || ''), agentName: shown.agentName,
        text: [shown.what, ...details].join('\n\n'), title: shown.what, why: shown.why,
        where: await whereOf(companyId, p),
        yesKind: require('./yesKind').ofProposal(p),
        undoable: typeof p.undoable === 'boolean' ? p.undoable : proposals.undoableOf(p.changes),
        createdAt: p.createdAt || null,
    };
};

/* The open questions of the person's jobs on this PC, oldest first, with nothing cut off. */
const openOnComputer = async (companyId, { userId, computerId }) => {
    const pc = await computerRuns().ownComputer(companyId, userId, computerId);
    if (pc.error) return pc;
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [{ status: 'pending', computerId: String(pc.computer._id) }, {}, { sort: { createdAt: 1 }, limit: LIST_MAX }],
    }, 'find');
    return { questions: await Promise.all((rows || []).map((row) => questionOf(companyId, row))) };
};

module.exports = { NOTE, REFUSAL, WORDS_MAX, tellRunOwner, change, openOnComputer };
