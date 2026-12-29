const mongoose = require('mongoose');
const { ulid } = require('ulid');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const domainEventBus = require('../../../event/domainEventBus');
const logger = require('../../../Config/loggerConfig');
const secretField = require('../../../utils/secretField');
const { safeFetch } = require('../../Agents/engine/safeFetch');
const { webhookAllowlist } = require('../../Webhooks/helpers/privateHostAllowlist');
const { signPayload, generateSecret } = require('../../Webhooks/helpers/webhookRules');
const lifecycle = require('./lifecycle');
const usage = require('../store/usage');

const LOG_PREFIX = '[plugin-hooks]';
const RETRY_DELAYS_MS = [1000, 5000, 30000];
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const DELIVERY_TIMEOUT_MS = 8000;
const RESPONSE_CAP_BYTES = 64 * 1024;
const RATE_LIMIT = 100;
const RATE_WINDOW_MS = 60 * 1000;
const HISTORY_LIMIT = 50;
const TEST_EVENT = 'plugin.test';
const OBJECT_ID = /^[a-f0-9]{24}$/i;

/* A hook carries a workspace's data out to the plugin's server, so the plugin must hold the read scope for it. */
const SCOPE_FOR = { task: 'tasks:read', comment: 'comments:read', project: 'projects:read', page: 'projects:read' };

let listening = false;
const windows = new Map();

const familyOf = (eventType) => String(eventType || '').split('.')[0];
const mayReceive = (plugin, eventType) => {
    const scope = SCOPE_FOR[familyOf(eventType)];
    return Boolean(scope) && (plugin.permissions || []).includes(scope);
};

function admit(companyId, pluginId, now = Date.now()) {
    const key = `${companyId}:${pluginId}`;
    const window = windows.get(key);
    if (!window || now - window.start >= RATE_WINDOW_MS) {
        windows.set(key, { start: now, count: 1, warned: false });
        return true;
    }
    window.count += 1;
    if (window.count <= RATE_LIMIT) return true;
    if (!window.warned) {
        window.warned = true;
        logger.warn(`${LOG_PREFIX} ${pluginId} in ${companyId} passed ${RATE_LIMIT} deliveries a minute; the rest of this minute is dropped`);
    }
    return false;
}

async function subscribersOf(companyId, eventType) {
    const plugins = await lifecycle.listPlugins(companyId);
    return (plugins || []).filter((plugin) => plugin.status === 'active'
        && plugin.webhookUrl
        && (plugin.hooks || []).includes(eventType)
        && mayReceive(plugin, eventType));
}

/* Like a webhook no one made, a plugin carries every task but one in a personal list, and no conversation. */
async function isPrivateToSomeone(companyId, envelope) {
    const projectId = envelope.scope && envelope.scope.projectId;
    if (OBJECT_ID.test(String(projectId || ''))) {
        const project = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PROJECTS,
            data: [{ _id: new mongoose.Types.ObjectId(String(projectId)) }, { isPersonal: 1 }],
        }, 'findOne');
        if (project && project.isPersonal === true) return true;
    }
    if (envelope.entity && envelope.entity.kind === 'task' && OBJECT_ID.test(String(envelope.entity.id || ''))) {
        const task = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [{ _id: new mongoose.Types.ObjectId(String(envelope.entity.id)) }, { mainChat: 1 }],
        }, 'findOne');
        if (task && task.mainChat === true) return true;
    }
    return false;
}

const bodyOf = (companyId, pluginId, envelope) => ({
    deliveryId: ulid(),
    event: envelope.type,
    occurredAt: envelope.occurredAt || new Date().toISOString(),
    pluginId,
    companyId: String(companyId),
    actor: envelope.actor || null,
    entity: envelope.entity || null,
    scope: envelope.scope || null,
    data: envelope.data || {},
    changedFields: envelope.changedFields || [],
    previous: envelope.previous || null,
});

/* Made on the first delivery or reveal, so an installation made before hooks existed gets one too; the
 * conditional write keeps two racing deliveries from signing with different secrets. */
async function signingSecret(companyId, pluginId) {
    const read = () => MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ pluginId }, { webhookSecret: 1 }],
    }, 'findOne');
    let row = await read();
    if (!row) return null;
    if (!row.webhookSecret) {
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PLUGINS,
            data: [{ pluginId, webhookSecret: { $in: [null, ''] } }, { $set: { webhookSecret: secretField.encrypt(generateSecret()) } }],
        }, 'updateOne');
        row = await read();
    }
    return row && row.webhookSecret ? secretField.decrypt(row.webhookSecret) : null;
}

async function logAttempt(companyId, entry) {
    await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PLUGIN_HOOK_LOGS, data: entry }, 'save')
        .catch((error) => logger.warn(`${LOG_PREFIX} could not log a delivery for ${entry.pluginId}: ${error.message}`));
}

const retriable = (outcome) => outcome.statusCode === undefined || outcome.statusCode >= 500 || outcome.statusCode === 429;

