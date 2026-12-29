const lifecycle = require('../helpers/lifecycle');
const { createPluginApi } = require('../helpers/pluginApi');
const usage = require('../store/usage');
const logger = require('../../../Config/loggerConfig');

const notActive = () => Object.assign(new Error('This plugin is not active.'), { code: 'not_active', statusCode: 404 });

/* The same rules as the bridge: the app must be active and hold the permission; personal data is the caller's. */
const handle = (call, statusText) => async (req, res) => {
    const companyId = req.headers['companyid'];
    const { pluginId } = req.params;
    let counted = false;
    try {
        const plugin = await lifecycle.getPlugin(companyId, pluginId);
        if (!plugin || plugin.status !== 'active') throw notActive();
        counted = true;
        usage.count(pluginId, 'apiCalls');
        const api = createPluginApi(companyId, plugin, { uid: req.uid });
        const data = await call(api, req);
        return res.json({ status: true, statusText, data });
    } catch (error) {
        if (counted) usage.count(pluginId, 'apiErrors');
        if (!error.statusCode) logger.error(`[plugin-data] ${pluginId} ${req.method} failed: ${error.message}`);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            status: false,
            statusText: statusCode === 500 ? 'The plugin data call failed.' : error.message,
            code: error.code || 'failed',
        });
    }
};

const bodyOf = (req) => (req.body && typeof req.body === 'object' ? req.body : {});

exports.list = handle((api, req) => api.listData({ scope: req.query.scope, prefix: req.query.prefix }), 'Plugin data listed.');
exports.get = handle((api, req) => api.getData({ key: req.params.key, scope: req.query.scope }), 'Plugin data fetched.');
exports.set = handle((api, req) => api.setData({ key: req.params.key, value: bodyOf(req).value, scope: bodyOf(req).scope ?? req.query.scope }), 'Plugin data saved.');
exports.remove = handle((api, req) => api.deleteData({ key: req.params.key, scope: req.query.scope }), 'Plugin data deleted.');
