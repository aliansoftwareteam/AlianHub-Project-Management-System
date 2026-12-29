const lifecycle = require('../helpers/lifecycle');
const pluginData = require('../helpers/pluginData');
const catalog = require('../registry/catalog');

/* A registry plugin is installed by id, from the catalog's own manifest; a body manifest stays for bundled and test installs. */
async function manifestToInstall(body) {
    if (body.manifest || !body.pluginId) return body.manifest || body;
    const entry = await catalog.getPluginById(body.pluginId);
    if (!entry) throw Object.assign(new Error('Plugin not found in registry.'), { statusCode: 404 });
    if (!catalog.isOffered(entry)) throw Object.assign(new Error('This app is no longer offered in the Marketplace.'), { statusCode: 409 });
    return catalog.manifestOf(entry);
}

exports.list = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        await lifecycle.seedBundled(companyId);
        const plugins = await lifecycle.withUpdates(await lifecycle.listPlugins(companyId));
        return res.json({ status: true, statusText: 'Plugins fetched.', data: plugins });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};

exports.detail = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const plugin = await lifecycle.getPlugin(companyId, req.params.pluginId);
        if (!plugin) return res.status(404).json({ status: false, statusText: 'Plugin not found.' });
        const [projectSettings, dataItems] = await Promise.all([
            plugin.projectToggle ? lifecycle.countProjectSettings(companyId, req.params.pluginId) : 0,
            pluginData.countAll(companyId, req.params.pluginId),
        ]);
        return res.json({ status: true, statusText: 'Plugin fetched.', data: { ...(plugin.toObject ? plugin.toObject() : plugin), projectSettings, dataItems } });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};

exports.install = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const manifest = await manifestToInstall(req.body || {});
        const plugin = await lifecycle.installPlugin(companyId, manifest, req.uid);
        return res.json({ status: true, statusText: 'Plugin installed.', data: plugin });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};

exports.activate = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const plugin = await lifecycle.activatePlugin(companyId, req.params.pluginId);
        return res.json({ status: true, statusText: 'Plugin activated.', data: plugin });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};

exports.deactivate = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const plugin = await lifecycle.deactivatePlugin(companyId, req.params.pluginId);
        return res.json({ status: true, statusText: 'Plugin deactivated.', data: plugin });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};

exports.uninstall = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const result = await lifecycle.uninstallPlugin(companyId, req.params.pluginId);
        return res.json({ status: true, statusText: 'Plugin uninstalled.', data: result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};

exports.updateConfig = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const plugin = await lifecycle.updatePluginConfig(companyId, req.params.pluginId, req.body?.config ?? {});
        return res.json({ status: true, statusText: 'Plugin config updated.', data: plugin });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message, code: error.code, data: error.data });
    }
};

exports.update = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const accepted = req.body?.acceptedPermissions;
        const acceptedPermissions = Array.isArray(accepted) ? accepted.filter((permission) => typeof permission === 'string') : [];
        const result = await lifecycle.updatePlugin(companyId, req.params.pluginId, { acceptedPermissions });
        return res.json({ status: true, statusText: 'Plugin updated.', data: result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message, code: error.code, data: error.data });
    }
};
