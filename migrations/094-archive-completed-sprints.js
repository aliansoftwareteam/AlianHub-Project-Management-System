/* Task 131: completing a sprint archives its list since this release. This archives the sprints that were
 * completed before it, and leaves their tasks alone, as completing one does (Modules/Sprints/scrum.js).
 * No verify(): a completed sprint may be restored to the project tree afterwards. */

const ID = '094-archive-completed-sprints';

const LIVE = 0;
const ARCHIVED = 2;
const COMPLETED = { isScrum: true, state: 'closed', deletedStatusKey: { $in: [LIVE, null] }, mainChat: { $ne: true } };

module.exports = {
    id: ID,
    scope: 'company',
    async up(ctx) {
        await ctx.forEachCompany(async (companyId) => {
            const done = await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.SPRINTS, data: [COMPLETED, { $set: { deletedStatusKey: ARCHIVED } }] }, 'updateMany');
            const counts = { archived: Number(done?.modifiedCount) || 0 };
            ctx.logger.info(`[migrations] 094 ${companyId}: ${JSON.stringify(counts)}`);
            return counts;
        });
    },
};
