const memory = require('./memoryDriver');
const redis = require('./redisDriver');

/* One day: a clear that was missed somewhere heals within it. */
const LONG_TTL_SECONDS = 24 * 60 * 60;
/* How long a server may answer from its own copy of what every request reads (sessions, roles, membership). */
const NEAR_SECONDS = 5;

const DURABLE_KINDS = Object.freeze(['auth', 'plan', 'rate', 'lock', 'call', 'agents']);
const EXPIRING = new Set(['set', 'claim', 'extend']);
const METHODS = ['get', 'has', 'set', 'del', 'keysMatching', 'delMatching', 'delByPrefix', 'expiresAt', 'take', 'claim', 'extend', 'release', 'increment', 'decrement'];

const driver = () => (redis.active() ? redis : memory);

const checkExpiry = (method, args) => {
    if (!EXPIRING.has(method) && method !== 'increment') return;
    const ttlSeconds = method === 'increment' ? args[1] : args[2];
    if (!(Number.isFinite(ttlSeconds) && ttlSeconds > 0)) throw new TypeError(`cache.${method}: "${args[0]}" needs an expiry in seconds`);
};

const bind = (kind) => Object.fromEntries(METHODS.map((method) => [method, async (...args) => {
    checkExpiry(method, args);
    return driver()[method](kind, ...args);
}]));

const durables = Object.fromEntries(DURABLE_KINDS.map((kind) => [kind, bind(kind)]));

/* State that is not a copy of the database (a sign-in in progress, a build's plan). With Redis set and out of
 * reach its calls reject with CACHE_UNAVAILABLE, where the cache's own calls answer as an empty cache would. */
const durable = (kind) => {
    if (!durables[kind]) throw new Error(`cache.durable: unknown kind ${kind}`);
    return durables[kind];
};

const isUnavailable = (error) => Boolean(error) && error.code === 'CACHE_UNAVAILABLE';

const redisUrl = () => String(process.env.REDIS_URL || '').trim();
const isConfigured = () => Boolean(redisUrl());

/* Before this runs, and for good where REDIS_URL is empty, everything is kept in the process's memory. */
async function connect() {
    if (!isConfigured() || redis.active()) return;
    const instance = await require('../instanceId').ensureInstanceId();
    const build = await require('../buildInfo').ready();
    await redis.connect({
        url: redisUrl(),
        instance,
        prefix: String(process.env.REDIS_KEY_PREFIX || '').trim() || 'ah',
        cacheVersion: build.version,
        cacheMark: await require('./mark').current(),
    });
}

/* Only this install's keys, never the whole Redis server. Locks and running calls are not copies of anything
 * a restore replaces, so they stay. */
const clearInstance = async () => {
    await driver().clear(redis.DATA);
    if (!redis.active()) return;
    await Promise.all(['auth', 'plan', 'rate'].map((kind) => redis.clear(kind).catch((error) => {
        if (!isUnavailable(error)) throw error;
    })));
};

const clearCached = () => driver().clear(redis.DATA);

const status = async () => (isConfigured() ? { configured: true, ...(await redis.status()) } : { configured: false });

module.exports = {
    ...bind(redis.DATA),
    LONG_TTL_SECONDS,
    NEAR_SECONDS,
    DURABLE_KINDS,
    durable,
    isUnavailable,
    isConfigured,
    redisUrl,
    isShared: redis.active,
    connect,
    disconnect: redis.disconnect,
    clearCached,
    clearInstance,
    status,
};
