const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const socketEmitter = require('../../../event/socketEventEmitter');
const { isClosedTask } = require('../../Tasks/helpers/taskSignals');
const { countDeltas, isObjectIdString, EPIC_STATE } = require('./epicRules');
const { recordEpicLeft } = require('./epicHistory');

/* Only the epic's id and project go out: the relay tells people who may open that project, and each browser reads its epics again. */
const announceEpic = (type, companyId, epic) => socketEmitter.emit(type, {
    type,
    module: 'epics',
    data: { _id: String(epic._id), ProjectID: String(epic.ProjectID) },
    companyId,
});

const applyCounts = async (companyId, deltas) => {
    for (const delta of deltas) {
        // eslint-disable-next-line no-await-in-loop
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.EPICS,
            data: [{ _id: new mongoose.Types.ObjectId(delta.epicId) }, { $inc: delta.inc }],
        }, 'updateOne').catch((error) => {
            logger.error(`ERROR in epic counter update: ${error.message}`);
        });
    }
};

/* ProjectID comes first in the index these tasks are found by, so without it every count would scan the collection. */
const countedNow = async (companyId, { _id, ProjectID }) => {
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.TASKS,
        data: [[
            { $match: { ProjectID: new mongoose.Types.ObjectId(String(ProjectID)), epicId: _id, deletedStatusKey: { $ne: 1 }, mainChat: { $ne: true } } },
            { $group: { _id: '$statusType', n: { $sum: 1 } } },
        ]],
    }, 'aggregate') || [];
    const total = (counted) => counted.reduce((sum, row) => sum + (Number(row.n) || 0), 0);
    return { taskCount: total(rows), completedCount: total(rows.filter((row) => isClosedTask({ statusType: row._id }))) };
};

const RECOUNT_TRIES = 5;

/* Counted from the tasks rather than stepped with $inc: two requests that overlap would each step for the same tasks.
 * The tasks are counted again after the write, so a count read before another request's move cannot be the last one stored. */
const recountStored = async (companyId, epicId) => {
    const _id = new mongoose.Types.ObjectId(String(epicId));
    let epic = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.EPICS, data: [{ _id }, { ProjectID: 1 }] }, 'findOne');
    if (!epic) return null;
    const counted = { _id, ProjectID: epic.ProjectID };
    let counts = await countedNow(companyId, counted);
    for (let tried = 0; tried < RECOUNT_TRIES; tried += 1) {
        /* eslint-disable no-await-in-loop */
        epic = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.EPICS, data: [{ _id }, { $set: counts }, { returnDocument: 'after' }] }, 'findOneAndUpdate');
        if (!epic) return null;
        const now = await countedNow(companyId, counted);
        /* eslint-enable no-await-in-loop */
        if (now.taskCount === counts.taskCount && now.completedCount === counts.completedCount) return epic;
        counts = now;
    }
    return epic;
};

/* Puts each task in the epic, or out of any when `epicId` is empty, and answers the rows it changed as they were before.
 * One write per task: of requests that overlap, only the one that changed a task is handed it, with the epic it really left. */
const putInEpic = async (companyId, taskIds, epicId) => {
    const target = epicId ? new mongoose.Types.ObjectId(String(epicId)) : null;
    const writes = await Promise.allSettled(taskIds.map((id) => MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.TASKS,
        data: [
            { _id: new mongoose.Types.ObjectId(String(id)), deletedStatusKey: { $ne: 1 }, epicId: { $ne: target } },
            target ? { $set: { epicId: target } } : { $unset: { epicId: '' } },
            { returnDocument: 'before' },
        ],
    }, 'findOneAndUpdate')));
    const failed = writes.filter((write) => write.status === 'rejected');
    const changed = writes.map((write) => write.value).filter(Boolean);
    if (failed.length && !changed.length) throw failed[0].reason;
    failed.forEach(({ reason }) => logger.error(`ERROR in putting a task in an epic: ${reason && reason.message}`));
    return changed;
};

const UNLINK = Object.freeze({ epicId: '' });
const UNLINKED = Object.freeze({ epicId: null });

/* An epic belongs to one project. `task` is the row as stored before the write. */
const leavesEpic = (task, projectId) => Boolean(task && task.epicId) && String(task.ProjectID) !== String(projectId);

const epicLeft = async (companyId, task, { projectId, userData }) => {
    if (!task || !isObjectIdString(task.epicId)) return;
    await applyCounts(companyId, countDeltas({ oldEpicId: task.epicId, newEpicId: null, isCompleted: isClosedTask(task) }));
    announceEpic('update', companyId, { _id: task.epicId, ProjectID: task.ProjectID });
    await recordEpicLeft(companyId, task, projectId, userData);
};

/* The epic a task made in `projectId` may carry: a live one of that project. `task` names the epic and the project it was taken from. */
const epicOfCopy = async (companyId, task, projectId) => {
    if (!task || !isObjectIdString(task.epicId) || String(task.ProjectID) !== String(projectId)) return null;
    const epic = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.EPICS,
        data: [{ _id: new mongoose.Types.ObjectId(String(task.epicId)), deletedStatusKey: EPIC_STATE.LIVE }, { ProjectID: 1 }],
    }, 'findOne').catch((error) => {
        logger.error(`ERROR in reading the epic of a copied task: ${error.message}`);
        return null;
    });
    return epic && String(epic.ProjectID) === String(projectId) ? String(epic._id) : null;
};

const epicJoined = async (companyId, epicId, copy) => {
    if (!epicId || !copy) return;
    await applyCounts(companyId, countDeltas({ oldEpicId: null, newEpicId: epicId, isCompleted: isClosedTask(copy) }));
    announceEpic('update', companyId, { _id: epicId, ProjectID: copy.ProjectID });
};

module.exports = { announceEpic, applyCounts, recountStored, putInEpic, UNLINK, UNLINKED, leavesEpic, epicLeft, epicOfCopy, epicJoined };
