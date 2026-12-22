'use strict';

const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');

// The jobs a person's own agent did on their PC, as read-only threads in their conversation with that agent (PRD 10.5).
// A job's talk is its owner's alone: the agent must be the caller's own, so a shared agent's jobs list nothing.

const LIST_MAX = 50;
const SCAN_MAX = 200;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const runs = () => require('./runs');

const jobOf = (row) => ({
    runId: String(row._id), agentId: String(row.agentId), status: row.status, note: row.note || '',
    taskId: row.taskId ? String(row.taskId) : null, teamId: row.teamId ? String(row.teamId) : null,
    startedAt: row.startedAt || null, finishedAt: row.finishedAt || null,
    turns: Array.isArray(row.talk) ? row.talk.length : 0,
});

/* Newest first, only jobs that have a conversation. */
const ofAgent = async (companyId, { userId, agentId }) => {
    if (!OBJECT_ID.test(String(agentId || ''))) return { error: 'Agent not found.', status: 404 };
    const agent = await runs().getAgent(companyId, agentId).catch(() => null);
    if (!agent || String(agent.ownerId || '') !== String(userId || '')) return { jobs: [] };
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: [
            { agentId: { $in: [String(agentId), new mongoose.Types.ObjectId(String(agentId))] }, runsOn: runs().RUNS_ON.COMPUTER },
            { agentId: 1, status: 1, note: 1, taskId: 1, teamId: 1, startedAt: 1, finishedAt: 1, talk: 1 },
            { sort: { startedAt: -1 }, limit: SCAN_MAX },
        ],
    }, 'find');
    return { jobs: (rows || []).map(jobOf).filter((job) => job.turns > 0).slice(0, LIST_MAX) };
};

module.exports = { LIST_MAX, ofAgent };
