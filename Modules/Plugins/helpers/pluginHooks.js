const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const domainEventBus = require('../../../event/domainEventBus');
const logger = require('../../../Config/loggerConfig');

const LOG_PREFIX = '[plugin-hooks]';

let listening = false;

async function getHookSubscribers(companyId, eventType) {
    const plugins = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGINS,
        data: [{ status: 'active', hooks: eventType }],
    }, 'find');
    return plugins || [];
}

async function dispatchToPlugins(envelope) {
    const { companyId, type } = envelope;
    if (!companyId || !type) return;

    try {
        const subscribers = await getHookSubscribers(companyId, type);
        if (!subscribers.length) return;

        for (const plugin of subscribers) {
            try {
                await MongoDbCrudOpration(companyId, {
                    type: SCHEMA_TYPE.PLUGIN_SETTINGS,
                    data: {
                        pluginId: plugin.pluginId,
                        projectId: '_hook_log',
                        enabled: true,
                        config: {
                            lastEvent: type,
                            lastEventAt: new Date().toISOString(),
                            entityId: envelope.entity?.id || null,
                            entityKind: envelope.entity?.kind || null,
                        },
                    },
                }, 'save');
            } catch (err) {
                logger.warn(`${LOG_PREFIX} failed to log hook for ${plugin.pluginId}: ${err.message}`);
            }
        }
    } catch (err) {
        logger.warn(`${LOG_PREFIX} dispatch failed for ${type}: ${err.message}`);
    }
}

function start() {
    if (listening) return;
    listening = true;
    domainEventBus.bus.on('domain.event', dispatchToPlugins);
    logger.info(`${LOG_PREFIX} listening for plugin hook subscriptions`);
}

module.exports = { start, getHookSubscribers, dispatchToPlugins };
