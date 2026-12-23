const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const { mayListTasksIn } = require('../Tasks/helpers/taskListProjects');
const { canSeeSprint, sprintIdentities } = require('./helpers/sprintVisibility');
const { PAGE_SIZE, ARCHIVED, isSprint, planOf, taskFilterFrom, TASK_FIELDS, taskLite } = require('./helpers/planningRules');
const { DONE_STATUS_TYPE } = require('./scrumRules');

/* The planning screen: a project's backlog beside its open sprints. */

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const LAST = Number.MAX_SAFE_INTEGER;
const LIVE = [0, null];
const NONE_GIVEN = 'none';
const LIST_FIELDS = 'name goal state startDate endDate isScrum isBacklog private AssigneeUserId folderId projectId mainChat deletedStatusKey';

const asId = (id) => new mongoose.Types.ObjectId(String(id));
const refuse = (res, code, statusText) => res.status(code).send({ status: false, statusText });

/* The same scope as the commitment a sprint start stores (scrum.js), so the two can be compared. */
const COUNTED = { deletedStatusKey: { $in: [0, ARCHIVED, null] }, isParentTask: true, mainChat: { $ne: true } };
const TO_PLAN = { ...COUNTED, deletedStatusKey: { $in: LIVE }, statusType: { $ne: DONE_STATUS_TYPE } };

const requireId = (pick, name) => (req, res, next) => (OBJECT_ID.test(String(pick(req) || '')) ? next() : refuse(res, 400, `A valid ${name} is required.`));

const visibleLists = async (companyId, uid, projectId) => {
    const [lists, identities, roleType] = await Promise.all([
        MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.SPRINTS,
            data: [{ projectId: asId(projectId), deletedStatusKey: { $in: LIVE }, mainChat: { $ne: true } }, LIST_FIELDS],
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

/* GET /api/v2/sprints/planning?projectId= */
exports.getPlan = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const projectId = String(req.query.projectId);
        const [lists, canListTasks] = await Promise.all([visibleLists(companyId, req.uid, projectId), mayListTasksIn(companyId, req.uid, projectId)]);
        const groups = canListTasks && lists.length ? await countedByList(companyId, lists) || [] : [];
        return res.send({ status: true, statusText: 'Plan fetched.', data: { canListTasks, ...planOf(lists, canListTasks ? groups : null) } });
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
                        page: [{ $addFields: { place: { $ifNull: ['$planIndex', LAST] } } }, { $sort: { place: 1, _id: 1 } }, { $skip: skip }, { $limit: PAGE_SIZE }],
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

exports.requireId = requireId;
