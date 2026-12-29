const lifecycle = require('../helpers/lifecycle');
const { callBridge } = require('../helpers/bridgeApi');
const usage = require('../store/usage');
const logger = require('../../../Config/loggerConfig');

exports.call = async (req, res) => {
    const companyId = req.headers['companyid'];
    const { pluginId } = req.params;
    const { method, args } = req.body || {};
    let plugin = null;
    try {
        plugin = await lifecycle.getPlugin(companyId, pluginId);
        if (plugin?.status === 'active') usage.count(pluginId, 'apiCalls');
        const data = await callBridge({ companyId, uid: req.uid, plugin, method, args });
        return res.json({ status: true, statusText: 'Plugin call answered.', data });
    } catch (error) {
        if (plugin?.status === 'active') usage.count(pluginId, 'apiErrors');
        if (!error.statusCode) logger.error(`[plugin-bridge] ${pluginId}.${method} failed: ${error.message}`);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            status: false,
            statusText: statusCode === 500 ? 'The plugin call failed.' : error.message,
            code: error.code || 'failed',
        });
    }
};
