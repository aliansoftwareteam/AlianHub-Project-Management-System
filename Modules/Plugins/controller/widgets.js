const lifecycle = require('../helpers/lifecycle');
const { widgetData } = require('../helpers/widgets');
const { signingSecret } = require('../helpers/pluginHooks');
const logger = require('../../../Config/loggerConfig');

exports.data = async (req, res) => {
    const companyId = req.headers['companyid'];
    const { pluginId, key } = req.params;
    try {
        const plugin = await lifecycle.getPlugin(companyId, pluginId);
        const data = await widgetData({ companyId, plugin, key, signingSecret });
        return res.json({ status: true, statusText: 'Widget data.', data });
    } catch (error) {
        if (!error.statusCode) logger.error(`[plugin-widgets] ${pluginId}/${key}: ${error.message}`);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            status: false,
            statusText: statusCode === 500 ? 'The widget could not be loaded.' : error.message,
            code: error.code || 'failed',
        });
    }
};
