process.env.STORAGE_TYPE = 'server';
const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
const mockHandleTask = jest.fn();
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/mongo_helper', () => ({ HandleTask: (...args) => mockHandleTask(...args), HandleHistory: jest.fn(async () => ({})) }));
jest.mock('../Modules/Tasks/helpers/handleNotification', () => ({ HandleBothNotification: jest.fn(async () => undefined) }));
jest.mock('../Modules/Sprints/controller', () => ({ addSprintFun: jest.fn(async () => undefined), updateSprintFun: jest.fn(async () => undefined) }));

const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const { create } = require('../Modules/Tasks/helpers/taskMongo/create');

const C = 'c00000000000000000000001';
const oid = () => new mongoose.Types.ObjectId().toString();
const project = oid();

const seedEpic = (extra = {}) => String(mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Checkout', ProjectID: project, deletedStatusKey: 0, taskCount: 0, completedCount: 0, ...extra })._id);
const make = async (extra) => {
    await create.call({ updateTaskKey: async () => undefined }, {
        data: { TaskName: 'Pay', ProjectID: project, sprintId: oid(), isParentTask: true, statusType: 'active', AssigneeUserId: [], watchers: [], ...extra },
        user: { id: oid(), Employee_Name: 'Priya' }, projectData: { _id: project, CompanyId: C, ProjectCode: 'LAU', ProjectName: 'Launch' }, indexObj: {},
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    return mockHandleTask.mock.calls[0][1];
};

beforeEach(() => {
    mockDb = fakeMongo.create();
    mockHandleTask.mockReset().mockResolvedValue({ status: true, id: oid() });
    socketEmitter.emit.mockClear();
});

describe('a task created with an epic', () => {
    it('is put in a live epic of its project, which counts it and tells open browsers', async () => {
        const epic = seedEpic();
        expect((await make({ epicId: epic })).epicId).toBe(epic);
        expect(mockDb.store[SCHEMA_TYPE.EPICS][0].taskCount).toBe(1);
        expect(socketEmitter.emit.mock.calls.filter(([, payload]) => payload.module === 'epics')).toHaveLength(1);
    });

    it.each([
        ['archived', () => seedEpic({ deletedStatusKey: 2 })],
        ['deleted', () => seedEpic({ deletedStatusKey: 1 })],
        ['in another project', () => seedEpic({ ProjectID: oid() })],
        ['unknown', () => oid()],
        ['not an id', () => ({ $ne: null })],
    ])('is created without an epic that is %s', async (name, epicOf) => {
        expect(await make({ epicId: epicOf() })).not.toHaveProperty('epicId');
        expect(mockDb.store[SCHEMA_TYPE.EPICS]?.[0]?.taskCount || 0).toBe(0);
    });
});
