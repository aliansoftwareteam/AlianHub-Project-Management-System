const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const { mayListTasksIn } = require('../Tasks/helpers/taskListProjects');
const { canSeeSprint, sprintIdentities } = require('./helpers/sprintVisibility');
const { PAGE_SIZE, ARCHIVED, CLOSED_SPRINT, isSprint, planOf, taskFilterFrom, TASK_FIELDS, taskLite } = require('./helpers/planningRules');
const { suggestedSprint } = require('./helpers/nextSprint');
const { DONE_STATUS_TYPE, STATE_CLOSED, deriveState } = require('./scrumRules');
const { velocityFor } = require('../AgileReports/velocity');
const { reorder, placesFor } = require('./helpers/planOrder');
const { announceList } = require('./helpers/listEvents');

/* The planning screen: a project's backlog beside its open sprints. */

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const LAST = Number.MAX_SAFE_INTEGER;
const LIVE = [0, null];
const NONE_GIVEN = 'none';
const MAX_RANKED = 500;
const GONE = 'That task is no longer in this list.';
const LIST_FIELDS = 'name goal state startDate endDate isScrum isBacklog private AssigneeUserId folderId projectId mainChat deletedStatusKey';

const asId = (id) => new mongoose.Types.ObjectId(String(id));
const refuse = (res, code, statusText) => res.status(code).send({ status: false, statusText });

/* The same scope as the commitment a sprint start stores (scrum.js), so the two can be compared. */
const COUNTED = { deletedStatusKey: { $in: [0, ARCHIVED, null] }, isParentTask: true, mainChat: { $ne: true } };
const TO_PLAN = { ...COUNTED, deletedStatusKey: { $in: LIVE }, statusType: { $ne: DONE_STATUS_TYPE } };

const IN_PLAN_ORDER = [{ $addFields: { place: { $ifNull: ['$planIndex', LAST] } } }, { $sort: { place: 1, _id: 1 } }];

const requireId = (pick, name) => (req, res, next) => (OBJECT_ID.test(String(pick(req) || '')) ? next() : refuse(res, 400, `A valid ${name} is required.`));

const visibleLists = async (companyId, uid, projectId, which = { deletedStatusKey: { $in: LIVE } }) => {
    const [lists, identities, roleType] = await Promise.all([
        MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.SPRINTS,
            data: [{ projectId: asId(projectId), mainChat: { $ne: true }, ...which }, LIST_FIELDS],
        }, 'find'),
        sprintIdentities(companyId, uid),
        getRoleType(companyId, uid),
    ]);
    return isPrivileged(roleType) ? lists || [] : (lists || []).filter((list) => canSeeSprint(list, identities));
};

const countedByList = (companyId, lists) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.TASKS,
    data: [[
        { $match: { sprintId: { $in: lists.map((list) => list._id) }, ...COUNTED } },
        { $project: { sprintId: 1, statusType: 1, deletedStatusKey: 1, points: 1, totalEstimatedTime: 1, unsized: { $cond: [{ $in: [{ $ifNull: ['$points', NONE_GIVEN] }, [NONE_GIVEN]] }, 1, 0] } } },
        {
            $group: {
                _id: { sprintId: '$sprintId', statusType: '$statusType', deletedStatusKey: '$deletedStatusKey' },
                tasks: { $sum: 1 }, points: { $sum: '$points' }, minutes: { $sum: '$totalEstimatedTime' }, withoutPoints: { $sum: '$unsized' },
            },
        },
    ]],
}, 'aggregate');

/* Open work in a completed sprint is on no other part of the screen: a task opened again after the close, or put there before that was refused. */
const leftOpenIn = async (companyId, completed) => {
    if (!completed.length) return [];
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.TASKS,
        data: [[
            { $match: { sprintId: { $in: completed.map((list) => list._id) }, ...TO_PLAN } },
            { $group: { _id: '$sprintId', taskIds: { $push: '$_id' } } },
        ]],
    }, 'aggregate');
    return (rows || []).map((row) => ({ sprintId: String(row._id), tasks: row.taskIds.length, taskIds: row.taskIds.slice(0, MAX_RANKED).map(String) }));
};

const COMPLETED = { isScrum: true, state: STATE_CLOSED, deletedStatusKey: { $in: [...LIVE, ARCHIVED] } };

const PACE_SPRINTS = 3;

const projectOf = (companyId, projectId) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PROJECTS, data: [{ _id: asId(projectId) }, 'sprintCadence'] }, 'findOne');

/* The points usually finished, as the velocity report has it; null when no closed sprint can be measured. */
const paceOf = async (companyId, uid, projectId) => {
    const { sprints } = await velocityFor(companyId, uid, projectId, { limit: PACE_SPRINTS });
    return sprints.length ? sprints[sprints.length - 1].rollingAvg : null;
};

