process.env.STORAGE_TYPE = process.env.STORAGE_TYPE || 'server';
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/mongo_helper', () => ({ HandleHistory: jest.fn(async () => ({ status: true })) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { HandleHistory } = require('../Modules/Tasks/helpers/mongo_helper');
const socketEmitter = require('../event/socketEventEmitter');
const { updateFlag } = require('../Modules/Tasks/helpers/taskMongo/updateFlag');
const { flagFieldsOf, FLAG_REASON_LIMIT } = require('../Modules/Tasks/helpers/taskFlag');
const { TASK_ACTIONS } = require('../Config/taskWritePermissions');
const { TASK_ACTION_FIELDS } = require('../Modules/Tasks/helpers/taskWriteFields');
const { taskRow } = require('../Modules/Mcp/taskRows');

const C = '6f0000000000000000000c01';
const PROJECT = '6f0000000000000000000a01';
const TASK = '6f0000000000000000000d01';
const USER = { id: '6f0000000000000000000011', Employee_Name: 'Priya Shah' };

const stored = () => mockDb.store[SCHEMA_TYPE.TASKS].find((row) => String(row._id) === TASK);

let emitSpy;

beforeEach(() => {
    Object.keys(mockDb.store).forEach((key) => { mockDb.store[key] = []; });
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: TASK, ProjectID: PROJECT, sprintId: 's1', TaskName: 'Ship it' });
    HandleHistory.mockClear();
    emitSpy = jest.spyOn(socketEmitter, 'emit').mockImplementation(() => true);
});

afterEach(() => emitSpy.mockRestore());

describe('flag fields', () => {
    test('a flag keeps the trimmed reason, who set it and when', () => {
        const now = new Date('2026-12-05T10:00:00Z');
        expect(flagFieldsOf({ flagged: true, reason: '  Waiting on the client  ', userId: USER.id, now }).fields)
            .toEqual({ flagged: true, flagReason: 'Waiting on the client', flaggedBy: USER.id, flaggedAt: now });
    });

    test('a long reason is cut to the limit', () => {
        expect(flagFieldsOf({ flagged: true, reason: 'x'.repeat(FLAG_REASON_LIMIT + 50), userId: USER.id }).fields.flagReason).toHaveLength(FLAG_REASON_LIMIT);
    });

    test('clearing the flag clears the reason and who set it', () => {
        expect(flagFieldsOf({ flagged: false, reason: 'ignored' }).fields).toEqual({ flagged: false, flagReason: '', flaggedBy: '', flaggedAt: null });
    });
});

describe('updateFlag', () => {
    test('flags the task, tells open screens and records it in the history', async () => {
        const out = await updateFlag({ companyId: C, taskId: TASK, flagged: true, reason: 'Blocked by <b>API</b>', userData: USER, storedTask: stored() });

        expect(out.status).toBe(true);
        expect(stored()).toMatchObject({ flagged: true, flagReason: 'Blocked by <b>API</b>', flaggedBy: USER.id });
        expect(emitSpy).toHaveBeenCalledWith('update', expect.objectContaining({ module: 'task', companyId: C, updatedFields: expect.objectContaining({ flagged: true, flagReason: 'Blocked by <b>API</b>' }) }));
        const [type, company, project, task, history] = HandleHistory.mock.calls[0];
        expect([type, company, project, task]).toEqual(['task', C, PROJECT, TASK]);
        expect(history.key).toBe('task_flag');
        expect(history.message).toContain('Blocked by &lt;b&gt;API&lt;/b&gt;');
    });

    test('removing the flag clears it and records that', async () => {
        await updateFlag({ companyId: C, taskId: TASK, flagged: true, reason: 'Stuck', userData: USER, storedTask: stored() });
        await updateFlag({ companyId: C, taskId: TASK, flagged: false, userData: USER, storedTask: stored() });

        expect(stored()).toMatchObject({ flagged: false, flagReason: '', flaggedBy: '', flaggedAt: null });
        expect(HandleHistory.mock.calls[1][4].message).toContain('removed the flag');
    });

    test('refuses a value that is not true or false', async () => {
        await expect(updateFlag({ companyId: C, taskId: TASK, flagged: 'yes', userData: USER })).rejects.toMatchObject({ statusCode: 400 });
        expect(stored().flagged).toBeUndefined();
    });

    test('a task that is not there is refused', async () => {
        await expect(updateFlag({ companyId: C, taskId: '6f0000000000000000000d99', flagged: true, userData: USER })).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe('registration', () => {
    test('flagging needs the right to change the status', () => {
        expect(TASK_ACTIONS.updateFlag.needs).toEqual([expect.objectContaining({ key: 'task.task_status', write: true })]);
    });

    test('the body names the task and receives the signed-in person', () => {
        expect(TASK_ACTION_FIELDS.updateFlag).toMatchObject({ task: ['taskId'], stored: true, actor: ['userData'] });
    });

    test('agents see a flag and its reason on a task row, and nothing on an unflagged one', () => {
        expect(taskRow({ _id: TASK, flagged: true, flagReason: 'Stuck' })).toMatchObject({ flagged: true, flagReason: 'Stuck' });
        expect(taskRow({ _id: TASK })).not.toHaveProperty('flagged');
    });
});
