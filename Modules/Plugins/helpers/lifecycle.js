const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { validateManifest, isCompatible, hookSpecOf } = require('./manifest');
const { myCache } = require('../../../Config/config');
const { getAppVersion } = require('./version');
const socketEmitter = require('../../../event/socketEventEmitter');
const path = require('path');
const fs = require('fs');
const logger = require('../../../Config/loggerConfig');
const catalog = require('../registry/catalog');
const { adjustInstallCount } = catalog;
const { mergeConfig, updateOf } = require('./updates');
const { checkConfig, settingsFieldsOf } = require('./settingsFields');
const pluginData = require('./pluginData');
const blocks = require('../store/blocks');

const BUNDLED_DIR = path.join(__dirname, '..', 'bundled');
const CACHE_PREFIX = 'plugins';
const cacheKey = (companyId) => `${CACHE_PREFIX}:${companyId}`;
const clearPluginCache = (companyId) => myCache.del(cacheKey(companyId));
const plain = (row) => (row && typeof row.toObject === 'function' ? row.toObject() : row);
const failure = (message, statusCode, extra = {}) => Object.assign(new Error(message), { statusCode, ...extra });
const refuseBlocked = (pluginId) => {
    if (blocks.isBlocked(pluginId)) throw failure('The marketplace stopped this app.', 409, { code: 'blocked' });
};

/* The parts of a plugin row that come from its manifest, so an update replaces exactly what an install wrote. */
const manifestFields = (manifest) => ({
    name: manifest.name,
    version: manifest.version,
    description: manifest.description || '',
    author: manifest.author || '',
    icon: manifest.icon || '',
    category: manifest.category || 'other',
    pluginType: manifest.pluginType || 'feature',
    permissions: manifest.permissions || [],
    entryPoints: manifest.entryPoints || {},
    projectToggle: Boolean(manifest.projectToggle),
    minAppVersion: manifest.minAppVersion || '',
    sidebar: manifest.sidebar || null,
    settingsPanel: manifest.settingsPanel || null,
    widgets: manifest.widgets || [],
    hooks: hookSpecOf(manifest).events,
    webhookUrl: hookSpecOf(manifest).webhookUrl,
    appUrl: manifest.appUrl || '',
});

function emitPluginEvent(companyId, data) {
    socketEmitter.emit('update', {
        type: 'update',
        module: 'plugins',
        companyId: String(companyId),
        data,
    });
}

async function listPlugins(companyId) {
    const cached = myCache.get(cacheKey(companyId));
    if (cached) return cached.map(blocks.withBlock);

    const plugins = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ status: { $ne: 'uninstalled' } }, { webhookSecret: 0 }],
    }, 'find');

    myCache.set(cacheKey(companyId), plugins || [], 300);
    return (plugins || []).map(blocks.withBlock);
}

async function getPlugin(companyId, pluginId) {
    return blocks.withBlock(await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }, { webhookSecret: 0 }],
    }, 'findOne'));
}

const HOOK_LOG_PROJECT = '_hook_log';

async function countProjectSettings(companyId, pluginId) {
    const count = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGIN_SETTINGS,
        data: [{ pluginId, projectId: { $ne: HOOK_LOG_PROJECT } }],
    }, 'countDocuments');
    return Number(count) || 0;
}

async function installPlugin(companyId, manifest, userId) {
    const { valid, errors } = validateManifest(manifest);
    if (!valid) {
        throw Object.assign(new Error(`Invalid manifest: ${errors.join('; ')}`), { statusCode: 400 });
    }
    refuseBlocked(manifest.id);

    const appVersion = getAppVersion();
    if (!isCompatible(manifest.minAppVersion, appVersion)) {
        throw Object.assign(
            new Error(`Plugin requires AlianHub ${manifest.minAppVersion}+, running ${appVersion}`),
            { statusCode: 400 }
        );
    }

    const existing = await getPlugin(companyId, manifest.id);
    if (existing && existing.status !== 'uninstalled') {
        throw Object.assign(new Error('Plugin already installed'), { statusCode: 409 });
    }
    if (existing && existing.status === 'uninstalled') {
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PLUGINS,
            data: [{ pluginId: manifest.id }, { $set: { status: 'active', installedAt: new Date(), installedBy: userId, version: manifest.version } }],
        }, 'updateOne');
        clearPluginCache(companyId);
        await adjustInstallCount(manifest.id, 1);
        const reinstalled = { ...existing.toObject ? existing.toObject() : existing, status: 'active' };
        emitPluginEvent(companyId, { action: 'installed', plugin: reinstalled });
        return reinstalled;
    }

    const doc = {
        pluginId: manifest.id,
        ...manifestFields(manifest),
        status: 'active',
        installedAt: new Date(),
        installedBy: userId,
        config: mergeConfig({}, manifest.settingsPanel),
        bundled: Boolean(manifest.bundled),
        registryMeta: manifest.registryMeta || {},
    };

    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: doc,
    }, 'save');

    clearPluginCache(companyId);
    await adjustInstallCount(manifest.id, 1);
    emitPluginEvent(companyId, { action: 'installed', plugin: doc });
    return doc;
}

