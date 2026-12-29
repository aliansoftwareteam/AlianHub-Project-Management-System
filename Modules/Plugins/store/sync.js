const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const { validateManifest } = require('../helpers/manifest');
const { getAppVersion } = require('../helpers/version');
const lifecycle = require('../helpers/lifecycle');
const catalog = require('../registry/catalog');
const client = require('./client');
const blocks = require('./blocks');
const { forEachCompany } = require('./companies');

const OFFICIAL_PREFIX = 'alianhub-';
const MAX_REASON = 500;

const registry = (data, method) => MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.PLUGIN_REGISTRY, data }, method);
const wholeNumber = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
const textOf = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function ratingOf(rating) {
    const count = wholeNumber(rating && rating.count);
    const average = Number(rating && rating.average);
    return count && average >= 1 && average <= 5 ? { average, count } : null;
}

const isHttps = (value) => {
    try { return new URL(value).protocol === 'https:'; } catch { return false; }
};

const addressesOf = (entry) => [
    entry.appUrl,
    entry.webhookUrl,
    entry.entryPoints?.taskPanel?.url,
    ...entry.widgets.flatMap((widget) => [widget?.dataUrl, widget?.url]),
    ...entry.screenshots.map((shot) => shot.url),
].filter(Boolean);

/* The store is checked like any other sender: its manifest passes this server's own rules, it may not take an
 * official name, and it may not point at this server or this network. A store on this machine may, for development. */
function entryFromStore(app) {
    const manifest = app && app.manifest;
    if (!manifest || typeof manifest !== 'object' || manifest.id !== app.pluginId) return null;
    if (!validateManifest(manifest).valid || manifest.id.startsWith(OFFICIAL_PREFIX)) return null;
    const developer = { name: textOf(app.developer?.name, 100), website: isHttps(app.developer?.website) ? app.developer.website : '' };
    const entry = {
        ...catalog.entryOf({ ...manifest, pluginId: manifest.id, latestVersion: manifest.version, featured: app.featured === true }),
        author: developer.name || textOf(manifest.author, 100),
        authorUrl: developer.website,
        source: 'store',
        available: true,
        blocked: null,
        developer,
        rating: ratingOf(app.rating),
        storeInstalls: wholeNumber(app.activeInstalls),
    };
    if (isHttps(client.baseUrl()) && !addressesOf(entry).every(isHttps)) return null;
    return entry;
}

async function write({ apps, official, blocked }) {
    const known = await registry([{}, { pluginId: 1, source: 1, blocked: 1 }], 'find') || [];
    const ownHere = new Set(known.filter((row) => row.source !== 'store').map((row) => row.pluginId));
    const entries = apps.map(entryFromStore).filter((entry) => entry && !ownHere.has(entry.pluginId));
    const blockedNow = (Array.isArray(blocked) ? blocked : []).filter((item) => item && typeof item.pluginId === 'string');
    const blockedIds = new Set(blockedNow.map((item) => item.pluginId));
    const offered = entries.filter((entry) => !blockedIds.has(entry.pluginId));

    const operations = [
        ...offered.map((entry) => ({ updateOne: { filter: { pluginId: entry.pluginId, source: 'store' }, update: { $set: entry, $setOnInsert: { installCount: 0 } }, upsert: true } })),
        ...(Array.isArray(official) ? official : []).filter((item) => item && typeof item.pluginId === 'string').map((item) => ({
            updateOne: { filter: { pluginId: item.pluginId, source: 'seed' }, update: { $set: { rating: ratingOf(item.rating), storeInstalls: wholeNumber(item.activeInstalls) } } },
        })),
        ...blockedNow.map((item) => ({
            updateOne: {
                filter: { pluginId: item.pluginId, source: 'store' },
                update: { $set: { available: false, blocked: { reason: textOf(item.reason, MAX_REASON), at: textOf(item.blockedAt, 40) } } },
            },
        })),
    ];
    if (operations.length) await registry([operations, { ordered: false }], 'bulkWrite');
    await registry([{ source: 'store', available: { $ne: false }, pluginId: { $nin: offered.map((entry) => entry.pluginId) } }, { $set: { available: false } }], 'updateMany');
    await registry([{ source: 'store', blocked: { $ne: null }, pluginId: { $nin: [...blockedIds] } }, { $set: { blocked: null } }], 'updateMany');

    const wasBlocked = new Set(known.filter((row) => row.blocked).map((row) => row.pluginId));
    const fromStore = known.filter((row) => row.source === 'store').map((row) => row.pluginId);
    return {
        offered: offered.length,
        refused: apps.length - entries.length,
        changed: fromStore.filter((pluginId) => wasBlocked.has(pluginId) !== blockedIds.has(pluginId)),
    };
}

/* A blocked app must leave the screens that are already open, so each company that has it reads its list again. */
const tellCompanies = (pluginIds) => forEachCompany('announcing a block', async (companyId) => {
    const rows = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PLUGINS, data: [{ pluginId: { $in: pluginIds } }, { pluginId: 1 }] }, 'find');
    (rows || []).forEach(({ pluginId }) => lifecycle.emitPluginEvent(companyId, { action: 'block_changed', pluginId }));
});

async function syncCatalog() {
    if (!client.isEnabled()) return { skipped: true };
    await catalog.ensureSeeded();
    const state = await client.readState();
    // A newer server may accept a manifest the older one refused, so its first sync reads everything again.
    const readBefore = state.etag && state.etagFor === `${getAppVersion()} ${client.baseUrl()}`;
    const answer = await client.get('/catalog', readBefore ? { 'If-None-Match': state.etag } : {});
    if (answer.status === 304) {
        await client.writeState({ syncedAt: new Date() });
        return { unchanged: true };
    }
    if (!answer.data || !Array.isArray(answer.data.apps)) throw new Error('The marketplace sent no app list');
    const result = await write(answer.data);
    await blocks.refresh();
    if (result.changed.length) await tellCompanies(result.changed);
    await client.writeState({ etag: String(answer.headers?.etag || ''), etagFor: `${getAppVersion()} ${client.baseUrl()}`, syncedAt: new Date() });
    if (result.refused) logger.warn(`[marketplace] ${result.refused} app(s) from the store were not taken: this server's rules refuse them or it has its own app by that name`);
    return result;
}

module.exports = { syncCatalog, entryFromStore };
