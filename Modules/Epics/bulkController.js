const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const { validateAssignManyInput, countDeltas, EPIC_STATE } = require('./helpers/epicRules');
const { isClosedTask } = require('../Tasks/helpers/taskSignals');
const { canReadTask } = require('../Tasks/helpers/taskReadAccess');
const { moveTasks } = require('../Tasks/helpers/moveTasks');
const { announceEpic, applyCounts } = require('./helpers/epicTaskLink');
const { shared } = require('./controller');

const TASK_NOT_FOUND = 'Task not found.';
const MIXED_PROJECTS = 'The tasks are in different projects.';
const DIFFERENT_PROJECTS = 'The task and the epic are in different projects.';

const refuse = (res, code, statusText) => res.status(code).send({ status: false, statusText });

/* One $inc per epic, however many tasks left or joined it. */
const summedDeltas = (tasks, targetEpicId) => {
    const byEpic = new Map();
    tasks.forEach((task) => {
        countDeltas({ oldEpicId: task.epicId, newEpicId: targetEpicId, isCompleted: isClosedTask(task) }).forEach(({ epicId, inc }) => {
            const sum = byEpic.get(epicId) || { taskCount: 0, completedCount: 0 };
            byEpic.set(epicId, { taskCount: sum.taskCount + inc.taskCount, completedCount: sum.completedCount + inc.completedCount });
        });
    });
    return [...byEpic].map(([epicId, inc]) => ({ epicId, inc }));
};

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

        const ids = [...new Set(taskIds.map(String))].map((id) => new mongoose.Types.ObjectId(id));
        const tasks = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [{ _id: { $in: ids }, deletedStatusKey: { $ne: 1 }, mainChat: { $ne: true } }],
        }, 'find') || [];
        if (tasks.length !== ids.length) return refuse(res, 404, TASK_NOT_FOUND);
        const readable = await Promise.all(tasks.map((task) => canReadTask(companyId, req.uid, task)));
        if (readable.includes(false)) return refuse(res, 404, TASK_NOT_FOUND);
        const projectIds = new Set(tasks.map((task) => String(task.ProjectID)));
        if (projectIds.size > 1) return refuse(res, 400, MIXED_PROJECTS);
        const [projectId] = projectIds;

        const targetEpicId = epicId ? String(epicId) : null;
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

        const deltas = summedDeltas(moving, targetEpicId);
        await applyCounts(companyId, deltas);
        deltas.forEach(({ epicId: touched }) => announceEpic('update', companyId, { _id: touched, ProjectID: projectId }));

        const changed = Number((result && result.modifiedCount) || 0);
        return res.send({ status: true, statusText: targetEpicId ? 'Tasks added to epic.' : 'Tasks removed from epic.', data: { changed } });
    } catch (error) {
        logger.error(`ERROR in assign many to epic: ${error.message}`);
        return refuse(res, 500, error.message);
    }
};