/* GET /api/v2/sprints/planning?projectId= */
exports.getPlan = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const projectId = String(req.query.projectId);
        const project = await projectOf(companyId, projectId);
        if (!project) return refuse(res, 404, 'Project not found.');
        const [lists, completed, canListTasks] = await Promise.all([visibleLists(companyId, req.uid, projectId), visibleLists(companyId, req.uid, projectId, COMPLETED), mayListTasksIn(companyId, req.uid, projectId)]);
        const [groups, pace, leftOpen] = await Promise.all([
            canListTasks && lists.length ? countedByList(companyId, lists) : [],
            canListTasks ? paceOf(companyId, req.uid, projectId) : null,
            canListTasks ? leftOpenIn(companyId, completed) : [],
        ]);
        return res.send({
            status: true,
            statusText: 'Plan fetched.',
            data: { canListTasks, pace, leftOpen, suggestedNext: suggestedSprint([...lists, ...completed], project.sprintCadence), ...planOf(lists, canListTasks ? groups || [] : null) },
        });
    } catch (error) {
        logger.error(`ERROR in sprint planning: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};

const listOfRequest = async (companyId, sprintId) => {
    const list = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.SPRINTS, data: [{ _id: asId(sprintId) }, LIST_FIELDS] }, 'findOne');
    return list && list.mainChat !== true && LIVE.includes(list.deletedStatusKey ?? null) ? list : null;
};

/* GET /api/v2/sprints/planning/tasks?sprintId=&skip=&search=&assignee=&epic=&priority=&type= */
exports.getPlanTasks = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { clauses, skip, reason } = taskFilterFrom(req.query, asId);
        if (reason) return refuse(res, 400, reason);
        const list = await listOfRequest(companyId, req.query.sprintId);
        if (!list) return refuse(res, 404, 'Sprint not found.');
        const answer = (items, total) => res.send({ status: true, statusText: 'Tasks fetched.', data: { items, total, hasMore: skip + items.length < total } });
        if (!(await mayListTasksIn(companyId, req.uid, String(list.projectId)))) return answer([], 0);

        const [found] = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [[
                { $match: { sprintId: list._id, ...(isSprint(list) ? COUNTED : TO_PLAN), ...(clauses.length ? { $and: clauses } : {}) } },
                { $project: TASK_FIELDS },
                {
                    $facet: {
                        page: [...IN_PLAN_ORDER, { $skip: skip }, { $limit: PAGE_SIZE }],
                        counted: [{ $count: 'total' }],
                    },
                },
            ]],
        }, 'aggregate') || [];
        const { page = [], counted = [] } = found || {};
        return answer(page.map(taskLite), counted[0] ? counted[0].total : 0);
    } catch (error) {
        logger.error(`ERROR in sprint planning tasks: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};

const placed = (places) => {
    if (!Array.isArray(places) || !places.length || places.length > MAX_RANKED) return { reason: `places must hold 1 to ${MAX_RANKED} tasks.` };
    const valid = places.every((place) => place && OBJECT_ID.test(String(place._id)) && typeof place.planIndex === 'number' && Number.isFinite(place.planIndex));
    return valid ? { places: places.map(({ _id, planIndex }) => ({ _id: asId(_id), planIndex })) } : { reason: 'places must be tasks with a number.' };
};

const writePlaces = (companyId, list, places) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.TASKS,
    data: [places.map(({ _id, planIndex }) => ({ updateOne: { filter: { _id, sprintId: list._id }, update: { $set: { planIndex } }, timestamps: false } })), { ordered: false }],
}, 'bulkWrite');

const askedOrder = ({ taskIds, beforeId, afterId } = {}) => {
    if (!Array.isArray(taskIds) || !taskIds.length || taskIds.length > MAX_RANKED) return { reason: `taskIds must hold 1 to ${MAX_RANKED} tasks.` };
    const ids = [...new Set(taskIds.map(String))];
    if (!ids.every((id) => OBJECT_ID.test(id))) return { reason: 'taskIds must be task ids.' };
    if (beforeId && !OBJECT_ID.test(String(beforeId))) return { reason: 'beforeId is not valid.' };
    if (afterId && !OBJECT_ID.test(String(afterId))) return { reason: 'afterId is not valid.' };
    return { ids, anchor: { beforeId: String(beforeId || ''), afterId: String(afterId || '') } };
};

/* POST /api/v2/sprints/planning/rank { sprintId, taskIds, beforeId?, afterId? }, or { sprintId, places: [{ _id, planIndex }] }
 * to put tasks back where Undo found them. */
exports.rankTasks = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const restoring = req.body.places !== undefined;
        const { ids, anchor, places: given, reason } = restoring ? placed(req.body.places) : askedOrder(req.body);
        if (reason) return refuse(res, 400, reason);
        const list = await listOfRequest(companyId, req.body.sprintId);
        if (!list) return refuse(res, 404, 'Sprint not found.');
        if (deriveState(list) === STATE_CLOSED) return refuse(res, 409, CLOSED_SPRINT);
        if (restoring) {
            await writePlaces(companyId, list, given);
            announceList('update', companyId, list);
            return res.send({ status: true, statusText: 'Order saved.', data: given.map(({ _id, planIndex }) => ({ _id: String(_id), planIndex })) });
        }

        const rows = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [[{ $match: { sprintId: list._id, ...COUNTED } }, { $project: { planIndex: 1 } }, ...IN_PLAN_ORDER]],
        }, 'aggregate') || [];
        const order = reorder(rows, ids, anchor);
        if (!order) return refuse(res, 400, GONE);
        const places = placesFor(order.order, order.at, ids.length);
        await writePlaces(companyId, list, places);
        announceList('update', companyId, list);
        const asked = new Set(ids);
        const moved = places.filter(({ _id }) => asked.has(String(_id)));
        return res.send({ status: true, statusText: 'Order saved.', data: moved.map(({ _id, planIndex }) => ({ _id: String(_id), planIndex })) });
    } catch (error) {
        logger.error(`ERROR in sprint planning rank: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};

exports.requireId = requireId;