async function activatePlugin(companyId, pluginId) {
    const plugin = await getPlugin(companyId, pluginId);
    if (!plugin) throw Object.assign(new Error('Plugin not found'), { statusCode: 404 });
    if (plugin.status === 'active') return plugin;
    refuseBlocked(pluginId);

    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }, { $set: { status: 'active' } }],
    }, 'updateOne');

    clearPluginCache(companyId);
    const result = { ...plugin.toObject ? plugin.toObject() : plugin, status: 'active' };
    emitPluginEvent(companyId, { action: 'activated', plugin: result });
    return result;
}

async function deactivatePlugin(companyId, pluginId) {
    const plugin = await getPlugin(companyId, pluginId);
    if (!plugin) throw Object.assign(new Error('Plugin not found'), { statusCode: 404 });

    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }, { $set: { status: 'inactive' } }],
    }, 'updateOne');

    clearPluginCache(companyId);
    const result = blocks.withBlock({ ...plain(plugin), status: 'inactive' });
    emitPluginEvent(companyId, { action: 'deactivated', plugin: result });
    return result;
}

async function uninstallPlugin(companyId, pluginId) {
    const plugin = await getPlugin(companyId, pluginId);
    if (!plugin) throw Object.assign(new Error('Plugin not found'), { statusCode: 404 });

    // A bundled plugin's row is kept as uninstalled, or the next seed would install it again.
    if (plugin.bundled || bundledManifests().some((manifest) => manifest.id === pluginId)) {
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PLUGINS,
            data: [{ pluginId }, { $set: { status: 'uninstalled' }, $unset: { webhookSecret: '' } }],
        }, 'updateOne');
    } else {
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PLUGINS,
            data: [{ pluginId }],
        }, 'deleteOne');
    }

    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGIN_SETTINGS,
        data: [{ pluginId }],
    }, 'deleteMany').catch((err) => logger.warn(`Plugin settings cleanup for ${pluginId}: ${err.message}`));
    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGIN_HOOK_LOGS,
        data: [{ pluginId }],
    }, 'deleteMany').catch((err) => logger.warn(`Plugin webhook history cleanup for ${pluginId}: ${err.message}`));
    await pluginData.removeAll(companyId, pluginId).catch((err) => logger.warn(`Plugin data cleanup for ${pluginId}: ${err.message}`));

    clearPluginCache(companyId);
    if (plugin.status !== 'uninstalled') await adjustInstallCount(pluginId, -1);
    emitPluginEvent(companyId, { action: 'uninstalled', pluginId });
    return { removed: true };
}

async function updatePluginConfig(companyId, pluginId, config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw failure('config must be an object.', 400, { code: 'invalid_config' });
    const plugin = await getPlugin(companyId, pluginId);
    if (!plugin) throw Object.assign(new Error('Plugin not found'), { statusCode: 404 });
    const errors = checkConfig(settingsFieldsOf(plugin), config, { patterns: false });
    if (Object.keys(errors).length) throw failure('Some settings are not valid.', 400, { code: 'invalid_config', data: { errors } });

    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }, { $set: { config } }],
    }, 'updateOne');

    clearPluginCache(companyId);
    const result = { ...plugin.toObject ? plugin.toObject() : plugin, config };
    emitPluginEvent(companyId, { action: 'config_updated', plugin: result });
    return result;
}

