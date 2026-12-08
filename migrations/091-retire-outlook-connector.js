const store = require('../Config/secrets');
const { recordAudit } = require('../Modules/Audit/recorder');

/* The Outlook connector was removed (tasks 123-125), so its rows can no longer be listed, ended or revoked through
 * Connectors. Microsoft has no per-app revoke endpoint: retiring the tokens here is the revoke, and the person removes
 * the app at account.microsoft.com. Every Outlook row's tokens are retired and the row closed, including a closed row
 * still parked for a revoke retry, and a company's own Outlook OAuth app is retired with its secret. A second run
 * finds nothing to do. */

const ID = '091-retire-outlook-connector';
const PROVIDER = 'outlook';
const ACTOR = Object.freeze({ id: 'system' });

const handlesOf = (row) => [
    ...Object.values(row.handles || {}),
    ...Object.values((row.revokeRetry && row.revokeRetry.handles) || {}),
].filter(Boolean);

async function retireCompany(ctx, companyId) {
    const rows = (await ctx.company(companyId, {
        type: ctx.SCHEMA_TYPE.CONNECTOR_CONNECTIONS,
        data: [{ provider: PROVIDER, $or: [{ deletedStatusKey: { $ne: 1 } }, { revokeRetry: { $exists: true } }] }],
    }, 'find')) || [];
    let secrets = 0;
    for (const row of rows) {
        for (const handle of handlesOf(row)) {
            // eslint-disable-next-line no-await-in-loop
            await store.retire({ companyId, handle, actor: ACTOR });
            secrets += 1;
        }
        const live = row.deletedStatusKey !== 1;
        // eslint-disable-next-line no-await-in-loop
        await ctx.company(companyId, {
            type: ctx.SCHEMA_TYPE.CONNECTOR_CONNECTIONS,
            data: [{ _id: row._id }, {
                $set: { handles: {}, deletedStatusKey: 1, ...(live ? { status: 'revoked', disconnectedAt: new Date(), disconnectedBy: ID } : {}) },
                $unset: { revokeRetry: 1, oauth: 1 },
            }],
        }, 'updateOne');
    }
    const appRows = (await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.CONNECTOR_APPS, data: [{ provider: PROVIDER }] }, 'find')) || [];
    for (const app of appRows) {
        // eslint-disable-next-line no-await-in-loop
        if (app.secretHandle) await store.retire({ companyId, handle: app.secretHandle, actor: ACTOR });
        // eslint-disable-next-line no-await-in-loop
        await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.CONNECTOR_APPS, data: [{ _id: app._id }] }, 'deleteOne');
    }
    if (rows.length || appRows.length) {
        recordAudit(companyId, {
            actorId: ACTOR.id, action: 'connector.revoke', entityType: 'connector', entityId: PROVIDER, entityName: 'Outlook',
            meta: { by: ID, connections: rows.length, apps: appRows.length, secrets: secrets + appRows.filter((a) => a.secretHandle).length },
        });
    }
    return { closed: rows.length, apps: appRows.length };
}

module.exports = {
    id: ID,
    scope: 'company',
    retireCompany,
    async up(ctx) {
        await ctx.forEachCompany(async (companyId) => {
            const done = await retireCompany(ctx, companyId);
            if (done.closed || done.apps) ctx.logger.info(`[migrations] 091 ${companyId}: ${done.closed} Outlook connections closed, ${done.apps} Outlook apps retired`);
            return done;
        });
    },
};
