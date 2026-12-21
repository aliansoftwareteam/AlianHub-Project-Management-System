const mongoose = require('mongoose');
const { DateTime } = require('luxon');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const { isObjectIdString, EPIC_STATE } = require('./helpers/epicRules');
const { announceEpic } = require('./helpers/epicTaskLink');
const { MAX_LINKS, PAGE_SIZE, linkFrom, taskFilterFrom, summaryFacets, summaryFrom, totalsOnly, TASK_LITE_FIELDS, taskLite } = require('./helpers/epicDetail');
const { mayListTasksIn } = require('../Tasks/helpers/taskListProjects');
const { zoneOfUser } = require('../Mcp/dates');
const { buildReport, emptyReport, HISTORY_KEYS } = require('./report');
const { shared: { findEpic, countedTasks, withViewerCounts, NOT_FOUND, IS_ARCHIVED } } = require('./controller');

const LINK_NOT_FOUND = 'Link not found.';
const TOO_MANY_LINKS = `At most ${MAX_LINKS} links.`;

const refuse = (res, code, statusText) => res.status(code).send({ status: false, statusText });

/* A due day is stored as the instant it began for the person who set it, so "before today" is read in the caller's zone. */
const todayStartFor = async (companyId, uid) => DateTime.now().setZone(await zoneOfUser(companyId, uid)).startOf('day').toJSDate();

const epicOf = async (req, res) => {
    const companyId = req.headers['companyid'] || '';
    const { id } = req.params;
    if (!companyId || !isObjectIdString(id)) {
        refuse(res, 400, 'companyId and a valid epic id are required.');
        return null;
    }
    const epic = await findEpic(companyId, id);
    if (!epic) {
        refuse(res, 404, NOT_FOUND);
        return null;
    }
    return { companyId, epic };
};

const tasksOf = async (companyId, uid, epic) => ({ ...(await countedTasks(companyId, uid, epic.ProjectID)), epicId: epic._id });

