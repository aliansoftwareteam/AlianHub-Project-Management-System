const logger = require('../loggerConfig');
const { encode, decode } = require('./codec');
const { openClient, safeMessage } = require('./connection');

const DATA = 'cache';
const FIRST_CONNECT_WAIT_MS = 2000;
const RECOVER_RETRY_MS = 1000;
const SCAN_COUNT = 1000;
const NEARLY_FULL = 0.9;
const NEAR_MAX = 5000;
const CLEARS = 'clears';
const FILLS = 'fills';

const SCRIPTS = {
    release: "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
    extend: "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('pexpire',KEYS[1],ARGV[2]) end return 0",
    decrement: "if redis.call('exists',KEYS[1])==1 then return redis.call('decr',KEYS[1]) end return 0",
};

class CacheUnavailable extends Error {
    constructor(reason) {
        super(`Redis is not available${reason ? `: ${reason}` : ''}`);
        this.name = 'CacheUnavailable';
        this.code = 'CACHE_UNAVAILABLE';
    }
}

let client = null;
let base = '';
let version = '';
let mark = '';
let trusted = false;
let missedClears = false;
let recovering = null;
let flushing = false;
let retryTimer = null;

/* Copies kept for a few seconds of what every request reads. `clears` stops a read that was on its way
 * when the key was cleared from being kept. */
const near = new Map();
let clears = 0;

const escapeGlob = (text) => String(text).replace(/[\\*?[\]]/g, '\\$&');
const prefixOf = (kind) => `${base}:${kind}:`;
const px = (ttlSeconds) => Math.max(1, Math.round(ttlSeconds * 1000));
/* Cached data carries the version that wrote it in the value, not in the key: servers of two versions run side by
 * side during an update, and a clear on one has to reach what the other reads. */
const toText = (kind, value) => {
    const text = encode(value);
    return kind === DATA && text !== undefined ? `${version}\n${text}` : text;
};
const fromText = (kind, text) => {
    if (text === null) return undefined;
    if (kind !== DATA) return decode(text);
    return text.startsWith(`${version}\n`) ? decode(text.slice(version.length + 1)) : undefined;
};
const connected = () => Boolean(client) && client.status === 'ready';

const forgetNear = (matches) => {
    clears += 1;
    [...near.keys()].filter(matches).forEach((key) => near.delete(key));
};
const forgetNearKeys = (keys) => {
    clears += 1;
    keys.forEach((key) => near.delete(key));
};

const runAll = async (pipeline) => (await pipeline.exec()).map(([error, value]) => {
    if (error) throw error;
    return value;
});

async function scan(pattern, visit) {
    let cursor = '0';
    do {
        // eslint-disable-next-line no-await-in-loop
        const [next, found] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', SCAN_COUNT);
        // eslint-disable-next-line no-await-in-loop
        if (found.length) await visit(found);
        cursor = next;
    } while (cursor !== '0');
}

async function dropPattern(pattern) {
    let removed = 0;
    await scan(pattern, async (found) => { removed += await client.unlink(...found); });
    return removed;
}

/* The cached data is not read again until everything this server could have failed to clear is gone. */
async function recover() {
    clearTimeout(retryTimer);
    if (recovering || !connected()) return recovering;
    recovering = (async () => {
        try {
            const now = `${version} ${mark}`;
            const last = await client.getset(`${base}:meta:version`, now);
            if (missedClears || (last !== null && last !== now)) {
                missedClears = false;
                flushing = true;
                forgetNear(() => true);
                await dropPattern(`${escapeGlob(`${base}:${DATA}:`)}*`);
            }
            trusted = !missedClears;
        } catch (error) {
            missedClears = true;
            logger.warn(`[redis] cached data could not be cleared: ${safeMessage(error)}`);
        } finally {
            flushing = false;
        }
    })();
    await recovering;
    recovering = null;
    if (!trusted) retryRecover();
    return undefined;
}

