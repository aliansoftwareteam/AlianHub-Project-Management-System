const catalog = require('../registry/catalog');
const storeClient = require('../store/client');

exports.browse = async (req, res) => {
    try {
        const { search, category, featured, sort } = req.query;
        const plugins = await catalog.searchPlugins({ search, category, featured: featured === 'true', sort });
        return res.json({ status: true, statusText: 'Registry fetched.', data: plugins });
    } catch (error) {
        return res.status(500).json({ status: false, statusText: error.message });
    }
};

exports.detail = async (req, res) => {
    try {
        const plugin = await catalog.getPluginById(req.params.id);
        if (!plugin) return res.status(404).json({ status: false, statusText: 'Plugin not found in registry.' });
        return res.json({ status: true, statusText: 'Plugin detail fetched.', data: { ...plugin, offered: catalog.isOffered(plugin) } });
    } catch (error) {
        return res.status(500).json({ status: false, statusText: error.message });
    }
};

exports.store = (req, res) => res.json({
    status: true,
    statusText: 'Marketplace store.',
    data: { enabled: storeClient.isEnabled(), developerUrl: storeClient.developerUrl() },
});

exports.publish = async (req, res) => {
    try {
        const entry = await catalog.publishPlugin(req.body);
        return res.json({ status: true, statusText: 'Plugin published.', data: entry });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};