/* GET /api/v2/epics/:id/summary — counted over the same tasks as the epic's progress. */
exports.epicSummary = async (req, res) => {
    try {
        const found = await epicOf(req, res);
        if (!found) return null;
        const { companyId, epic } = found;
        const [match, todayStart, mayList] = await Promise.all([
            tasksOf(companyId, req.uid, epic),
            todayStartFor(companyId, req.uid),
            mayListTasksIn(companyId, req.uid, String(epic.ProjectID)),
        ]);
        const [facets] = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [[{ $match: match }, { $facet: summaryFacets(todayStart) }]],
        }, 'aggregate') || [];
        const counts = summaryFrom(facets);
        return res.send({ status: true, statusText: 'Epic summary fetched.', data: mayList ? counts : totalsOnly(counts) });
    } catch (error) {
        logger.error(`ERROR in epic summary: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};

/* GET /api/v2/epics/:id/tasks?cursor=&statusKey=&assignee=&tag=&overdue=1&blocked=1 — newest first, a page at a time. */
exports.epicTasks = async (req, res) => {
    try {
        const found = await epicOf(req, res);
        if (!found) return null;
        const { companyId, epic } = found;
        const todayStart = await todayStartFor(companyId, req.uid);
        const filter = taskFilterFrom(req.query || {}, todayStart);
        if (filter.reason) return refuse(res, 400, filter.reason);
        const empty = { items: [], nextCursor: null };
        if (!(await mayListTasksIn(companyId, req.uid, String(epic.ProjectID)))) {
            return res.send({ status: true, statusText: 'Epic tasks fetched.', data: empty });
        }
        const clauses = [...filter.clauses];
        if (filter.cursor) clauses.push({ _id: { $lt: new mongoose.Types.ObjectId(filter.cursor) } });
        const rows = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [
                { ...(await tasksOf(companyId, req.uid, epic)), ...(clauses.length ? { $and: clauses } : {}) },
                TASK_LITE_FIELDS,
                { sort: { _id: -1 }, limit: PAGE_SIZE + 1 },
            ],
        }, 'find') || [];
        const page = rows.slice(0, PAGE_SIZE);
        const nextCursor = rows.length > PAGE_SIZE ? String(page[page.length - 1]._id) : null;
        return res.send({ status: true, statusText: 'Epic tasks fetched.', data: { items: page.map((task) => taskLite(task, todayStart)), nextCursor } });
    } catch (error) {
        logger.error(`ERROR in epic tasks: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};

/* GET /api/v2/epics/:id/report — remaining work per day over the tasks in the epic now, with a forecast. */
exports.epicReport = async (req, res) => {
    try {
        const found = await epicOf(req, res);
        if (!found) return null;
        const { companyId, epic } = found;
        const [zone, mayList] = await Promise.all([
            zoneOfUser(companyId, req.uid),
            mayListTasksIn(companyId, req.uid, String(epic.ProjectID)),
        ]);
        if (!mayList) return res.send({ status: true, statusText: 'Epic report fetched.', data: emptyReport({ epic, zone }) });
        const tasks = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [await tasksOf(companyId, req.uid, epic), { _id: 1, createdAt: 1, updatedAt: 1, statusType: 1, points: 1 }],
        }, 'find') || [];
        const history = tasks.length ? await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.HISTORY,
            // History keeps TaskId in whichever form its writer passed.
            data: [{ Key: { $in: HISTORY_KEYS }, TaskId: { $in: tasks.flatMap((task) => [task._id, String(task._id)]) } }, { TaskId: 1, Key: 1, createdAt: 1 }],
        }, 'find') || [] : [];
        return res.send({ status: true, statusText: 'Epic report fetched.', data: buildReport({ epic, tasks, history, zone }) });
    } catch (error) {
        logger.error(`ERROR in epic report: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};

const answerEpic = async (req, res, companyId, epic, statusText) => {
    announceEpic('update', companyId, epic);
    const [data] = await withViewerCounts(companyId, req.uid, String(epic.ProjectID), [epic]);
    return res.send({ status: true, statusText, data });
};

const changeLinks = (companyId, epic, change, only = {}) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.EPICS,
    data: [{ _id: epic._id, deletedStatusKey: EPIC_STATE.LIVE, ...only }, change, { returnDocument: 'after' }],
}, 'findOneAndUpdate');

/* The write matched nothing: the epic was archived or deleted since it was read, or another request got to the list first (`otherwise`). */
const refuseLost = async (res, companyId, epic, otherwise) => {
    const now = await findEpic(companyId, String(epic._id));
    if (!now) return refuse(res, 404, NOT_FOUND);
    if (now.deletedStatusKey === EPIC_STATE.ARCHIVED) return refuse(res, 409, IS_ARCHIVED);
    return refuse(res, ...otherwise);
};

/* POST /api/v2/epics/:id/links  body: { title?, url } */
exports.addLink = async (req, res) => {
    try {
        const found = await epicOf(req, res);
        if (!found) return null;
        const { companyId, epic } = found;
        if (epic.deletedStatusKey === EPIC_STATE.ARCHIVED) return refuse(res, 409, IS_ARCHIVED);
        const { link, reason } = linkFrom(req.body || {});
        if (reason) return refuse(res, 400, reason);
        if ((epic.links || []).length >= MAX_LINKS) return refuse(res, 400, TOO_MANY_LINKS);
        const stored = { _id: String(new mongoose.Types.ObjectId()), ...link, createdBy: String(req.uid || ''), createdAt: new Date() };
        const saved = await changeLinks(companyId, epic, { $push: { links: stored } }, { [`links.${MAX_LINKS - 1}`]: { $exists: false } });
        if (!saved) return refuseLost(res, companyId, epic, [400, TOO_MANY_LINKS]);
        return answerEpic(req, res, companyId, saved, 'Link added.');
    } catch (error) {
        logger.error(`ERROR in add epic link: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};

/* DELETE /api/v2/epics/:id/links/:linkId */
exports.removeLink = async (req, res) => {
    try {
        const found = await epicOf(req, res);
        if (!found) return null;
        const { companyId, epic } = found;
        if (epic.deletedStatusKey === EPIC_STATE.ARCHIVED) return refuse(res, 409, IS_ARCHIVED);
        const linkId = String(req.params.linkId || '');
        if (!(epic.links || []).some((link) => String(link && link._id) === linkId)) return refuse(res, 404, LINK_NOT_FOUND);
        const saved = await changeLinks(companyId, epic, { $pull: { links: { _id: linkId } } }, { links: { $elemMatch: { _id: linkId } } });
        if (!saved) return refuseLost(res, companyId, epic, [404, LINK_NOT_FOUND]);
        return answerEpic(req, res, companyId, saved, 'Link removed.');
    } catch (error) {
        logger.error(`ERROR in remove epic link: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};
