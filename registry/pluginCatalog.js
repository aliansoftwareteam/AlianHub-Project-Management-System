const { SEED_PLUGINS } = require('./seed');
const { validateManifest } = require('../Modules/Plugins/helpers/manifest');

let catalog = [...SEED_PLUGINS];

function searchPlugins(query = {}) {
    let results = [...catalog];

    if (query.search) {
        const q = query.search.toLowerCase();
        results = results.filter((p) =>
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            (p.tags || []).some((t) => t.includes(q))
        );
    }
    if (query.category) {
        results = results.filter((p) => p.category === query.category);
    }
    if (query.featured) {
        results = results.filter((p) => p.featured);
    }

    return results;
}

function getPluginById(pluginId) {
    return catalog.find((p) => p.pluginId === pluginId) || null;
}

function publishPlugin(manifest) {
    const { valid, errors } = validateManifest(manifest);
    if (!valid) {
        throw Object.assign(new Error(`Invalid manifest: ${errors.join('; ')}`), { statusCode: 400 });
    }

    const existing = catalog.findIndex((p) => p.pluginId === (manifest.pluginId || manifest.id));
    const entry = {
        pluginId: manifest.pluginId || manifest.id,
        name: manifest.name,
        description: manifest.description || '',
        author: manifest.author || '',
        icon: manifest.icon || '',
        category: manifest.category || 'other',
        latestVersion: manifest.version || manifest.latestVersion || '1.0.0',
        minAppVersion: manifest.minAppVersion || '',
        installCount: 0,
        permissions: manifest.permissions || [],
        entryPoints: manifest.entryPoints || {},
        projectToggle: Boolean(manifest.projectToggle),
        featured: Boolean(manifest.featured),
        tags: manifest.tags || [],
        pluginType: manifest.pluginType || 'feature',
        hooks: manifest.hooks || [],
        appUrl: manifest.appUrl || '',
        sidebar: manifest.sidebar || null,
        settingsPanel: manifest.settingsPanel || null,
        widgets: manifest.widgets || [],
    };
    if (existing >= 0) {
        catalog[existing] = { ...catalog[existing], ...entry };
    } else {
        catalog.push(entry);
    }
    return entry;
}

function getCatalog() { return catalog; }

module.exports = { searchPlugins, getPluginById, publishPlugin, getCatalog };
