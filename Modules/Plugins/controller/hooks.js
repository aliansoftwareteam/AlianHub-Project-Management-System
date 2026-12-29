const pluginHooks = require('../helpers/pluginHooks');
const logger = require('../../../Config/loggerConfig');

const answer = (action, statusText) => async (req, res) => {
    const companyId = req.headers['companyid'];
    const { pluginId } = req.params;
    try {
        const data = await action(companyId, pluginId, req.uid);
        return res.json({ status: true, statusText, data });
    } catch (error) {
        if (!error.statusCode) logger.error(`[plugin-hooks] ${pluginId}: ${error.message}`);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            status: false,
            statusText: statusCode === 500 ? 'The webhook request failed.' : error.message,
            code: error.code || 'failed',
        });
    }
};

exports.history = answer(pluginHooks.history, 'Webhook history.');
exports.test = answer(pluginHooks.sendTest, 'Test delivery sent.');
exports.secret = answer(pluginHooks.revealSecret, 'Webhook signing secret.');
