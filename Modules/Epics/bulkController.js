const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const { validateAssignManyInput, EPIC_STATE } = require('./helpers/epicRules');
const { readableTasks } = require('../Tasks/helpers/taskReadAccess');
const { moveTasks } = require('../Tasks/helpers/moveTasks');
const { announceEpic, recountStored } = require('./helpers/epicTaskLink');
const { recordEpicChanges } = require('./helpers/epicHistory');
const { shared } = require('./controller');

const TASK_NOT_FOUND = 'Task not found.';
const MIXED_PROJECTS = 'The tasks are in different projects.';
const DIFFERENT_PROJECTS = 'The task and the epic are in different projects.';

const refuse = (res, code, statusText) => res.status(code).send({ status: false, statusText });

/* The limit is checked before the project guard, which reads every task named. */
exports.limitAssignMany = (req, res, next) => {
    const { taskIds, epicId } = req.body || {};
    const check = validateAssignManyInput({ companyId: req.headers['companyid'] || '', taskIds, epicId });
    return check.valid ? next() : refuse(res, 400, check.reason);
};

/* POST /api/v2/epics/assign-many  body: { taskIds, epicId|null } */
exports.assignMany = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { taskIds, epicId } = req.body || {};
        const check = validateAssignManyInput({ companyId, taskIds, epicId });
        if (!check.valid) return refuse(res, 400, check.reason);

        const ids = [...new Set(taskIds.map((id) => String(id).toLowerCase()))].map((id) => new mongoose.Types.ObjectId(id));
        const tasks = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [{ _id: { $in: ids }, deletedStatusKey: { $ne: 1 }, mainChat: { $ne: true } }],
        }, 'find') || [];
        if (tasks.length !== ids.length) return refuse(res, 404, TASK_NOT_FOUND);
        if ((await readableTasks(companyId, req.uid, tasks)).length !== tasks.length) return refuse(res, 404, TASK_NOT_FOUND);
        const projectIds = new Set(tasks.map((task) => String(task.ProjectID)));
        if (projectIds.size > 1) return refuse(res, 400, MIXED_PROJECTS);
        const [projectId] = projectIds;

        const targetEpicId = epicId ? String(epicId).toLowerCase() : null;
        if (targetEpicId) {
            const epic = await shared.findEpic(companyId, targetEpicId, { ProjectID: 1, deletedStatusKey: 1 });
            if (!epic) return refuse(res, 404, shared.NOT_FOUND);
            if (epic.deletedStatusKey === EPIC_STATE.ARCHIVED) return refuse(res, 409, shared.IS_ARCHIVED);
            if (String(epic.ProjectID) !== projectId) return refuse(res, 400, DIFFERENT_PROJECTS);
        }

        const moving = tasks.filter((task) => String(task.epicId || '') !== String(targetEpicId || ''));
        if (!moving.length) return res.send({ status: true, statusText: 'Nothing to change.', data: { changed: 0 } });

        const target = targetEpicId ? new mongoose.Types.ObjectId(targetEpicId) : null;
        const result = await moveTasks(
            companyId,
            { _id: { $in: moving.map((task) => task._id) }, deletedStatusKey: { $ne: 1 }, epicId: target ? { $ne: target } : { $exists: true } },
            target ? { $set: { epicId: target } } : { $unset: { epicId: '' } },
            { epicId: targetEpicId },
        );

        const touched = [...new Set([...moving.map((task) => String(task.epicId || '')), targetEpicId || ''])].filter(Boolean);
        await Promise.all(touched.map((id) => recountStored(companyId, id).catch((error) => logger.error(`ERROR in epic recount: ${error.message}`))));
        touched.forEach((id) => announceEpic('update', companyId, { _id: id, ProjectID: projectId }));

        const written = new Set(result.taskIds.map(String));
        await recordEpicChanges(req, {
            companyId,
            projectId,
            changes: moving.filter((task) => written.has(String(task._id))).map((task) => ({ taskId: task._id, from: task.epicId, to: targetEpicId })),
        });

        const changed = Number(result.modifiedCount || 0);
        return res.send({ status: true, statusText: targetEpicId ? 'Tasks added to epic.' : 'Tasks removed from epic.', data: { changed } });
    } catch (error) {
        logger.error(`ERROR in assign many to epic: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};
