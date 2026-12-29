/* Task 131: builds in every workspace the task index the planning screen reads a list by,
 * which utils/mongo-handler/createSchema.js declares for a workspace made afterwards. createIndexes
 * builds only what is missing, so a second run changes nothing; it is not syncIndexes, which would
 * drop any index the schema does not declare.
 * No verify(): `migrate verify` has to pass on a database this has not reached and on a workspace
 * made after it ran. */

const ID = '093-task-plan-index';

const BY_PLAN = { sprintId: 1, planIndex: 1 };

async function indexCompany(ctx, companyId) {
    await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.TASKS, data: [] }, 'createIndexes');
    return { indexes: 1 };
}

module.exports = {
    id: ID,
    scope: 'company',
    BY_PLAN,
    indexCompany,
    async up(ctx) {
        await ctx.forEachCompany(async (companyId) => {
            const built = await indexCompany(ctx, companyId);
            ctx.logger.info(`[migrations] 093 ${companyId}: ${JSON.stringify(built)}`);
            return built;
        });
    },
};
