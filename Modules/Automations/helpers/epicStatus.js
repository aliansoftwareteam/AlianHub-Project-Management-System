const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');

const usesField = (node, field) => Boolean(node && typeof node === 'object')
    && (node.field === field || (Array.isArray(node.args) && node.args.some((arg) => usesField(arg, field))) || usesField(node.arg, field));

/* An epic's status is not on the task, so the one read a condition needs is made here, and only when a rule asks for it. */
const epicStatusOf = async (companyId, epicId) => {
    if (!/^[0-9a-fA-F]{24}$/.test(String(epicId || ''))) return null;
    const epic = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.EPICS,
        data: [{ _id: new mongoose.Types.ObjectId(String(epicId)), deletedStatusKey: { $ne: 1 } }, { status: 1 }],
    }, 'findOne').catch(() => null);
    return epic ? epic.status || null : null;
};

module.exports = { usesField, epicStatusOf };
