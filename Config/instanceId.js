const { randomUUID } = require('crypto');

const DOC_ID = 'instanceId';
let cached = null;

function deps() {
    const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
    const { SCHEMA_TYPE } = require('./schemaType');
    return { run: (data, method) => MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.SYSTEM, data }, method) };
}

async function ensureInstanceId() {
    if (cached) return cached;

    const env = (process.env.INSTANCE_ID || '').trim();
    if (env) { cached = env; return cached; }

    const { run } = deps();
    const doc = await run([{ _id: DOC_ID }], 'findOne');
    if (doc && doc.value) { cached = doc.value; return cached; }

    const id = randomUUID();
    await run([{ _id: DOC_ID }, { $setOnInsert: { value: id, createdAt: new Date() } }, { upsert: true }], 'findOneAndUpdate');

    const saved = await run([{ _id: DOC_ID }], 'findOne');
    cached = saved && saved.value ? saved.value : id;
    return cached;
}

function getInstanceId() {
    return cached || '';
}

module.exports = { ensureInstanceId, getInstanceId };
