/* What the planning screen suggests: the next sprint's name and dates, and the pace a sprint usually finishes. */
process.env.STORAGE_TYPE = 'server';
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Sprints/burndown', () => ({}));
jest.mock('../Modules/Sprints/hours', () => ({}));
jest.mock('../Modules/Sprints/controller', () => ({}));
jest.mock('../Modules/Tasks/helpers/helper', () => ({ HandleHistory: jest.fn(async () => true) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const world = require('./fixtures/accessWorld');
const { callRoute } = require('./fixtures/sprintRoutes');
const { velocityFor } = require('../Modules/AgileReports/velocity');
const { suggestedSprint } = require('../Modules/Sprints/helpers/nextSprint');

const { OWNER, INSIDER, OUTSIDER, P_OPEN, CID, settle } = world;
const { seed, setRule } = world.create(mockDb);
const { SPRINTS, TASKS } = SCHEMA_TYPE;
const id = (n) => `6f${String(n).padStart(22, '0')}`;
const day = (n) => new Date(Date.UTC(2026, 8, n));
const plan = async (as = OWNER) => (await callRoute('GET /api/v2/sprints/planning', { as, query: { projectId: P_OPEN } })).body.data;

const closed = (n, finished, extra = {}) => {
    mockDb.seed(SPRINTS, { _id: id(n), name: `Sprint ${n}`, projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'closed', startDate: day(n), endDate: day(n + 1), commitment: { at: day(n), points: 10, taskIds: [] }, ...extra });
    mockDb.seed(TASKS, { _id: id(100 + n), TaskName: `T${n}`, ProjectID: P_OPEN, sprintId: id(n), isParentTask: true, deletedStatusKey: 0, statusType: 'close', points: finished });
};

beforeEach(() => { jest.clearAllMocks(); seed(); });
afterEach(settle);

describe('the usual pace', () => {
    it('is the velocity report\'s own average of the last three closed sprints', async () => {
        [50, 20, 30, 40].forEach((points, i) => closed(i + 1, points));
        const report = await velocityFor(CID, OWNER, P_OPEN, { limit: 3 });
        expect((await plan()).pace).toBe(30);
        expect((await plan()).pace).toBe(report.sprints.at(-1).rollingAvg);
    });

    it('is not known without a closed sprint, nor for someone who may not list tasks', async () => {
        expect((await plan()).pace).toBeNull();
        closed(1, 8);
        setRule('task_list', null);
        expect((await plan(INSIDER)).pace).toBeNull();
    });
});

describe('the suggested sprint', () => {
    const now = new Date('2026-12-23T10:00:00Z');

    it('follows the last one that has dates, in name and in time', () => {
        const lists = [{ _id: 'a', name: 'Sprint 7', isScrum: true, endDate: '2026-12-10' }, { _id: 'b', name: 'Sprint 8', isScrum: true, endDate: '2026-12-30T23:59:59.999Z' }, { _id: 'c', name: 'Ideas' }];
        const next = suggestedSprint(lists, { lengthDays: 14 }, now);
        expect(next.name).toBe('Sprint 9');
        expect([next.startDate.toISOString(), next.lengthDays]).toEqual(['2026-12-31T00:00:00.000Z', 14]);
    });

    it('names the project\'s own weekday and leaves the day to the reader', () => {
        const next = suggestedSprint([{ _id: 'a', name: 'Sprint 7', isScrum: true, endDate: '2026-12-30T18:29:59.999Z' }], { lengthDays: 7, startWeekday: 1 }, now);
        expect([next.startDate.toISOString(), next.startWeekday]).toEqual(['2026-12-30T18:30:00.000Z', 1]);
    });

    it('skips a name that is taken, and gives no day after a sprint long over', () => {
        const next = suggestedSprint([{ _id: 'a', name: 'Sprint 7', isScrum: true, endDate: '2026-01-10' }, { _id: 'b', name: 'sprint 8' }], {}, now);
        expect(next.name).toBe('Sprint 9');
        expect(next.startDate).toBeNull();
    });

    it('gives back the days of a sprint completed early, but not those of one still planned', () => {
        const early = { _id: 'a', name: 'Sprint 8', isScrum: true, state: 'closed', endDate: '2026-12-30T23:59:59.999Z' };
        expect(suggestedSprint([early], {}, now)).toMatchObject({ name: 'Sprint 9', startDate: null });
        const planned = { _id: 'b', name: 'Sprint 9', isScrum: true, state: 'planned', endDate: '2026-12-27T23:59:59.999Z' };
        expect(suggestedSprint([early, planned], {}, now).startDate.toISOString()).toBe('2026-12-28T00:00:00.000Z');
    });

    it('goes on from a completed sprint, which is archived', async () => {
        mockDb.seed(SPRINTS, { _id: id(7), name: 'Sprint 7', projectId: P_OPEN, deletedStatusKey: 2, isScrum: true, state: 'closed', endDate: day(20) });
        expect((await plan()).suggestedNext.name).toBe('Sprint 8');
    });

    it('comes with the plan and does not tell of a sprint the person cannot see', async () => {
        mockDb.seed(SPRINTS, { _id: id(1), name: 'Secret 4', projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'planned', endDate: day(20), private: true, AssigneeUserId: [INSIDER] });
        expect((await plan(OWNER)).suggestedNext.name).toBe('Secret 5');
        expect((await plan(OUTSIDER)).suggestedNext.name).not.toContain('Secret');
    });
});
