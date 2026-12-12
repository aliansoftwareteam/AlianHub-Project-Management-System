/* Task 116 makes a custom app ask an admin before a member connects it. A member already connected to one when this
 * ships is recorded as approved for it, so the new default does not cut them off (decision 6). The approvals go in the
 * company's `settings` document that Connectors/connectPolicy.js keeps, since a cluster at its collection limit cannot
 * create a new collection. A person who has an answer for the app already is left as they are, so a second run
 * changes nothing. */

const crypto = require('crypto');

const ID = '090-connector-connect-approvals';
const DOC = 'connector_connect_policy';
const CUSTOM = /^custom_[a-f0-9]{24}$/;

async function approveCompany(ctx, companyId) {
    const held = ((await ctx.company(companyId, {
        type: ctx.SCHEMA_TYPE.CONNECTOR_CONNECTIONS,
        data: [{ provider: { $type: 'string' }, deletedStatusKey: { $ne: 1 }, status: { $ne: 'pending' } }],
    }, 'find')) || []).filter((r) => CUSTOM.test(String(r.provider || '')) && r.userId);
    if (!held.length) return { approved: 0 };
    const doc = await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.SETTINGS, data: [{ name: DOC }] }, 'findOne');
    const answered = new Set(((doc && doc.settings) || []).filter((e) => e && e.kind === 'request').map((e) => `${e.userId}:${e.provider}`));
    const fresh = [...new Map(held.map((r) => [`${r.userId}:${r.provider}`, r])).values()].filter((r) => !answered.has(`${r.userId}:${r.provider}`));
    if (!fresh.length) return { approved: 0 };
    const now = new Date();
    const entries = fresh.map((r) => ({
        kind: 'request', id: crypto.randomBytes(12).toString('hex'), userId: String(r.userId), provider: String(r.provider),
        status: 'approved', requestedAt: now, decidedBy: 'migration', decidedAt: now,
    }));
    await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.SETTINGS, data: [{ name: DOC }, { $setOnInsert: { name: DOC, settings: [] } }, { upsert: true }] }, 'updateOne');
    await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.SETTINGS, data: [{ name: DOC }, { $push: { settings: { $each: entries } } }] }, 'updateOne');
    return { approved: entries.length };
}

module.exports = {
    id: ID,
    scope: 'company',
    approveCompany,
    async up(ctx) {
        await ctx.forEachCompany(async (companyId) => {
            const done = await approveCompany(ctx, companyId);
            if (done.approved) ctx.logger.info(`[migrations] 090 ${companyId}: ${done.approved} custom app connections recorded as approved`);
            return done;
        });
    },
};
