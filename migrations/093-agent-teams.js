/* Builds in every tenant the agent_teams indexes before the first team is saved: a person's teams in the order they
 * were made, and the teams an agent leads or helps in, which every job for a computer agent asks. createIndexes, not
 * syncIndexes, which would drop any index the schema does not declare. */

const ID = '093-agent-teams';

const hasIndex = (indexes, key) => indexes.some((index) => index && index.key && Object.keys(key).every((field) => index.key[field] === key[field]));

async function indexCompany(ctx, companyId) {
    const type = ctx.SCHEMA_TYPE.AGENT_TEAMS;
    await ctx.company(companyId, { type, data: [] }, 'createIndexes');
    const indexes = await ctx.company(companyId, { type, data: [] }, 'listIndexes') || [];
    const missing = [{ ownerId: 1, deletedAt: 1 }, { leadId: 1, deletedAt: 1 }, { helperIds: 1, deletedAt: 1 }].filter((key) => !hasIndex(indexes, key));
    if (missing.length) throw new Error(`agent_teams indexes missing after createIndexes: ${missing.map((key) => Object.keys(key).join('+')).join(', ')}`);
    return { indexes: indexes.map((index) => index.name) };
}

module.exports = {
    id: ID,
    scope: 'company',
    indexCompany,
    async up(ctx) {
        await ctx.forEachCompany(async (companyId) => {
            const names = await indexCompany(ctx, companyId);
            ctx.logger.info(`[migrations] 093 ${companyId}: ${JSON.stringify(names)}`);
            return names;
        });
    },
};
