const { escapeHtml } = require('../../../../utils/escapeHtml');
const { SCHEMA_TYPE } = require('../../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../../utils/mongo-handler/mongoQueries');
const { default: mongoose } = require('mongoose');
const logger = require('../../../../Config/loggerConfig');
const socketEmitter = require('../../../../event/socketEventEmitter');
const { HandleHistory } = require('../mongo_helper');
const { TaskWriteRefusal, taskNotFound } = require('../taskWriteFields');
const { flagFieldsOf } = require('../taskFlag');

module.exports = {
    async updateFlag({ companyId, taskId, flagged, reason, userData, storedTask }) {
        if (typeof flagged !== 'boolean') throw new TaskWriteRefusal(400, 'flagged must be true or false.');
        const { fields, reason: kept } = flagFieldsOf({ flagged, reason, userId: userData.id });

        const result = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [
                { _id: new mongoose.Types.ObjectId(taskId) },
                { $set: fields },
                { returnDocument: 'after' },
            ],
        }, 'findOneAndUpdate');
        if (!result) throw taskNotFound();

        const updatedFields = { flagged: result.flagged === true, flagReason: result.flagReason || '', flaggedBy: result.flaggedBy || '', flaggedAt: result.flaggedAt || null };
        socketEmitter.emit('update', { type: 'update', data: result, updatedFields, module: 'task', companyId });

        const task = storedTask || result;
        const name = `<b>${userData.Employee_Name}</b>`;
        const message = flagged
            ? `${name} flagged this task${kept ? `: ${escapeHtml(kept)}` : '.'}`
            : `${name} removed the flag.`;
        HandleHistory('task', companyId, String(task.ProjectID), String(taskId), { key: 'task_flag', message, sprintId: task.sprintId }, userData)
            .catch((error) => logger.error(`task flag history: ${error.message}`));

        return { status: true, statusText: flagged ? 'Task flagged' : 'Flag removed', data: updatedFields };
    },
};
