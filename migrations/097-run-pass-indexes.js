/* Builds in every workspace the indexes that find a job's passes and its calls by the job, and the one that removes old
 * passes, which utils/mongo-handler/createSchema.js declares for a workspace made afterwards. createIndexes builds only
 * what is missing; it is not syncIndexes, which would drop any index the schema does not declare. */

const ID = '097-run-pass-indexes';

async function indexCompany(ctx, companyId) {
    const types = [ctx.SCHEMA_TYPE.API_TOKENS, ctx.SCHEMA_TYPE.API_ACTIVITY_LOGS];
    for (const type of types) {
        // eslint-disable-next-line no-await-in-loop
        await ctx.company(companyId, { type, data: [] }, 'createIndexes');
    }
    return { indexed: types };
}

module.exports = {
    id: ID,
    scope: 'company',
    indexCompany,
    async up(ctx) {
        await ctx.forEachCompany(async (companyId) => {
            const built = await indexCompany(ctx, companyId);
            ctx.logger.info(`[migrations] 097 ${companyId}: ${JSON.stringify(built)}`);
            return built;
        });
    },
};
