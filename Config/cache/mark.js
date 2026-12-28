const { randomUUID } = require('crypto');
const logger = require('../loggerConfig');

const DOC_ID = 'savedCopiesMark';

function run(data, method) {
    const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
    const { SCHEMA_TYPE } = require('../schemaType');
    return MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.SYSTEM, data }, method);
}

/* A server without Redis cannot clear the copies an earlier start left in Redis, so it leaves a new mark in the
 * database. The copies are dropped when a server that uses Redis finds a mark it does not know. */
async function renew() {
    try {
        await run([{ _id: DOC_ID }, { $set: { value: randomUUID() } }, { upsert: true }], 'findOneAndUpdate');
    } catch (error) {
        logger.warn(`the mark for saved copies was not renewed: ${error.message}. Clear the saved copies after turning Redis on again.`);
    }
}

async function current() {
    try {
        const doc = await run([{ _id: DOC_ID }], 'findOne');
        return (doc && doc.value) || '';
    } catch (error) {
        logger.warn(`the mark for saved copies could not be read, so they are dropped: ${error.message}`);
        return randomUUID();
    }
}

module.exports = { renew, current };