function retryRecover() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(recover, RECOVER_RETRY_MS);
    if (retryTimer.unref) retryTimer.unref();
}

function distrust(error) {
    if (trusted && error) logger.warn(`[redis] cached data is read from the database for now: ${safeMessage(error)}`);
    trusted = false;
    missedClears = true;
    if (connected() && !recovering) retryRecover();
}

/* Cached data never fails a request: a read answers nothing, and a write that did not land makes this server
 * clear the cache before it reads it again. Everything else is refused, so a sign-in is never waved through. */
async function onData(kind, fallback, step, { write = '' } = {}) {
    if (kind !== DATA) {
        if (!connected()) throw new CacheUnavailable();
        try {
            return await step();
        } catch (error) {
            throw new CacheUnavailable(safeMessage(error));
        }
    }
    if (!trusted || !connected()) {
        // A value left unwritten while the old ones are being dropped leaves nothing stale behind.
        if (write === CLEARS || (write && !flushing)) missedClears = true;
        return fallback;
    }
    try {
        return await step();
    } catch (error) {
        if (write) distrust(error);
        return fallback;
    }
}

const nearCopy = (key) => {
    const copy = near.get(key);
    if (!copy) return undefined;
    if (copy.until > Date.now()) return copy;
    near.delete(key);
    return undefined;
};

async function get(kind, key, { nearSeconds = 0 } = {}) {
    if (nearSeconds) {
        const copy = nearCopy(key);
        if (copy) return fromText(kind, copy.text);
    }
    const before = clears;
    return onData(kind, undefined, async () => {
        const text = await client.get(prefixOf(kind) + key);
        const value = fromText(kind, text);
        if (value !== undefined && nearSeconds && before === clears) {
            if (near.size >= NEAR_MAX) near.clear();
            near.set(key, { text, until: Date.now() + nearSeconds * 1000 });
        }
        return value;
    });
}

async function set(kind, key, value, ttlSeconds) {
    if (kind === DATA) forgetNearKeys([key]);
    const text = toText(kind, value);
    await onData(kind, undefined, () => (text === undefined
        ? client.unlink(prefixOf(kind) + key)
        : client.set(prefixOf(kind) + key, text, 'PX', px(ttlSeconds))), { write: FILLS });
}

async function del(kind, key) {
    const keys = [].concat(key).map(String);
    if (kind === DATA) forgetNearKeys(keys);
    if (!keys.length) return 0;
    return onData(kind, 0, () => client.unlink(...keys.map((one) => prefixOf(kind) + one)), { write: CLEARS });
}

async function keysMatching(kind, fragment) {
    return onData(kind, [], async () => {
        const prefix = prefixOf(kind);
        const found = new Set();
        await scan(`${escapeGlob(prefix)}*${escapeGlob(fragment)}*`, (keys) => { keys.forEach((key) => found.add(key.slice(prefix.length))); });
        return [...found];
    });
}

async function delMatching(kind, fragment) {
    if (kind === DATA) forgetNear((held) => held.includes(fragment));
    return onData(kind, 0, () => dropPattern(`${escapeGlob(prefixOf(kind))}*${escapeGlob(fragment)}*`), { write: CLEARS });
}

async function delByPrefix(kind, prefix) {
    if (kind === DATA) forgetNear((held) => held.startsWith(prefix));
    return onData(kind, 0, () => dropPattern(`${escapeGlob(prefixOf(kind) + prefix)}*`), { write: CLEARS });
}

const has = (kind, key) => onData(kind, false, async () => fromText(kind, await client.get(prefixOf(kind) + key)) !== undefined);

const expiresAt = (kind, key) => onData(kind, undefined, async () => {
    const left = await client.pttl(prefixOf(kind) + key);
    return left > 0 ? Date.now() + left : undefined;
});

const take = (kind, key) => onData(kind, undefined, async () => {
    const name = prefixOf(kind) + key;
    const [text] = await runAll(client.multi().get(name).del(name));
    return fromText(kind, text);
}, { write: CLEARS });

