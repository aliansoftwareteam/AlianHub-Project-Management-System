const mongoose = require('mongoose');

const BUILDS_AT_ONCE = 3;
const lines = new WeakMap();

const keepsUnique = (model) => model.schema.indexes().some(([, options]) => options && options.unique);

const next = (line) => {
    while (line.running < BUILDS_AT_ONCE && (line.first.length || line.rest.length)) {
        line.running += 1;
        const { work, resolve, reject } = line.first.shift() || line.rest.shift();
        work().then(resolve, reject).finally(() => {
            line.running -= 1;
            next(line);
        });
    }
};

const inLine = (database, urgent, work) => new Promise((resolve, reject) => {
    if (!lines.has(database)) lines.set(database, { running: 0, first: [], rest: [] });
    const line = lines.get(database);
    (urgent ? line.first : line.rest).push({ work, resolve, reject });
    next(line);
});

/* A migration dry run, `migrate verify` and the read-only scripts turn building off for the whole process. */
const buildingIsOff = () => mongoose.get('autoIndex') === false || mongoose.get('autoCreate') === false;

/* Left to Mongoose, every collection of a new company is made at once on its first screen. That takes
 * the whole connection pool, and the requests waiting for a connection fail. Unique indexes go first,
 * since a duplicate saved before one exists stops it being made. `$init` is what model.init() answers
 * with, so whoever waits for the build still can. */
const buildInLine = (database, model) => {
    if (buildingIsOff() || !database.config || database.config.autoIndex !== false) return model;
    model.$init = inLine(database, keepsUnique(model), async () => {
        await model.createCollection();
        await model.ensureIndexes();
    });
    model.$init.catch(() => {});
    return model;
};

module.exports = { BUILDS_AT_ONCE, buildInLine };
