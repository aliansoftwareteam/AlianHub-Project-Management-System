const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...args) => mockDb.crud(...args) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { getSprintInsights } = require('../Modules/AgileReports/sprintInsights');

const LIST = '6f0000000000000000000e01';
const STARTED = new Date('2026-05-04T00:00:00Z');
const DURING = new Date('2026-05-06T00:00:00Z');

it('counts a task imported during the sprint as made in it, whatever day it was made in the tool it came from', async () => {
    mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: LIST, name: 'Sprint 1', startDate: STARTED, commitment: { taskIds: ['6f0000000000000000000a00'] } });
    const add = (name, createdAt, history) => {
        const task = mockDb.seed(SCHEMA_TYPE.TASKS, { TaskName: name, sprintId: LIST, isParentTask: true, deletedStatusKey: 0, statusType: 'active', createdAt });
        history.forEach((Key) => mockDb.seed(SCHEMA_TYPE.HISTORY, { TaskId: task._id, Key, createdAt: DURING }));
    };
    add('Imported', new Date('2025-01-01'), ['Task_Created']);
    add('Made here', DURING, []);
    add('Moved in', new Date('2026-01-01'), ['Task_Moved']);

    let answer;
    await getSprintInsights({ headers: { companyid: '6f0000000000000000000c01' }, query: { sprintId: LIST } }, { send: (body) => { answer = body; } });

    expect(Object.fromEntries(answer.data.scopeAdds.map((row) => [row.name, row.action]))).toEqual({ Imported: 'created', 'Made here': 'created', 'Moved in': 'moved' });
});