async function deliver(companyId, plugin, body, { attempt = 1, retry = true } = {}) {
    const startedAt = Date.now();
    const base = { pluginId: plugin.pluginId, deliveryId: body.deliveryId, event: body.event, attempt };
    const secret = await signingSecret(companyId, plugin.pluginId);
    if (!secret) {
        const outcome = { success: false, error: 'The signing secret is unavailable, so the delivery was not sent.' };
        await logAttempt(companyId, { ...base, ...outcome, durationMs: Date.now() - startedAt });
        return outcome;
    }
    const bodyString = JSON.stringify(body);
    let outcome;
    try {
        const response = await safeFetch(plugin.webhookUrl, {
            allowlist: webhookAllowlist(),
            method: 'post',
            data: bodyString,
            timeoutMs: DELIVERY_TIMEOUT_MS,
            maxBytes: RESPONSE_CAP_BYTES,
            maxRedirects: 0,
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'AlianHub-Plugins/1.0',
                'X-AlianHub-Event': body.event,
                'X-AlianHub-Plugin': plugin.pluginId,
                'X-AlianHub-Delivery': body.deliveryId,
                'X-AlianHub-Delivery-Attempt': String(attempt),
                'X-AlianHub-Signature': signPayload(secret, bodyString),
            },
        });
        outcome = { success: response.status >= 200 && response.status < 300, statusCode: response.status };
    } catch (error) {
        outcome = { success: false, error: String((error && error.message) || error).slice(0, 300) };
    }
    await logAttempt(companyId, { ...base, ...outcome, durationMs: Date.now() - startedAt });
    const again = !outcome.success && retry && attempt < MAX_ATTEMPTS && retriable(outcome);
    if (!again && body.event !== TEST_EVENT) usage.count(plugin.pluginId, outcome.success ? 'hookDelivered' : 'hookFailed');
    if (again) {
        const timer = setTimeout(() => {
            deliver(companyId, plugin, body, { attempt: attempt + 1 })
                .catch((error) => logger.warn(`${LOG_PREFIX} retry for ${plugin.pluginId} failed: ${error.message}`));
        }, RETRY_DELAYS_MS[attempt - 1]);
        if (timer.unref) timer.unref();
    }
    return outcome;
}

async function dispatchToPlugins(envelope) {
    const { companyId, type } = envelope || {};
    if (!companyId || !type) return;
    try {
        const subscribers = await subscribersOf(companyId, type);
        if (!subscribers.length || await isPrivateToSomeone(companyId, envelope)) return;
        await Promise.all(subscribers
            .filter((plugin) => admit(companyId, plugin.pluginId))
            .map((plugin) => deliver(companyId, plugin, bodyOf(companyId, plugin.pluginId, envelope))));
    } catch (error) {
        logger.warn(`${LOG_PREFIX} dispatch failed for ${type}: ${error.message}`);
    }
}

const failure = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });

async function hookedPlugin(companyId, pluginId) {
    const plugin = await lifecycle.getPlugin(companyId, pluginId);
    if (!plugin || plugin.status === 'uninstalled') throw failure('Plugin not found', 404, 'not_found');
    return plugin;
}

async function history(companyId, pluginId) {
    const plugin = await hookedPlugin(companyId, pluginId);
    const deliveries = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGIN_HOOK_LOGS,
        data: [{ pluginId }, { _id: 0, deliveryId: 1, event: 1, attempt: 1, success: 1, statusCode: 1, durationMs: 1, error: 1, createdAt: 1 }, { sort: { createdAt: -1 }, limit: HISTORY_LIMIT }],
    }, 'find');
    return { webhookUrl: plugin.webhookUrl || '', events: plugin.hooks || [], deliveries: deliveries || [] };
}

async function sendTest(companyId, pluginId, uid) {
    const plugin = await hookedPlugin(companyId, pluginId);
    if (!plugin.webhookUrl) throw failure('This plugin has no webhook URL', 400, 'no_webhook');
    if (plugin.status === 'blocked') throw failure('The marketplace stopped this app.', 409, 'blocked');
    const body = bodyOf(companyId, pluginId, {
        type: TEST_EVENT,
        actor: { userId: uid ? String(uid) : null, kind: 'user' },
        data: { message: 'A test delivery from AlianHub.' },
    });
    const outcome = await deliver(companyId, plugin, body, { retry: false });
    return { deliveryId: body.deliveryId, ...outcome };
}

async function revealSecret(companyId, pluginId) {
    const plugin = await hookedPlugin(companyId, pluginId);
    if (!plugin.webhookUrl) throw failure('This plugin has no webhook URL', 400, 'no_webhook');
    const secret = await signingSecret(companyId, pluginId);
    if (!secret) throw failure('The signing secret is unavailable', 409, 'secret_unavailable');
    return { secret };
}

function start() {
    if (listening) return;
    listening = true;
    domainEventBus.bus.on('domain.event', dispatchToPlugins);
    logger.info(`${LOG_PREFIX} delivering plugin webhooks`);
}

module.exports = {
    start,
    dispatchToPlugins,
    deliver,
    history,
    sendTest,
    revealSecret,
    signingSecret,
    RETRY_DELAYS_MS,
    RATE_LIMIT,
    TEST_EVENT,
    _resetRateLimits: () => windows.clear(),
};
