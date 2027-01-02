const cache = require('./index');
const mark = require('./mark');
const relay = require('./relay');
const logger = require('../loggerConfig');
const { safeMessage } = require('./connection');

/* A server whose Redis is down or misconfigured still starts: the cache and the relay keep retrying by themselves. */
async function connectShared() {
    if (!cache.isConfigured()) {
        await mark.renew();
        return;
    }
    try {
        await cache.connect();
        await relay.connect(cache.redisUrl());
    } catch (error) {
        logger.error(`[redis] the shared cache could not start: ${safeMessage(error)}`);
    }
}

module.exports = { connectShared };
