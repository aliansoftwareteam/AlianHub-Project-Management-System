const mongoose = require('mongoose');
const { DateTime } = require('luxon');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const runs = require('./runs');

const DAYS_DEFAULT = 7;
const DAYS_MAX = 31;
const COUNTED = Object.freeze([runs.STATUS.DONE, runs.STATUS.FAILED, runs.STATUS.STOPPED]);
const ACTIONS_MAX = 200;
const TOOL_ROWS_MAX = 2000;

const daysOf = (value) => {
    if (value === undefined || value === null || value === '') return DAYS_DEFAULT;
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= DAYS_MAX ? n : null;
};

const endedAt = (run) => run.finishedAt || run.startedAt;

/* The person's own computer agents, per day in their time zone: jobs done, failed and stopped. The runs are read
 * through the runs list's own filter (runs.listMatch with the caller's read scope), so the counts are what that
 * list shows for each agent and status. A run counts on the day it ended. */
const lastDays = async (companyId, { userId, days, readScope, now = new Date() }) => {
    const span = daysOf(days);
    if (!span) return { error: `days must be a whole number from 1 to ${DAYS_MAX}.`, status: 400, code: 'days' };
    const { askerZone } = require('../AI/askStructured');
    const timeZone = await askerZone(userId).catch(() => 'UTC');
    const today = DateTime.fromJSDate(now, { zone: timeZone }).startOf('day');
    const dates = Array.from({ length: span }, (_, i) => today.minus({ days: span - 1 - i }).toISODate());
    const from = today.minus({ days: span - 1 }).toJSDate();

    const agents = (await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENTS, data: [{ ownerId: String(userId), runsOn: runs.RUNS_ON.COMPUTER }, 'name deletedStatusKey createdAt', { sort: { createdAt: 1 } }],
    }, 'find')) || [];
    const ids = agents.map((agent) => String(agent._id));
    const rows = ids.length ? (await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: [{
            ...runs.listMatch(readScope || {}),
            agentId: { $in: ids }, status: { $in: COUNTED },
            $or: [{ finishedAt: { $gte: from } }, { finishedAt: null, startedAt: { $gte: from } }],
        }, 'agentId status startedAt finishedAt'],
    }, 'find')) || [] : [];

    const blank = () => Object.fromEntries(dates.map((date) => [date, { date, done: 0, failed: 0, stopped: 0 }]));
    const byAgent = new Map(ids.map((id) => [id, blank()]));
    rows.forEach((row) => {
        const date = DateTime.fromJSDate(new Date(endedAt(row)), { zone: timeZone }).toISODate();
        const day = (byAgent.get(String(row.agentId)) || {})[date];
        if (day) day[row.status] += 1;
    });
    const listed = agents.filter((agent) => Number(agent.deletedStatusKey) !== 1 || Object.values(byAgent.get(String(agent._id))).some((d) => d.done + d.failed + d.stopped));
    return {
        timeZone, from: dates[0], to: dates[dates.length - 1],
        agents: listed.map((agent) => {
            const perDay = Object.values(byAgent.get(String(agent._id)));
            const total = perDay.reduce((sum, d) => ({ done: sum.done + d.done, failed: sum.failed + d.failed, stopped: sum.stopped + d.stopped }), { done: 0, failed: 0, stopped: 0 });
            return { agentId: String(agent._id), name: agent.name || '', deleted: Number(agent.deletedStatusKey) === 1, days: perDay, total };
        }),
    };
};

const agentNameOf = (agents, id) => (agents.get(String(id)) || {}).name || '';

const resultOf = (run) => (run.trigger === require('./computerRuns').TALK ? require('./computerTalk').answerOf(run) : run.result || null);

/* What the desktop app shows of a finished job, for its owner: the result, the comment it became, the times, and each
 * agent's changes (agent audit rows) and tool calls (MCP activity rows of the job's passes). */
const finishedJob = async (companyId, run, auditRows) => {
    const { ACTION_DONE } = require('./agentAudit');
    const lead = String(run.agentId);
    const helpers = (run.helperIds || []).map(String);
    const ids = [lead, ...helpers];
    const [agentRows, toolRows, task, computerName] = await Promise.all([
        MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: { $in: ids.filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(id)) } }, 'name'] }, 'find').catch(() => []),
        MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.API_ACTIVITY_LOGS, data: [{ runId: String(run._id), tool: { $exists: true } }, 'agentId tool statusCode', { limit: TOOL_ROWS_MAX }] }, 'find').catch(() => []),
        require('./computerRuns').taskOf(companyId, run.taskId),
        require('./computerRuns').nameOfComputer(companyId, run.computerId),
    ]);
    const agents = new Map((agentRows || []).map((agent) => [String(agent._id), agent]));
    const changes = (auditRows || []).filter((row) => row && row.action === ACTION_DONE && row.meta);
    const perAgent = ids.map((id, i) => {
        const tools = new Map();
        (toolRows || []).filter((row) => String(row.agentId || '') === id).forEach((row) => tools.set(row.tool, (tools.get(row.tool) || 0) + 1));
        return {
            agentId: id, name: agentNameOf(agents, id) || (i === 0 ? run.agentName || '' : ''), role: i === 0 ? 'lead' : 'helper',
            actions: changes.filter((row) => String(row.meta.agentId || '') === id).slice(0, ACTIONS_MAX).map((row) => ({
                action: row.meta.action || '', state: row.meta.state || '', entityType: row.entityType || '', entityId: row.entityId || '', entityName: row.entityName || '', at: row.createdAt || null,
            })),
            toolCalls: [...tools.entries()].map(([tool, count]) => ({ tool, count })).sort((a, b) => b.count - a.count || a.tool.localeCompare(b.tool)),
        };
    });
    return {
        runId: String(run._id), status: run.status, result: resultOf(run),
        comment: run.commentId && run.taskId ? { taskId: String(run.taskId), commentId: String(run.commentId) } : null,
        task, projectId: run.projectId ? String(run.projectId) : null,
        team: run.teamId ? { _id: String(run.teamId), name: await require('./teams').nameOfTeam(companyId, run.teamId) } : null,
        computerId: run.computerId ? String(run.computerId) : null, computerName,
        startedAt: run.startedAt || null, takenAt: run.takenAt || null, finishedAt: run.finishedAt || null, elapsedMs: Number(run.elapsedMs) || 0,
        agents: perAgent,
    };
};

module.exports = { DAYS_DEFAULT, DAYS_MAX, COUNTED, daysOf, lastDays, finishedJob };
