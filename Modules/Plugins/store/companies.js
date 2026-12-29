const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');

const CONCURRENCY = 5;

/* One company that cannot be read does not stop the rest. */
async function forEachCompany(label, run) {
    const companies = await MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.COMPANIES, data: [{}, '_id'] }, 'find');
    const ids = (companies || []).map((company) => String(company._id));
    for (let i = 0; i < ids.length; i += CONCURRENCY) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.all(ids.slice(i, i + CONCURRENCY).map((companyId) => run(companyId)
            .catch((error) => logger.warn(`[marketplace] ${label} for ${companyId}: ${error.message}`))));
    }
}

module.exports = { forEachCompany };
