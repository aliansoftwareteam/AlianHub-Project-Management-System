const Redis = require('ioredis');
const logger = require('../loggerConfig');

const CONNECT_TIMEOUT_MS = 5000;
const COMMAND_TIMEOUT_MS = 2000;
const RETRY_MAX_MS = 5000;

/* An error can quote the address it was given, and REDIS_URL carries the password. */
const safeMessage = (error) => String((error && (error.message || error.code)) || error || 'unknown error')
    .replace(/rediss?:\/\/\S+/gi, 'redis://…');

const optionsFor = (name) => ({
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: CONNECT_TIMEOUT_MS,
    commandTimeout: COMMAND_TIMEOUT_MS,
    retryStrategy: (attempt) => Math.min(attempt * 200, RETRY_MAX_MS),
    connectionName: `alianhub-${name}`,
});

/* One client that never throws from an event and says once, not on every retry, that Redis went away. */
function openClient(url, name) {
    const client = new Redis(url, optionsFor(name));
    let reported = false;
    client.on('error', (error) => {
        if (reported) return;
        reported = true;
        logger.warn(`[redis] ${name} connection failed: ${safeMessage(error)}. AlianHub keeps running and keeps retrying.`);
    });
    client.on('ready', () => {
        logger.info(`[redis] ${name} connection ready`);
        reported = false;
    });
    return client;
}

module.exports = { openClient, safeMessage };
