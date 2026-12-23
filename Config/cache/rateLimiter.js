const rateLimit = require('express-rate-limit');
const cache = require('./index');

const counters = cache.durable('rate');

/* Counts in Redis when there is one, so a count outlives a restart and is one count for every server. While
 * Redis is out of reach, and where there is none, this process counts by itself. */
class SharedStore {
    constructor(name) {
        this.prefix = `${name}:`;
        this.local = new rateLimit.MemoryStore();
    }

    init(options) {
        this.windowSeconds = options.windowMs / 1000;
        this.local.init(options);
    }

    async increment(key) {
        if (!cache.isShared()) return this.local.increment(key);
        try {
            const { count, resetAt } = await counters.increment(this.prefix + key, this.windowSeconds);
            return { totalHits: count, resetTime: new Date(resetAt) };
        } catch (error) {
            return this.local.increment(key);
        }
    }

    async decrement(key) {
        if (cache.isShared()) await counters.decrement(this.prefix + key).catch(() => this.local.decrement(key));
        else await this.local.decrement(key);
    }

    async resetKey(key) {
        await this.local.resetKey(key);
        if (cache.isShared()) await counters.del(this.prefix + key).catch(() => {});
    }

    async resetAll() {
        await this.local.resetAll();
        if (cache.isShared()) await counters.delByPrefix(this.prefix).catch(() => {});
    }

    shutdown() {
        this.local.shutdown();
    }
}

const names = new Set();

/* `name` keeps one limiter's counts apart from another's, so two limiters may not share one. */
const rateLimiter = (name, options, store = new SharedStore(name)) => {
    names.add(name);
    return rateLimit({ ...options, store });
};

module.exports = { rateLimiter, SharedStore, names };
