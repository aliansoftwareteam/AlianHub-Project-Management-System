const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { validateManifest, isCompatible } = require('./manifest');
const { myCache } = require('../../../Config/config');
const { getAppVersion } = require('./version');
const socketEmitter = require('../../../event/socketEventEmitter');
const path = require('path');
const fs = require('fs');
const logger = require('../../../Config/loggerConfig');
const { adjustInstallCount } = require('../registry/catalog');

const BUNDLED_DIR = path.join(__dirname, '..', 'bundled');
const CACHE_PREFIX = 'plugins';
const cacheKey = (companyId) => `${CACHE_PREFIX}:${companyId}`;
const clearPluginCache = (companyId) => myCache.del(cacheKey(companyId));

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
    if (cached) return cached;

    const plugins = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ status: { $ne: 'uninstalled' } }],
    }, 'find');

    myCache.set(cacheKey(companyId), plugins || [], 300);
    return plugins || [];
}

async function getPlugin(companyId, pluginId) {
    return MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }],
    }, 'findOne');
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
        status: 'active',
        installedAt: new Date(),
        installedBy: userId,
        config: {},
        bundled: Boolean(manifest.bundled),
        registryMeta: manifest.registryMeta || {},
        minAppVersion: manifest.minAppVersion || '',
        sidebar: manifest.sidebar || null,
        settingsPanel: manifest.settingsPanel || null,
        widgets: manifest.widgets || [],
        hooks: manifest.hooks || [],
        appUrl: manifest.appUrl || '',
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
    const result = { ...plugin.toObject ? plugin.toObject() : plugin, status: 'inactive' };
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
            data: [{ pluginId }, { $set: { status: 'uninstalled' } }],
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

    clearPluginCache(companyId);
    if (plugin.status !== 'uninstalled') await adjustInstallCount(pluginId, -1);
    emitPluginEvent(companyId, { action: 'uninstalled', pluginId });
    return { removed: true };
}

async function updatePluginConfig(companyId, pluginId, config) {
    const plugin = await getPlugin(companyId, pluginId);
    if (!plugin) throw Object.assign(new Error('Plugin not found'), { statusCode: 404 });

    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }, { $set: { config } }],
    }, 'updateOne');

    clearPluginCache(companyId);
    const result = { ...plugin.toObject ? plugin.toObject() : plugin, config };
    emitPluginEvent(companyId, { action: 'config_updated', plugin: result });
    return result;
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
    listPlugins,
    getPlugin,
    countProjectSettings,
    installPlugin,
    activatePlugin,
    deactivatePlugin,
    uninstallPlugin,
    updatePluginConfig,
    clearPluginCache,
    bundledManifests,
    seedBundled,
};
