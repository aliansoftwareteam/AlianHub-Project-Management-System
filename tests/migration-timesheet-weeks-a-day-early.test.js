const { validateMigration, listMigrations } = require('../migrations');
const inZone = require('./fixtures/inZone');

const ID = '095-timesheet-weeks-a-day-early';

const migratedIn = (zone) => inZone(zone, async () => {
    global.jest = { fn: (run) => run };
    const { SCHEMA_TYPE } = require('./Config/schemaType');
    const { up } = require('./migrations/095-timesheet-weeks-a-day-early');
    const db = require('./tests/fixtures/fakeMongo').create();
    const type = SCHEMA_TYPE.TIMESHEET_APPROVAL;
    const week = (note, from, to, extra = {}) => db.seed(type, {
        note, userId: 'u1', periodType: 'week', status: 'approved', deletedStatusKey: 0, periodStart: new Date(2026, 8, from), periodEnd: new Date(2026, 8, to), ...extra,
    });
    week('early', 13, 19);
    week('on its days', 7, 13);
    week('early, submitted again', 20, 26, { userId: 'u2' });
    week('the newer record', 21, 27, { userId: 'u2', status: 'submitted' });
    week('a month', 6, 12, { periodType: 'month' });
    const counts = [];
    const ctx = {
        SCHEMA_TYPE, logger: { info: () => {} }, company: (companyId, query, method) => db.crud(companyId, query, method),
        forEachCompany: async (run) => { counts.push(await run('c1')); },
    };
    await up(ctx);
    await up(ctx);
    const day = (date) => new Date(date).getDate();
    return { counts, days: Object.fromEntries(db.store[type].map((row) => [row.note, [day(row.periodStart), day(row.periodEnd)]])) };
});

it('is a valid migration, after the archived sprints', () => {
    expect(() => validateMigration(require(`../migrations/${ID}`), ID)).not.toThrow();
    const ids = listMigrations().map((migration) => migration.id);
    expect(ids.indexOf(ID)).toBeGreaterThan(ids.indexOf('094-archive-completed-sprints'));
});

const AS_STORED = { early: [13, 19], 'on its days': [7, 13], 'early, submitted again': [20, 26], 'the newer record': [21, 27], 'a month': [6, 12] };

it('moves the weeks a server west of UTC stored a day early onto their own days, once', () => {
    expect(migratedIn('America/New_York')).toEqual({
        counts: [{ moved: 1, left: 1 }, { moved: 0, left: 1 }],
        days: { ...AS_STORED, early: [14, 20] },
    });
});

it.each(['UTC', 'Asia/Tokyo'])('moves nothing on a server in %s, where a Sunday to Saturday week was sent as one', (zone) => {
    expect(migratedIn(zone)).toEqual({ counts: [{ moved: 0, left: 0 }, { moved: 0, left: 0 }], days: AS_STORED });
});
