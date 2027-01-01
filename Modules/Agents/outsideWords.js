const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { ROLE_GUEST } = require('../../Config/roleTypes');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { HEX_ID } = require('../../utils/mongo-handler/objectIdKeys');
const taint = require('./taint');

// After a job on a PC read an email, a form, a guest's words or a connected app, what it would do by itself waits for
// the person's yes. That holds whether or not AGENT_TAINT_ROUTING is on.

const READ_AN_APP = 'this job read a connected app, whose text is not the person\'s own, so its changes wait for their yes';
const READ_OUTSIDE = 'this job read an email, a form or a guest\'s words, which are not the person\'s own, so its changes wait for their yes';

const idsIn = (values) => [...new Set(values.map(String))].filter((id) => HEX_ID.test(id));

const rowsOf = async (companyId, type, ids, fields) => {
    const wanted = idsIn(ids).map((id) => new mongoose.Types.ObjectId(id));
    return wanted.length ? (await MongoDbCrudOpration(companyId, { type, data: [{ _id: { $in: wanted } }, fields] }, 'find')) || [] : [];
};

/* Someone whose guest seat has ended still wrote as a guest, so the seat's status is not asked. */
const guestsAmong = async (companyId, ids) => {
    const wanted = idsIn(ids);
    const seats = wanted.length
        ? await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.COMPANY_USERS, data: [{ userId: { $in: wanted }, roleType: ROLE_GUEST }, 'userId'] }, 'find')
        : [];
    return new Set((seats || []).map((seat) => String(seat.userId)));
};

/* Notes on the run what of `shown` came from outside. Called before the agent gets the words, and a failure to note
 * them fails the read. */
const noted = async (companyId, runId, { taskIds = [], pageIds = [], comments = [] }) => {
    const [tasks, pages] = await Promise.all([
        rowsOf(companyId, SCHEMA_TYPE.TASKS, taskIds, 'origin Task_Leader'),
        rowsOf(companyId, SCHEMA_TYPE.PAGES, pageIds, 'origin'),
    ]);
    const guests = await guestsAmong(companyId, [...tasks.map((task) => task.Task_Leader), ...comments.map((comment) => comment.userId)]);
    const byGuests = [
        ...tasks.filter((task) => guests.has(String(task.Task_Leader))).map((task) => `task:${task._id}`),
        ...comments.filter((comment) => guests.has(String(comment.userId))).map((comment) => (comment.pageId ? `page:${comment.pageId}` : `task:${comment.taskId}`)),
    ];
    const found = [...taint.fromRows([...tasks, ...pages]), ...byGuests.map((ref) => taint.source(taint.KINDS.GUEST, ref))];
    if (!found.length) return;
    const [run] = await rowsOf(companyId, SCHEMA_TYPE.AGENT_RUNS, [runId], 'tainted taintSources');
    if (run) await taint.mark(companyId, run, found, { always: true });
};

/* The same for an MCP caller: only a job's pass has a run to note it on. */
const shownTo = async (ctx, shown) => {
    const runId = (ctx && ctx.token && ctx.token.runId) || '';
    if (runId) await noted(ctx.companyId, runId, shown);
};

const appsRead = (run) => (Array.isArray(run.connectorReads) ? run.connectorReads : []).filter((read) => read && read.state === 'applied');

const whyHeld = (run) => {
    if (!run) return '';
    if (appsRead(run).length || taint.connectorsRead(run).length) return READ_AN_APP;
    return taint.isTainted(run) ? READ_OUTSIDE : '';
};

const whyRunHeld = async (companyId, runId) => whyHeld((await rowsOf(companyId, SCHEMA_TYPE.AGENT_RUNS, [runId], 'connectorReads tainted taintSources'))[0]);

/* What a run that goes on with an earlier one's conversation starts with. */
const carriedFrom = (run) => (whyHeld(run)
    ? { tainted: true, taintSources: taint.merge(taint.sourcesOf(run), appsRead(run).map((read) => taint.connector(read.connector, read.connectionId)).filter(Boolean)) }
    : {});

module.exports = { READ_AN_APP, READ_OUTSIDE, noted, shownTo, whyHeld, whyRunHeld, carriedFrom };