/* Added permissions must be named in acceptedPermissions, so an update the admin did not see cannot widen access. */
async function updatePlugin(companyId, pluginId, { acceptedPermissions = [] } = {}) {
    const plugin = plain(await getPlugin(companyId, pluginId));
    if (!plugin || plugin.status === 'uninstalled') throw failure('Plugin not found', 404);
    const entry = await catalog.getPluginById(pluginId);
    if (!entry) throw failure('Plugin not found in registry.', 404);
    if (!catalog.isOffered(entry)) throw failure('This app is no longer offered in the Marketplace.', 409, { code: 'not_offered' });

    const manifest = catalog.manifestOf(entry);
    const { valid, errors } = validateManifest(manifest);
    if (!valid) throw failure(`Invalid manifest: ${errors.join('; ')}`, 400);

    const appVersion = getAppVersion();
    const update = updateOf(plugin, entry, appVersion);
    if (!update) throw failure('Plugin is already up to date.', 409, { code: 'up_to_date' });
    if (!update.compatible) {
        throw failure(`Plugin requires AlianHub ${update.minAppVersion}+, running ${appVersion}`, 400, { code: 'incompatible' });
    }
    if (update.addedPermissions.some((permission) => !acceptedPermissions.includes(permission))) {
        throw failure('This update requests additional permissions.', 409, { code: 'permissions_changed', data: { addedPermissions: update.addedPermissions } });
    }

    const changes = {
        ...manifestFields(manifest),
        config: mergeConfig(plugin.config, manifest.settingsPanel),
        previousVersion: plugin.version,
        updatedAt: new Date(),
    };
    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }, { $set: changes }],
    }, 'updateOne');

    clearPluginCache(companyId);
    const result = { ...plugin, ...changes };
    emitPluginEvent(companyId, { action: 'updated', plugin: result });
    return { plugin: result, changelog: update.changelog };
}

/* A registry that cannot be read leaves the list as it is: the update badge is a nicety, the list is not. */
async function withUpdates(plugins) {
    if (!plugins?.length) return plugins || [];
    let entries;
    try {
        entries = await catalog.entriesFor(plugins.map((plugin) => plugin.pluginId));
    } catch (err) {
        logger.warn(`Plugin update check skipped: ${err.message}`);
        return plugins;
    }
    const byId = new Map(entries.map((entry) => [entry.pluginId, entry]));
    const appVersion = getAppVersion();
    return plugins.map((plugin) => {
        const row = plain(plugin);
        const entry = byId.get(row.pluginId);
        return { ...row, update: catalog.isOffered(entry) ? updateOf(row, entry, appVersion) : null };
    });
}

let bundledCache;

function bundledManifests() {
    if (bundledCache) return bundledCache;
    if (!fs.existsSync(BUNDLED_DIR)) {
        bundledCache = [];
        return bundledCache;
    }
    bundledCache = fs.readdirSync(BUNDLED_DIR).filter((file) => file.endsWith('.json')).flatMap((file) => {
        try {
            return [{ ...JSON.parse(fs.readFileSync(path.join(BUNDLED_DIR, file), 'utf-8')), bundled: true }];
        } catch (err) {
            logger.warn(`Bundled plugin ${file} is not valid JSON: ${err.message}`);
            return [];
        }
    });
    return bundledCache;
}

const seeding = new Map();

async function seedCompany(companyId) {
    let failed = false;
    for (const manifest of bundledManifests()) {
        try {
            const existing = await getPlugin(companyId, manifest.id);
            if (existing) continue;
            await installPlugin(companyId, manifest, 'system');
        } catch (err) {
            if (err.statusCode !== 409) failed = true;
            logger.warn(`Failed to seed bundled plugin ${manifest.id}: ${err.message}`);
        }
    }
    if (failed) seeding.delete(companyId);
}

/* Once per company per process; concurrent first lists share one run, and a failed run is tried again next time. */
function seedBundled(companyId) {
    if (!seeding.has(companyId)) seeding.set(companyId, seedCompany(companyId));
    return seeding.get(companyId);
}

module.exports = {
    emitPluginEvent,
    listPlugins,
    getPlugin,
    countProjectSettings,
    installPlugin,
    activatePlugin,
    deactivatePlugin,
    uninstallPlugin,
    updatePluginConfig,
    updatePlugin,
    withUpdates,
    clearPluginCache,
    bundledManifests,
    seedBundled,
};
