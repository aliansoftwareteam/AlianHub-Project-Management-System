const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const { historyFields } = require('../../Agents/actingAgent');

/* The task helpers load epicTaskLink, so the one that names the actor is loaded when a line is written. */
const taskWriteFields = () => require('../../Tasks/helpers/taskWriteFields');

const HISTORY_KEY = 'Task_Epic';
const NO_EPIC = 'No epic';

const idOf = (value) => (value ? String(value).toLowerCase() : '');

const epicNames = async (companyId, ids) => {
    if (!ids.length) return new Map();
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.EPICS,
        data: [{ _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } }, { name: 1 }],
    }, 'find');
    return new Map((rows || []).map((row) => [idOf(row._id), row.name || '']));
};

/* One line per task in `changes` ([{ taskId, from, to }], epic ids or empty) whose epic is another one now.
 * The change itself is already stored, so a line that cannot be written is logged and nothing else. */
const writeEpicChanges = async (actorOf, { companyId, projectId, changes }) => {
    try {
        const changed = changes.map(({ taskId, from, to }) => ({ taskId: String(taskId), from: idOf(from), to: idOf(to) })).filter(({ from, to }) => from !== to);
        if (!changed.length) return;
        const { escapeText } = taskWriteFields();
        const [actor, names] = await Promise.all([
            actorOf(),
            epicNames(companyId, [...new Set(changed.flatMap(({ from, to }) => [from, to]).filter(Boolean))]),
        ]);
        const shown = (id) => escapeText(names.get(id) || NO_EPIC);
        const marks = historyFields();
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.HISTORY,
            data: [changed.map(({ taskId, from, to }) => ({
                Type: 'task',
                Key: HISTORY_KEY,
                UserId: actor.id,
                ProjectId: String(projectId),
                TaskId: taskId,
                Message: `<b>${actor.Employee_Name}</b> has changed the <b> Epic </b> from <b>${shown(from)}</b> to <b>${shown(to)}</b>.`,
                ...marks,
            }))],
        }, 'insertMany');
    } catch (error) {
        logger.error(`ERROR in epic history: ${(error && error.message) || error}`);
    }
};

const recordEpicChanges = (req, change) => writeEpicChanges(() => taskWriteFields().sessionActor(req), change);

/* The line of a task that left its epic by going to project `projectId`, where its history goes too. `userData` is the actor the task routes fill in. */
const recordEpicLeft = async (companyId, task, projectId, userData) => {
    if (!userData || !userData.id) return;
    await writeEpicChanges(() => userData, { companyId, projectId, changes: [{ taskId: task._id, from: task.epicId, to: null }] });
};

module.exports = { HISTORY_KEY, recordEpicChanges, recordEpicLeft };
