const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');

/* "Allow for this chat": once the connection's owner approves a tool in one Ask thread, that thread may use it again
 * without asking. The grant lives on the thread, so deleting or pruning the thread ends it; it names the connection,
 * so a reconnect ends it too. */

const OBJECT_ID = /^[a-f0-9]{24}$/i;

const threads = (companyId, data, method) => MongoDbCrudOpration(String(companyId), { type: SCHEMA_TYPE.ASK_THREADS, data }, method);
const ownThread = (threadId, userId) => (OBJECT_ID.test(String(threadId || '')) && userId
    ? { _id: new mongoose.Types.ObjectId(String(threadId)), ownerId: String(userId) }
    : null);
const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

const owns = async ({ companyId, userId, threadId }) => {
    const where = ownThread(threadId, userId);
    return Boolean(where) && Boolean(await threads(companyId, [where, '_id', { lean: true }], 'findOne'));
};

const granted = async ({ companyId, userId, threadId, key, connectionId }) => {
    const where = ownThread(threadId, userId);
    if (!where) return false;
    const thread = plain(await threads(companyId, [where, 'connectorGrants', { lean: true }], 'findOne'));
    return Boolean(thread) && (thread.connectorGrants || []).some((g) => g && g.key === String(key) && g.connectionId === String(connectionId));
};

// Every grant of one thread, read once for a whole tool list.
const grantsOf = async ({ companyId, userId, threadId }) => {
    const where = ownThread(threadId, userId);
    if (!where) return [];
    const thread = plain(await threads(companyId, [where, 'connectorGrants', { lean: true }], 'findOne'));
    return ((thread && thread.connectorGrants) || []).filter(Boolean).map((g) => ({ key: String(g.key), connectionId: String(g.connectionId) }));
};

const grant = async ({ companyId, userId, threadId, key, connectionId }) => {
    const where = ownThread(threadId, userId);
    if (!where) return false;
    await threads(companyId, [where, { $pull: { connectorGrants: { key: String(key) } } }], 'updateOne');
    await threads(companyId, [where, { $push: { connectorGrants: { key: String(key), connectionId: String(connectionId), at: new Date() } } }], 'updateOne');
    return true;
};

// A level changed by its owner ends every grant of that tool, so a later "Allow for this chat" asks again.
const endFor = async ({ companyId, userId, key }) => {
    if (!userId) return;
    const holding = { ownerId: String(userId), connectorGrants: { $elemMatch: { key: String(key) } } };
    // A write with nothing to end can still be refused: a cluster at its collection limit rejects one on a collection not made yet.
    if (!(await threads(companyId, [holding, '_id', { lean: true }], 'findOne'))) return;
    await threads(companyId, [holding, { $pull: { connectorGrants: { key: String(key) } } }], 'updateMany');
};

const endForMany = async ({ companyId, userId, keys }) => {
    if (!userId || !keys.length) return;
    const named = keys.map(String);
    const holding = { ownerId: String(userId), connectorGrants: { $elemMatch: { key: { $in: named } } } };
    if (!(await threads(companyId, [holding, '_id', { lean: true }], 'findOne'))) return;
    await threads(companyId, [holding, { $pull: { connectorGrants: { key: { $in: named } } } }], 'updateMany');
};

module.exports = { OBJECT_ID, owns, granted, grantsOf, grant, endFor, endForMany };
