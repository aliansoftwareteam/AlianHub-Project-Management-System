'use strict';

const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');

// The jobs a person's own agent did on their PC, as read-only threads in their conversation with that agent.
// A job's talk is its owner's alone: the agent must be the caller's own, so a shared agent's jobs list nothing.

const LIST_MAX = 50;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const runs = () => require('./runs');

/* A talk was asked nothing but its first words. */
const noteOf = (row) => {
    const { TALK, noteOf: askedOf } = require('./computerRuns');
    return askedOf(row) || (row.trigger === TALK && row.firstTurn && row.firstTurn.text) || '';
};

const jobOf = (row) => ({
    runId: String(row._id), agentId: String(row.agentId), status: row.status, note: noteOf(row),
    taskId: row.taskId ? String(row.taskId) : null, teamId: row.teamId ? String(row.teamId) : null,
    startedAt: row.startedAt || null, finishedAt: row.finishedAt || null, turns: row.turns,
});

/* Newest first, only jobs that have a conversation. */
const ofAgent = async (companyId, { userId, agentId }) => {
    if (!OBJECT_ID.test(String(agentId || ''))) return { error: 'Agent not found.', status: 404 };
    const agent = await runs().getAgent(companyId, agentId).catch(() => null);
    if (!agent || String(agent.ownerId || '') !== String(userId || '')) return { jobs: [] };
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: [[
            { $match: { agentId: { $in: [String(agentId), new mongoose.Types.ObjectId(String(agentId))] }, runsOn: runs().RUNS_ON.COMPUTER, 'talk.0': { $exists: true } } },
            { $sort: { startedAt: -1 } },
            { $limit: LIST_MAX },
            { $project: { agentId: 1, status: 1, trigger: 1, actions: 1, taskId: 1, teamId: 1, startedAt: 1, finishedAt: 1, turns: { $size: '$talk' }, firstTurn: { $arrayElemAt: ['$talk', 0] } } },
        ]],
    }, 'aggregate');
    return { jobs: (rows || []).map(jobOf) };
};

module.exports = { LIST_MAX, ofAgent };
