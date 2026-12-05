const { randomUUID } = require('crypto');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { ACTIVE_SEAT } = require('../../../Config/seatStatus');
const { ROLE_OWNER, ROLE_ADMIN } = require('../../../Config/roleTypes');
const logger = require('../../../Config/loggerConfig');

/* Notices that name no project or task, which the shared notification helper does not take: a company row, its
 * global copy with the socket event the bell listens for, and the bell counter. `scope` stands where a project id
 * would go. The Inbox renders each `changeType` from an i18n string and `changeData`, so names travel there as text. */

const ownersAndAdmins = async (companyId) => {
    const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
    const rows = await MongoDbCrudOpration(String(companyId), {
        type: SCHEMA_TYPE.COMPANY_USERS, data: [{ roleType: { $in: [ROLE_OWNER, ROLE_ADMIN] }, ...ACTIVE_SEAT }, { userId: 1 }],
    }, 'find').catch(() => []);
    return [...new Set((rows || []).map((row) => String(row.userId)).filter(Boolean))];
};

const sendNotice = async (companyId, recipients, { key, type, message, changeData, scope, from, label = 'notice' }) => {
    const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
    const { dbCollections } = require('../../../Config/collections');
    const now = new Date();
    for (const receiverID of [...new Set((recipients || []).map(String).filter(Boolean))]) {
        const row = {
            key, type, changeType: key, message, changeData: changeData || {},
            projectId: scope, taskId: '', userId: String(from || ''), companyId: String(companyId),
            assigneeUsers: [receiverID], notSeen: [receiverID], receiverID, uniqueId: randomUUID(),
            notificationType: 'push', isSchedule: false, isSeen: false, notificationStatus: 'in-process', createdAt: now, updatedAt: now,
        };
        try {
            // eslint-disable-next-line no-await-in-loop
            const saved = await MongoDbCrudOpration(String(companyId), { type: SCHEMA_TYPE.NOTIFICATIONS, collection: dbCollections.NOTIFICATIONS, data: row }, 'save');
            // eslint-disable-next-line no-await-in-loop
            const globalRow = await MongoDbCrudOpration(dbCollections.GLOBAL, { type: dbCollections.NOTIFICATIONS, collection: dbCollections.NOTIFICATIONS, data: { ...row, notificationId: saved && (saved.id || saved._id) } }, 'save');
            require('../../../event/socketEventEmitter').emit('insert', { type: 'insert', data: globalRow, updatedFields: {}, module: 'globalNotification' });
            const { updateUnReadCommentsCountFun } = require('../../notification-count/controller');
            // eslint-disable-next-line no-await-in-loop
            await Promise.resolve(updateUnReadCommentsCountFun({ body: { companyId: String(companyId), key: 5, userIds: [receiverID], readAll: false } }))
                .catch((error) => logger.warn(`${label}: notification count for ${receiverID} not bumped: ${error.message || error}`));
        } catch (error) {
            logger.error(`${label}: notification for ${companyId} to ${receiverID} failed: ${error.message || error}`);
        }
    }
};

/* A request sent to every owner and admin is answered by one of them; the others' copies of it are cleared from
 * their Inbox (and from its unread count), so no one acts on something already decided. The one who answered keeps
 * theirs, which their Inbox files as done. `match` picks the request's notices by its own fields. */
const clearAnswered = async (companyId, { key, match, answeredBy, label = 'notice' }) => {
    const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
    const { dbCollections } = require('../../../Config/collections');
    const { moveCounter } = require('./inboxState');
    try {
        const filter = { key, ...match, clearedAt: null, receiverID: { $ne: String(answeredBy || '') } };
        const rows = (await MongoDbCrudOpration(String(companyId), {
            type: SCHEMA_TYPE.NOTIFICATIONS, data: [filter, { _id: 1, receiverID: 1, notSeen: 1 }],
        }, 'find')) || [];
        if (!rows.length) return;
        const ids = rows.map((row) => row._id);
        const done = { $set: { clearedAt: new Date(), notificationStatus: 'completed', notSeen: [] } };
        await MongoDbCrudOpration(String(companyId), { type: SCHEMA_TYPE.NOTIFICATIONS, data: [{ _id: { $in: ids } }, done] }, 'updateMany');
        await MongoDbCrudOpration(dbCollections.GLOBAL, {
            type: dbCollections.NOTIFICATIONS, collection: dbCollections.NOTIFICATIONS, data: [{ notificationId: { $in: [...ids, ...ids.map(String)] } }, done],
        }, 'updateMany').catch(() => {});
        for (const row of rows) {
            const receiver = String(row.receiverID);
            // eslint-disable-next-line no-await-in-loop
            if ((row.notSeen || []).map(String).includes(receiver)) await moveCounter(String(companyId), receiver, 'notification', -1);
        }
        require('../../../event/socketEventEmitter').emit('update', {
            type: 'update', module: 'globalNotification', companyId: String(companyId), data: { cleared: ids.map(String) }, updatedFields: { clearedAt: true },
        });
    } catch (error) {
        logger.warn(`${label}: the other copies of an answered request were not cleared: ${error.message || error}`);
    }
};

module.exports = { ownersAndAdmins, sendNotice, clearAnswered };
