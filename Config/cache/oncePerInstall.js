const cache = require('./index');
const relay = require('./relay');
const logger = require('../loggerConfig');

const locks = cache.durable('lock');
const HOUR_SECONDS = 60 * 60;

/* Runs a scheduled job on one server of the install: every server asks, the first gets it. `everySeconds` is for a
 * job whose minute differs per server: whoever asks again within it finds the job done. Without Redis there is one
 * server, and while Redis is out of reach each server runs the job itself, since a skipped reminder is lost and
 * most jobs mark their work in the database as they go. */
async function oncePerInstall(name, fireDate, run, { everySeconds = 0 } = {}) {
    if (!cache.isShared()) return { ran: true, result: await run() };
    const key = everySeconds ? `job:${name}` : `job:${name}:${new Date(fireDate || Date.now()).toISOString().slice(0, 16)}`;
    try {
        if (!(await locks.claim(key, relay.SERVER_ID, everySeconds || HOUR_SECONDS))) return { ran: false };
    } catch (error) {
        if (!cache.isUnavailable(error)) throw error;
        logger.warn(`[redis] ${name} runs without its lock while Redis is out of reach, so another server may run it too`);
    }
    return { ran: true, result: await run() };
}

module.exports = { oncePerInstall };
