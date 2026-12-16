const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const { validateManifest, hookSpecOf } = require('../helpers/manifest');
const { SEED_PLUGINS } = require('./seed');

// The catalog belongs to the instance, not to a company, so it lives in the global database.
const REGISTRY_DB = SCHEMA_TYPE.GOLBAL;

const registry = (data, method) => MongoDbCrudOpration(REGISTRY_DB, { type: SCHEMA_TYPE.PLUGIN_REGISTRY, data }, method);
const plain = (row) => (row && typeof row.toObject === 'function' ? row.toObject() : row);
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const entryOf = (manifest) => ({
    pluginId: manifest.pluginId || manifest.id,
    name: manifest.name,
    description: manifest.description || '',
    author: manifest.author || '',
    authorUrl: manifest.authorUrl || '',
    icon: manifest.icon || '',
    category: manifest.category || 'other',
    pluginType: manifest.pluginType || 'feature',
    latestVersion: manifest.latestVersion || manifest.version || '1.0.0',
    minAppVersion: manifest.minAppVersion || '',
    permissions: manifest.permissions || [],
    entryPoints: manifest.entryPoints || {},
    projectToggle: Boolean(manifest.projectToggle),
    featured: Boolean(manifest.featured),
    tags: manifest.tags || [],
    hooks: hookSpecOf(manifest).events,
    webhookUrl: hookSpecOf(manifest).webhookUrl,
    appUrl: manifest.appUrl || '',
    sidebar: manifest.sidebar || null,
    settingsPanel: manifest.settingsPanel || null,
    widgets: manifest.widgets || [],
    changelog: manifest.changelog || [],
});

/* installCount is only ever moved by installs, so a re-seed or a republish leaves it alone. */
const upsertEntry = (entry) => registry([
    { pluginId: entry.pluginId },
    { $set: entry, $setOnInsert: { installCount: 0 } },
    { upsert: true },
], 'updateOne');

let seeding = null;

function ensureSeeded() {
    if (!seeding) {
        seeding = Promise.all(SEED_PLUGINS.map((seed) => upsertEntry(entryOf(seed)))).catch((error) => {
            seeding = null;
            throw error;
        });
    }
    return seeding;
}

async function searchPlugins(query = {}) {
    await ensureSeeded();
    const filter = {};
    if (query.search) {
        const pattern = { $regex: escapeRegex(query.search), $options: 'i' };
        filter.$or = [{ name: pattern }, { description: pattern }, { tags: pattern }];
    }
    if (query.category) filter.category = { $eq: String(query.category) };
    if (query.featured) filter.featured = { $eq: true };
    const rows = await registry([filter, null, { sort: { featured: -1, name: 1 } }], 'find');
    return (rows || []).map(plain);
}

async function getPluginById(pluginId) {
    await ensureSeeded();
    return plain(await registry([{ pluginId: { $eq: String(pluginId) } }], 'findOne')) || null;
}

async function entriesFor(pluginIds) {
    await ensureSeeded();
    const rows = await registry([{ pluginId: { $in: pluginIds.map(String) } }], 'find');
    return (rows || []).map(plain);
}

async function publishPlugin(manifest) {
    const { valid, errors } = validateManifest(manifest);
    if (!valid) {
        throw Object.assign(new Error(`Invalid manifest: ${errors.join('; ')}`), { statusCode: 400 });
    }
    await ensureSeeded();
    const entry = entryOf(manifest);
    await upsertEntry(entry);
    return getPluginById(entry.pluginId);
}

/* A count that cannot be written must not fail the install or uninstall that moved it. */
async function adjustInstallCount(pluginId, delta) {
    try {
        await ensureSeeded();
        const filter = delta < 0 ? { pluginId, installCount: { $gt: 0 } } : { pluginId };
        await registry([filter, { $inc: { installCount: delta } }], 'updateOne');
    } catch (error) {
        logger.warn(`Install count of ${pluginId} not updated: ${error.message}`);
    }
}

function manifestOf(entry) {
    return {
        id: entry.pluginId,
        name: entry.name,
        version: entry.latestVersion,
        description: entry.description,
        author: entry.author,
        icon: entry.icon,
        category: entry.category,
        pluginType: entry.pluginType || 'feature',
        permissions: entry.permissions || [],
        entryPoints: entry.entryPoints || {},
        projectToggle: Boolean(entry.projectToggle),
        minAppVersion: entry.minAppVersion || '',
        sidebar: entry.sidebar || null,
        settingsPanel: entry.settingsPanel || null,
        widgets: entry.widgets || [],
        hooks: { events: entry.hooks || [], webhookUrl: entry.webhookUrl || '' },
        appUrl: entry.appUrl || '',
        changelog: entry.changelog || [],
    };
}

module.exports = { searchPlugins, getPluginById, entriesFor, publishPlugin, adjustInstallCount, manifestOf, ensureSeeded };