const claim = (kind, key, value, ttlSeconds) => onData(kind, false, async () => (
    (await client.set(prefixOf(kind) + key, toText(kind, value), 'PX', px(ttlSeconds), 'NX')) === 'OK'), { write: CLEARS });

const extend = (kind, key, value, ttlSeconds) => onData(kind, false, async () => (
    (await client.eval(SCRIPTS.extend, 1, prefixOf(kind) + key, toText(kind, value), px(ttlSeconds))) === 1), { write: CLEARS });

const release = (kind, key, value) => onData(kind, false, async () => (
    (await client.eval(SCRIPTS.release, 1, prefixOf(kind) + key, toText(kind, value))) === 1), { write: CLEARS });

const increment = (kind, key, ttlSeconds) => onData(kind, { count: 1, resetAt: Date.now() + ttlSeconds * 1000 }, async () => {
    const name = prefixOf(kind) + key;
    const [, count, left] = await runAll(client.multi().set(name, 0, 'PX', px(ttlSeconds), 'NX').incr(name).pttl(name));
    return { count, resetAt: Date.now() + Math.max(0, left) };
}, { write: CLEARS });

const decrement = (kind, key) => onData(kind, undefined, async () => { await client.eval(SCRIPTS.decrement, 1, prefixOf(kind) + key); }, { write: CLEARS });

const clear = async (kind) => {
    if (kind === DATA) {
        forgetNear(() => true);
        return onData(kind, 0, () => dropPattern(`${escapeGlob(`${base}:${DATA}:`)}*`), { write: CLEARS });
    }
    return onData(kind, 0, () => dropPattern(`${escapeGlob(prefixOf(kind))}*`));
};

const numberIn = (info, name) => {
    const found = new RegExp(`^${name}:(\\d+)`, 'm').exec(info);
    return found ? Number(found[1]) : null;
};

async function status() {
    if (!connected()) return { connected: false };
    try {
        const [memory, stats] = await Promise.all([client.info('memory'), client.info('stats')]);
        const hits = numberIn(stats, 'keyspace_hits') || 0;
        const misses = numberIn(stats, 'keyspace_misses') || 0;
        const usedBytes = numberIn(memory, 'used_memory');
        const maxBytes = numberIn(memory, 'maxmemory') || null;
        return {
            connected: true,
            usedBytes,
            maxBytes,
            nearlyFull: Boolean(maxBytes) && usedBytes >= maxBytes * NEARLY_FULL,
            hitRate: hits + misses ? hits / (hits + misses) : null,
            evictedKeys: numberIn(stats, 'evicted_keys') || 0,
        };
    } catch (error) {
        return { connected: false };
    }
}

/* Answers once Redis is usable, or after a short wait: a server whose Redis is down still starts. */
async function connect({ url, instance, prefix, cacheVersion, cacheMark }) {
    if (client) return;
    base = `${prefix}:${instance}`;
    version = cacheVersion;
    mark = cacheMark;
    client = openClient(url, 'cache');
    const opened = client;
    client.on('close', () => {
        if (client !== opened) return;
        trusted = false;
        missedClears = true;
        near.clear();
    });
    const usable = new Promise((resolve) => { client.on('ready', () => { if (client === opened) recover().then(resolve); }); });
    client.connect().catch(() => {});
    await Promise.race([usable, new Promise((resolve) => { setTimeout(resolve, FIRST_CONNECT_WAIT_MS).unref(); })]);
}

async function disconnect() {
    clearTimeout(retryTimer);
    if (client) client.disconnect();
    client = null;
    trusted = false;
    missedClears = false;
    recovering = null;
    near.clear();
}

module.exports = {
    DATA, CacheUnavailable, SCRIPTS, connect, disconnect, connected, status, active: () => Boolean(client), baseName: () => base,
    get, has, set, del, keysMatching, delMatching, delByPrefix, expiresAt, take, claim, extend, release, increment, decrement, clear,
};
