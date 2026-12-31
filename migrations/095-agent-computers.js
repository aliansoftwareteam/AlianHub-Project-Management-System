/* Builds in every tenant the agent_computers indexes before the first PC registers: the unique owner + install id
 * that keeps one record per installed app, which a racing second registration relies on. createIndexes, not
 * syncIndexes, which would drop any index the schema does not declare. */

const ID = '095-agent-computers';

async function indexCompany(ctx, companyId) {
    const type = ctx.SCHEMA_TYPE.AGENT_COMPUTERS;
    await ctx.company(companyId, { type, data: [] }, 'createIndexes');
    const indexes = await ctx.company(companyId, { type, data: [] }, 'listIndexes') || [];
    const byInstall = indexes.find((index) => index && index.unique && index.key && index.key.ownerId === 1 && index.key.installId === 1);
    if (!byInstall) throw new Error('agent_computers unique owner and install index missing after createIndexes');
    return { installIndex: byInstall.name };
}

module.exports = {
    id: ID,
    scope: 'company',
    indexCompany,
    async up(ctx) {
        await ctx.forEachCompany(async (companyId) => {
            const names = await indexCompany(ctx, companyId);
            ctx.logger.info(`[migrations] 095 ${companyId}: ${JSON.stringify(names)}`);
            return names;
        });
    },
};
