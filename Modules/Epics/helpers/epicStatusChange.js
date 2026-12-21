const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { EPIC_STATE, EPIC_STATUSES, isObjectIdString } = require('./epicRules');
const { announceEpic } = require('./epicTaskLink');

const REFUSAL = Object.freeze({ NOT_FOUND: 'not_found', ARCHIVED: 'archived', INVALID: 'invalid' });

/* The status write of PUT /api/v2/epics/:id for a writer that is not a request: matched on the live epic, so an
 * archive that lands first still wins, and announced the same way. */
const changeEpicStatus = async (companyId, epicId, status) => {
    if (!EPIC_STATUSES.includes(status)) return { refusal: REFUSAL.INVALID };
    if (!isObjectIdString(String(epicId || ''))) return { refusal: REFUSAL.NOT_FOUND };
    const _id = new mongoose.Types.ObjectId(String(epicId));
    const stored = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.EPICS, data: [{ _id }, { status: 1, deletedStatusKey: 1, ProjectID: 1, name: 1 }] }, 'findOne');
    if (!stored || stored.deletedStatusKey === EPIC_STATE.DELETED) return { refusal: REFUSAL.NOT_FOUND };
    if (stored.deletedStatusKey === EPIC_STATE.ARCHIVED) return { refusal: REFUSAL.ARCHIVED };
    if (stored.status === status) return { epic: stored, changed: false };
    const updated = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.EPICS,
        data: [{ _id, deletedStatusKey: EPIC_STATE.LIVE }, { $set: { status } }, { returnDocument: 'after' }],
    }, 'findOneAndUpdate');
    if (!updated) return { refusal: REFUSAL.ARCHIVED };
    announceEpic('update', companyId, updated);
    return { epic: updated, changed: true, from: stored.status || '' };
};

module.exports = { changeEpicStatus, REFUSAL };
