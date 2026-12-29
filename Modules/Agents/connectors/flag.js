const LOG = '[connectors]';
const ENV_KEY = 'CONNECTORS';
const KNOWN = Object.freeze(['slack']);
const EXPLICIT_OFF = ['off', 'false', '0', 'no', 'none'];

const PROBLEM = Object.freeze({
    secrets_store_off: 'SECRETS_STORE is off',
    secrets_key_invalid: 'SECRETS_KEY is missing or shorter than 32 characters',
    taint_routing_off: 'AGENT_TAINT_ROUTING is off',
});

const STARTED = Object.freeze({
    slack: 'each person connects their own Slack account, its tokens are kept in the secrets store and every message it sends needs that person\'s approval',
});

const named = () => {
    const env = process.env.CONNECTORS;
    if (env === undefined) return require('../../Connectors/registry').list().map((d) => d.id);
    const raw = String(env).trim().toLowerCase();
    if (!raw || EXPLICIT_OFF.includes(raw)) return [];
    return [...new Set(raw.split(/[\s,]+/).filter(Boolean))];
};

const requested = () => named().filter((name) => KNOWN.includes(name));

// Read by name here so the env doc lists them; apps.instanceApp reads every provider's instance app by a built name.
const INSTANCE_APP = Object.freeze({
    slack: () => [process.env.CONNECTOR_SLACK_CLIENT_ID, process.env.CONNECTOR_SLACK_CLIENT_SECRET],
    google: () => [process.env.CONNECTOR_GOOGLE_CLIENT_ID, process.env.CONNECTOR_GOOGLE_CLIENT_SECRET],
    dropbox: () => [process.env.CONNECTOR_DROPBOX_CLIENT_ID, process.env.CONNECTOR_DROPBOX_CLIENT_SECRET],
    gmail: () => [process.env.CONNECTOR_GMAIL_CLIENT_ID, process.env.CONNECTOR_GMAIL_CLIENT_SECRET],
    googledocs: () => [process.env.CONNECTOR_GOOGLEDOCS_CLIENT_ID, process.env.CONNECTOR_GOOGLEDOCS_CLIENT_SECRET],
    googlesheets: () => [process.env.CONNECTOR_GOOGLESHEETS_CLIENT_ID, process.env.CONNECTOR_GOOGLESHEETS_CLIENT_SECRET],
    googleslides: () => [process.env.CONNECTOR_GOOGLESLIDES_CLIENT_ID, process.env.CONNECTOR_GOOGLESLIDES_CLIENT_SECRET],
    googletasks: () => [process.env.CONNECTOR_GOOGLETASKS_CLIENT_ID, process.env.CONNECTOR_GOOGLETASKS_CLIENT_SECRET],
    vercel: () => [process.env.CONNECTOR_VERCEL_CLIENT_ID, process.env.CONNECTOR_VERCEL_CLIENT_SECRET],
});
const APP_NAME = Object.freeze({
    slack: 'Slack app', google: 'Google app', dropbox: 'Dropbox app',
    gmail: 'Google Cloud OAuth client', googledocs: 'Google Cloud OAuth client', googlesheets: 'Google Cloud OAuth client',
    googleslides: 'Google Cloud OAuth client', googletasks: 'Google Cloud OAuth client', vercel: 'Vercel app',
});
const selfRegisters = (name) => require('../../Connectors/registry').signsUpItself(name);
const lacksInstanceApp = (name) => !INSTANCE_APP[name]().every((value) => String(value || '').trim())
    && !require('../../Connectors/hostedSignIn').offers(name);

/* A connector holds a token and sends outside the workspace, so it runs only where tokens are kept by handle
 * and a run that read outside content is routed to approval. Required lazily: the registry loads this file. */
const problems = () => {
    const store = require('../../../Config/secrets').storeConfig();
    const codes = [];
    if (!store.requested) codes.push('secrets_store_off');
    else if (!store.keyValid) codes.push('secrets_key_invalid');
    if (!require('../taint').enabled()) codes.push('taint_routing_off');
    return codes.map((code) => ({ code, text: PROBLEM[code] }));
};

const status = (name) => {
    const asked = requested().includes(String(name));
    const found = asked ? problems() : [];
    return { requested: asked, on: asked && !found.length, problems: found };
};

const logBootState = () => {
    const logger = require('../../../Config/loggerConfig');
    const names = named();
    if (!names.length) { logger.info(`${LOG} connectors off (${ENV_KEY} is off or empty)`); return; }
    const isDefault = process.env.CONNECTORS === undefined;
    if (isDefault) {
        logger.info(`${LOG} all ${names.length} connectors on by default (${ENV_KEY} not set; set ${ENV_KEY}=off to disable)`);
    } else {
        const providers = require('../../Connectors/registry').list().map((definition) => definition.id);
        const known = [...new Set([...KNOWN, ...providers])];
        const unknown = names.filter((name) => !known.includes(name));
        if (unknown.length) logger.error(`${LOG} ${ENV_KEY} names ${unknown.join(', ')}, which this server does not have; known connectors: ${known.join(', ')}`);
        requested().forEach((name) => {
            const state = status(name);
            if (state.on) logger.info(`${LOG} ${name} connector on: ${STARTED[name]}`);
            else logger.error(`${LOG} ${ENV_KEY} names ${name} but it stays off: ${state.problems.map((p) => p.text).join('; ')}`);
        });
    }
    Object.keys(INSTANCE_APP).forEach((name) => {
        const on = KNOWN.includes(name) ? status(name).on : names.includes(name);
        if (!on || !lacksInstanceApp(name) || selfRegisters(name)) return;
        const prefix = `CONNECTOR_${name.toUpperCase()}_CLIENT_`;
        logger.info(`${LOG} ${name} has no instance app (${prefix}ID and ${prefix}SECRET), so only a workspace that set its own ${APP_NAME[name]} can connect it`);
    });
};

module.exports = { ENV_KEY, KNOWN, PROBLEM, named, requested, status, logBootState };
