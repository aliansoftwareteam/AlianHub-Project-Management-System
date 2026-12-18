const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const socketEmitter = require('../../../event/socketEventEmitter');
const { isClosedTask } = require('../../Tasks/helpers/taskSignals');
const { countDeltas, isObjectIdString, EPIC_STATE } = require('./epicRules');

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

const UNLINK = Object.freeze({ epicId: '' });
const UNLINKED = Object.freeze({ epicId: null });

/* An epic belongs to one project. `task` is the row as stored before the write. */
const leavesEpic = (task, projectId) => Boolean(task && task.epicId) && String(task.ProjectID) !== String(projectId);

const epicLeft = async (companyId, task) => {
    if (!task || !isObjectIdString(task.epicId)) return;
    await applyCounts(companyId, countDeltas({ oldEpicId: task.epicId, newEpicId: null, isCompleted: isClosedTask(task) }));
    announceEpic('update', companyId, { _id: task.epicId, ProjectID: task.ProjectID });
};

/* An archived epic takes no new task, a copy included. */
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

module.exports = { announceEpic, applyCounts, UNLINK, UNLINKED, leavesEpic, epicLeft, epicOfCopy, epicJoined };
