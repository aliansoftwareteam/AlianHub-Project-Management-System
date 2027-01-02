const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...args) => mockDb.crud(...args) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { getSprintBurndown } = require('../Modules/Sprints/burndown');

const C = '6f0000000000000000000c01';
const LIST = '6f0000000000000000000e01';
const daysAgo = (days) => { const day = new Date(); day.setDate(day.getDate() - days); return day; };
const keyOf = (day) => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;

const daysOf = async (madeDaysAgo, list = {}) => {
    mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: LIST, name: 'List', createdAt: daysAgo(2), ...list });
    madeDaysAgo.forEach((days) => mockDb.seed(SCHEMA_TYPE.TASKS, { sprintId: LIST, isParentTask: true, deletedStatusKey: 0, statusType: 'active', createdAt: daysAgo(days), updatedAt: new Date() }));
    let answer;
    await getSprintBurndown({ headers: { companyid: C }, body: { sprintId: LIST } }, { send: (body) => { answer = body; } });
    return answer.data.days;
};

beforeEach(() => { Object.keys(mockDb.store).forEach((type) => { mockDb.store[type].length = 0; }); });

it('ends today on a list that holds a task older than the chart can show, and counts that task from its first day', async () => {
    const days = await daysOf([400, 1]);
    expect(days).toHaveLength(120);
    expect(days[0]).toMatchObject({ date: keyOf(daysAgo(119)), remainingCount: 1 });
    expect(days[119]).toMatchObject({ date: keyOf(new Date()), remainingCount: 2 });
});

it('still starts at the oldest task when all of it fits', async () => {
    const days = await daysOf([10, 1]);
    expect(days.map((day) => day.date)).toEqual(Array.from({ length: 11 }, (_unused, i) => keyOf(daysAgo(10 - i))));
});

it('draws the box of a time-boxed sprint, however old its tasks are', async () => {
    const days = await daysOf([400], { isScrum: true, startDate: daysAgo(5), endDate: daysAgo(1) });
    expect([days.length, days[0].date, days[4].date]).toEqual([5, keyOf(daysAgo(5)), keyOf(daysAgo(1))]);
});
