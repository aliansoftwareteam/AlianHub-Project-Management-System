const { SEED_PLUGINS } = require('./seed');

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
    const existing = catalog.findIndex((p) => p.pluginId === manifest.pluginId);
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
