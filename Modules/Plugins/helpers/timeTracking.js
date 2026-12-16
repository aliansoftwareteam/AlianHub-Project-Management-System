const logger = require('../../../Config/loggerConfig');
const { myCache } = require('../../../Config/config');
const { namedCompanyIds } = require('../../../Config/tenant');
const lifecycle = require('./lifecycle');

const TIME_PLUGIN = 'alianhub-time-tracking';
const OFF_CODE = 'time_tracking_off';
const OFF_MESSAGE = 'Time Tracking is turned off in this workspace. An admin can turn it back on in the Marketplace.';
const AGENTS_OFF_MESSAGE = 'Time Tracking is turned off for agents in this workspace.';
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const TIME_ROUTES = [
    /^\/api\/v[234]\/timetracker(\/|$)/i,
    /^\/api\/v2\/(manualLogtime|deleteManualLogtime)$/i,
    /^\/api\/v1\/timesheet(\/|$)/i,
    /^\/api\/v2\/timesheet-approval(\/|$)/i,
    /^\/api\/v2\/tracker(\/|$)/i,
    /^\/api\/v1\/manageTrackerUserPermission$/i,
];
const TIME_ACTION = /^(timelog|timesheet)\./;

/* A workspace not seeded yet keeps time tracking on, as it had before the plugin existed. */
async function state(companyId) {
    const key = lifecycle.timeTrackingKey(companyId);
    const cached = myCache.get(key);
    if (cached) return cached;
    const plugin = await lifecycle.getPlugin(companyId, TIME_PLUGIN);
    const on = !plugin || plugin.status === 'active';
    const result = { on, agents: on && plugin?.config?.MCP_TOOLS_TIME !== false };
    myCache.set(key, result, 300);
    return result;
}

const isOn = async (companyId) => (await state(companyId)).on;

const offBody = () => ({ status: false, statusText: OFF_MESSAGE, message: OFF_MESSAGE, code: OFF_CODE });

/* Runs before authentication, so it only ever refuses: a company named by anyone is checked, never trusted. */
function gate(req, res, next) {
    if (!TIME_ROUTES.some((pattern) => pattern.test(req.path))) return next();
    const companies = namedCompanyIds(req).filter((id) => OBJECT_ID.test(id));
    if (!companies.length) return next();
    return Promise.all(companies.map(isOn))
        .then((on) => (on.every(Boolean) ? next() : res.status(403).send(offBody())))
        .catch((error) => {
            logger.error(`[time-tracking] gate check failed, letting the request through: ${error.message}`);
            next();
        });
}

async function agentRefusal(companyId, action) {
    if (!TIME_ACTION.test(String(action || ''))) return '';
    const { on, agents } = await state(companyId);
    if (!on) return OFF_MESSAGE;
    return agents ? '' : AGENTS_OFF_MESSAGE;
}

module.exports = { TIME_PLUGIN, OFF_CODE, TIME_ROUTES, state, isOn, gate, agentRefusal };
