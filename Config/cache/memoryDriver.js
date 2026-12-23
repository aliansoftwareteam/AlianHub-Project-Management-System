/* The cache of an install without Redis: the process's own node-cache object. Every step runs before the first
 * await, so take, claim and increment are single steps here too. */
const store = () => require('../config').myCache;

const keys = () => (typeof store().keys === 'function' ? store().keys() : []);
const has = (key) => (typeof store().has === 'function' ? store().has(key) : store().get(key) !== undefined);
const expiresAt = (key) => (typeof store().getTtl === 'function' ? store().getTtl(key) : undefined);
const holds = (key, value) => store().get(key) === value;

const matching = (fragment) => keys().filter((key) => key.includes(fragment));
const remove = (found) => {
    if (found.length) store().del(found);
    return found.length;
};

module.exports = {
    get: async (_kind, key) => store().get(key),
    has: async (_kind, key) => has(key),
    set: async (_kind, key, value, ttlSeconds) => { store().set(key, value, ttlSeconds); },
    del: async (_kind, key) => store().del(key),
    keysMatching: async (_kind, fragment) => matching(fragment),
    delMatching: async (_kind, fragment) => remove(matching(fragment)),
    delByPrefix: async (_kind, prefix) => remove(keys().filter((key) => key.startsWith(prefix))),
    expiresAt: async (_kind, key) => expiresAt(key),
    take: async (_kind, key) => {
        const value = store().get(key);
        if (value !== undefined) store().del(key);
        return value;
    },
    claim: async (_kind, key, value, ttlSeconds) => {
        if (has(key)) return false;
        store().set(key, value, ttlSeconds);
        return true;
    },
    extend: async (_kind, key, value, ttlSeconds) => {
        if (!holds(key, value)) return false;
        store().set(key, value, ttlSeconds);
        return true;
    },
    release: async (_kind, key, value) => {
        if (!holds(key, value)) return false;
        store().del(key);
        return true;
    },
    increment: async (_kind, key, ttlSeconds) => {
        const count = (Number(store().get(key)) || 0) + 1;
        const until = count > 1 && Number(expiresAt(key)) > 0 ? Number(expiresAt(key)) : Date.now() + ttlSeconds * 1000;
        store().set(key, count, Math.max(0.001, (until - Date.now()) / 1000));
        return { count, resetAt: until };
    },
    decrement: async (_kind, key) => {
        const count = Number(store().get(key)) || 0;
        const until = Number(expiresAt(key));
        if (count > 0 && until > Date.now()) store().set(key, count - 1, (until - Date.now()) / 1000);
    },
    clear: async () => { store().flushAll(); },
};
