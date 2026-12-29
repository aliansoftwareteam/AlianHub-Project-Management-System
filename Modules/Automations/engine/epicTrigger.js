const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const domainEventBus = require('../../../event/domainEventBus');
const { isClosedTask } = require('../../Tasks/helpers/taskSignals');
const { closedJustNow } = require('./subtaskTrigger');

// Publishes task.epic_tasks_all_done when a change leaves an epic with tasks and none open.
//
// The epic holds `tasksAllDone` while it has fired and no task of it has been open
// since, exactly as a parent holds `subtasksAllDone`: claiming it with a conditional
// write makes two tasks closed together fire once, and clearing it whenever a task
// of the epic is seen open lets a reopened or newly added task fire it again.

const EVENT = 'task.epic_tasks_all_done';
const LOG_PREFIX = '[automation-epics]';
const STATUS_FIELDS = ['status', 'statusType', 'statusKey'];
const MEMBERSHIP_FIELDS = ['epicId', 'deletedStatusKey'];
const LIVE_EPIC = 0;
const DELETED_TASK = 1;

const oid = (id) => { try { return new mongoose.Types.ObjectId(String(id)); } catch (e) { return null; } };
const validId = (id) => (id && /^[0-9a-fA-F]{24}$/.test(String(id)) ? String(id).toLowerCase() : '');

const changed = (envelope, fields) => (envelope.changedFields || []).some((field) => fields.includes(field));

const isTaskEnvelope = (envelope) => Boolean(envelope && envelope.entity && envelope.entity.kind === 'task' && envelope.data);

const touchesEpicState = (envelope) => envelope.type === 'task.created' || changed(envelope, STATUS_FIELDS) || changed(envelope, MEMBERSHIP_FIELDS);

/* The epic the task is in now and, when the bus saw it before, the one it was in: leaving can finish the old one. */
const epicsOf = (envelope) => [...new Set([validId(envelope.data.epicId), validId(envelope.previous && envelope.previous.epicId)].filter(Boolean))];

const inEpicNow = (envelope, epicId) => validId(envelope.data.epicId) === epicId && Number(envelope.data.deletedStatusKey) !== DELETED_TASK;

const tasksOf = (companyId, epicId) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.TASKS,
    data: [{ epicId: { $in: [oid(epicId), epicId] }, deletedStatusKey: { $ne: DELETED_TASK }, mainChat: { $ne: true } }, { statusType: 1, status: 1 }],
}, 'find');

/* Bookkeeping, not an edit: no announce and no updatedAt, as with `subtasksAllDone`. */
const setFlag = (companyId, epicId, from, to) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.EPICS,
    data: [{ _id: oid(epicId), tasksAllDone: from, deletedStatusKey: LIVE_EPIC }, { $set: { tasksAllDone: to } }, { returnDocument: 'after', timestamps: false }],
}, 'findOneAndUpdate');

const taskDoc = (companyId, taskId) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.TASKS, data: [{ _id: oid(taskId) }] }, 'findOne');

/* The rule acts on the epic of the task it runs on, so a task that left the epic or was deleted cannot carry the
 * event: it goes out on a task still in the epic instead. */
const carrierOf = async (companyId, envelope, epicId, tasks) => {
    if (inEpicNow(envelope, epicId)) return closedJustNow(envelope) ? taskDoc(companyId, envelope.data._id) : null;
    if (!changed(envelope, MEMBERSHIP_FIELDS)) return null;
    const left = tasks.filter((task) => String(task._id) !== String(envelope.data._id));
    return left.length ? taskDoc(companyId, left[left.length - 1]._id) : null;
};

const syncEpic = async (envelope, epicId) => {
    const companyId = envelope.companyId;
    const tasks = (await tasksOf(companyId, epicId)) || [];
    if (tasks.some((task) => !isClosedTask(task))) {
        await setFlag(companyId, epicId, true, false);
        return null;
    }
    if (!tasks.length) return null;
    const epic = await setFlag(companyId, epicId, { $ne: true }, true);
    if (!epic) return null;
    const carrier = await carrierOf(companyId, envelope, epicId, tasks);
    if (!carrier) return null;
    return domainEventBus.publishTaskEvent({ companyId, type: EVENT, doc: carrier, actor: envelope.actor, depth: envelope.depth, narrowing: envelope.narrowing || null });
};

const sync = async (envelope) => {
    if (!isTaskEnvelope(envelope) || !touchesEpicState(envelope)) return [];
    const published = [];
    for (const epicId of epicsOf(envelope)) {
        // eslint-disable-next-line no-await-in-loop
        published.push(await syncEpic(envelope, epicId));
    }
    return published;
};

const onEnvelope = (envelope) => sync(envelope).catch((error) => {
    logger.error(`${LOG_PREFIX} ${domainEventBus.eventLabel(envelope)}: ${domainEventBus.failureText(error)}`);
    return null;
});

module.exports = { EVENT, onEnvelope, sync };
