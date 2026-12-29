const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');

const REFRESH_MS = 60 * 1000;

let blocked = new Map();
let timer = null;

/* Held in memory because every app call asks; each server process reads it again every minute. */
async function refresh() {
    const rows = await MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, {
        type: SCHEMA_TYPE.PLUGIN_REGISTRY,
        data: [{ blocked: { $ne: null } }, { pluginId: 1, blocked: 1 }],
    }, 'find');
    blocked = new Map((rows || []).filter((row) => row.blocked).map((row) => [row.pluginId, String(row.blocked.reason || '')]));
}

const isBlocked = (pluginId) => blocked.has(pluginId);

/* A blocked app reads as `blocked`, never `active`, so everything that asks for an active app refuses it. */
function withBlock(row) {
    if (!row || row.status === 'uninstalled' || !blocked.has(row.pluginId)) return row;
    const plain = typeof row.toObject === 'function' ? row.toObject() : row;
    return { ...plain, status: 'blocked', blockedReason: blocked.get(row.pluginId) };
}

function start() {
    if (timer) return;
    const run = () => refresh().catch((error) => logger.warn(`[marketplace] block list not read: ${error.message}`));
    run();
    timer = setInterval(run, REFRESH_MS);
    if (timer.unref) timer.unref();
}

module.exports = { refresh, isBlocked, withBlock, start };
