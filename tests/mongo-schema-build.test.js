const mongoose = require('mongoose');
const { BUILDS_AT_ONCE, buildInLine } = require('../utils/mongo-handler/schemaBuild');

const settled = () => new Promise((resolve) => { setImmediate(resolve); });

describe('making the collections and indexes of a company', () => {
    let order;
    let open;
    const database = () => ({ config: { autoIndex: false } });
    const model = (name, { unique = false, fails = false } = {}) => ({
        schema: { indexes: () => [[{ a: 1 }, { unique }]] },
        createCollection: jest.fn(() => {
            order.push(name);
            return new Promise((resolve, reject) => { open.push(() => (fails ? reject(new Error(name)) : resolve())); });
        }),
        ensureIndexes: jest.fn(async () => {}),
    });
    const finishOne = async () => { open.shift()(); await settled(); };

    beforeEach(() => { order = []; open = []; });

    it('makes a few at a time, so requests still find a connection', async () => {
        const db = database();
        const models = ['a', 'b', 'c', 'd', 'e'].map((name) => buildInLine(db, model(name)));
        expect(order).toHaveLength(BUILDS_AT_ONCE);
        await finishOne();
        expect(order).toEqual(['a', 'b', 'c', 'd']);
        while (open.length) await finishOne();
        await Promise.all(models.map((m) => m.$init));
        models.forEach((m) => expect(m.ensureIndexes).toHaveBeenCalledTimes(1));
    });

    it('makes unique indexes before the others that wait', async () => {
        const db = database();
        ['a', 'b', 'c', 'd'].forEach((name) => buildInLine(db, model(name)));
        buildInLine(db, model('one-each', { unique: true }));
        await finishOne();
        expect(order[BUILDS_AT_ONCE]).toBe('one-each');
    });

    it('goes on after one that fails, and tells whoever waits for it', async () => {
        const db = database();
        const broken = buildInLine(db, model('broken', { fails: true }));
        ['b', 'c', 'd'].forEach((name) => buildInLine(db, model(name)));
        await finishOne();
        await expect(broken.$init).rejects.toThrow('broken');
        expect(order).toContain('d');
    });

    it('keeps a separate line for each company', () => {
        ['a', 'b', 'c', 'd'].forEach((name) => buildInLine(database(), model(name)));
        expect(order).toEqual(['a', 'b', 'c', 'd']);
    });

    it.each(['autoIndex', 'autoCreate'])('makes nothing in a process that turned %s off, as a migration check does', (option) => {
        const before = mongoose.get(option);
        mongoose.set(option, false);
        try {
            const checked = model('checked');
            expect(buildInLine(database(), checked)).toBe(checked);
            expect(checked.createCollection).not.toHaveBeenCalled();
        } finally {
            mongoose.set(option, before);
        }
    });

    it('leaves a connection alone that makes its own', () => {
        const own = model('own');
        expect(buildInLine({ config: {} }, own)).toBe(own);
        expect(own.createCollection).not.toHaveBeenCalled();
    });
});
