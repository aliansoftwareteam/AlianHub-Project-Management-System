const lifecycle = require('../helpers/lifecycle');
const usage = require('../store/usage');
const logger = require('../../../Config/loggerConfig');

const LIMIT = 30;
const WINDOW_MS = 60 * 1000;
const MAX_WINDOWS = 5000;

const windows = new Map();

function admit(key, now = Date.now()) {
    const window = windows.get(key);
    if (window && now - window.start < WINDOW_MS) {
        window.count += 1;
        return window.count <= LIMIT;
    }
    if (windows.size >= MAX_WINDOWS) windows.clear();
    windows.set(key, { start: now, count: 1 });
    return true;
}

/* An app in a loop reports the same error over and over: what is past the limit is answered, not counted. */
exports.report = async (req, res) => {
    const companyId = req.headers['companyid'];
    const { pluginId } = req.params;
    const { message, source } = req.body || {};
    if (typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ status: false, statusText: 'message is required.', code: 'invalid_request' });
    }
    try {
        const plugin = await lifecycle.getPlugin(companyId, pluginId);
        if (!plugin || plugin.status !== 'active') {
            return res.status(404).json({ status: false, statusText: 'This plugin is not active.', code: 'not_active' });
        }
        const counted = admit(`${companyId}:${req.uid}:${pluginId}`) && usage.countError(pluginId, { message, source });
        return res.json({ status: true, statusText: 'Error reported.', data: { counted } });
    } catch (error) {
        logger.error(`[plugin-errors] ${pluginId}: ${error.message}`);
        return res.status(500).json({ status: false, statusText: 'The error could not be reported.', code: 'failed' });
    }
};

exports._reset = () => windows.clear();
