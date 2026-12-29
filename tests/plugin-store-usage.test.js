const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn((...args) => mockDb.crud(...args)) }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/store/client', () => ({
    reportsUsage: jest.fn(() => true), isEnabled: jest.fn(() => true), readState: jest.fn(), writeState: jest.fn(), authorised: jest.fn(),
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const client = require('../Modules/Plugins/store/client');
const usage = require('../Modules/Plugins/store/usage');

const TODAY = Date.parse('2026-12-29T09:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (time) => jest.setSystemTime(new Date(time));

beforeEach(() => {
    jest.useFakeTimers({ now: TODAY });
    jest.clearAllMocks();
    usage._reset();
    mockDb = fakeMongo.create();
    client.reportsUsage.mockReturnValue(true);
    client.readState.mockResolvedValue({});
    client.authorised.mockResolvedValue({ accepted: 1 });
    mockDb.seed(SCHEMA_TYPE.PLUGIN_REGISTRY, { pluginId: 'board', source: 'store' });
    mockDb.seed(SCHEMA_TYPE.PLUGIN_REGISTRY, { pluginId: 'in-house', source: 'owner' });
    mockDb.seed(SCHEMA_TYPE.COMPANIES, { _id: '6f0000000000000000000c01' });
    mockDb.seed(SCHEMA_TYPE.PLUGINS, { pluginId: 'board', version: '1.0.0', status: 'active' });
    mockDb.seed(SCHEMA_TYPE.PLUGINS, { pluginId: 'in-house', version: '1.0.0', status: 'active' });
});
afterEach(() => { usage._reset(); jest.useRealTimers(); });

const sentBody = () => client.authorised.mock.calls.map(([, , body]) => body);

describe('counting', () => {
    it('sends yesterday\'s counts and active installs, and nothing about an app only this server knows', async () => {
        at(TODAY - DAY);
        usage.count('board', 'apiCalls');
        usage.count('board', 'apiCalls');
        usage.count('board', 'hookFailed');
        usage.count('in-house', 'apiCalls');
        usage.countError('board', { message: 'x is undefined' });
        await usage.flush();
        at(TODAY);
        await usage.sendUsage(TODAY);
        expect(client.authorised).toHaveBeenCalledWith('post', '/usage', expect.anything());
        expect(sentBody()).toEqual([{
            day: '2026-12-28',
            apps: [{ pluginId: 'board', version: '1.0.0', activeInstalls: 1, installs: 0, uninstalls: 0, hookDelivered: 0, hookFailed: 1, apiCalls: 2, apiErrors: 0, errors: [{ message: 'x is undefined', count: 1 }] }],
        }]);
        expect(client.writeState).toHaveBeenCalledWith({ usageDay: '2026-12-28' });
    });

    it('sends a day once, catches up on missed days, and never sends the day that is still running', async () => {
        client.readState.mockResolvedValue({ usageDay: '2026-12-28' });
        expect(await usage.sendUsage(TODAY)).toEqual({ sent: 0 });
        client.readState.mockResolvedValue({ usageDay: '2026-12-25' });
        await usage.sendUsage(TODAY);
        expect(sentBody().map((body) => body.day)).toEqual(['2026-12-26', '2026-12-27', '2026-12-28']);
    });

    it('keeps a day that could not be sent for the next time', async () => {
        client.authorised.mockRejectedValue(new Error('timeout'));
        await expect(usage.sendUsage(TODAY)).rejects.toThrow('timeout');
        expect(client.writeState).not.toHaveBeenCalled();
    });

    it('counts and sends nothing when reports are off', async () => {
        client.reportsUsage.mockReturnValue(false);
        usage.count('board', 'apiCalls');
        expect(usage.countError('board', { message: 'x' })).toBe(false);
        await usage.sendUsage(TODAY);
        await usage.flush();
        expect(client.authorised).not.toHaveBeenCalled();
        expect(await mockDb.crud('global', { type: SCHEMA_TYPE.PLUGIN_USAGE, data: [{}] }, 'countDocuments')).toBe(0);
    });

    it('adds up across flushes', async () => {
        usage.count('board', 'installs');
        await usage.flush();
        usage.count('board', 'installs');
        await usage.flush();
        const rows = await mockDb.crud('global', { type: SCHEMA_TYPE.PLUGIN_USAGE, data: [{}] }, 'find');
        expect(rows).toEqual([expect.objectContaining({ pluginId: 'board', day: '2026-12-29', installs: 2 })]);
    });
});

describe('error messages', () => {
    it.each([
        ['Could not mail sam.lee@example.com today', 'Could not mail [email] today'],
        ['GET https://api.example.com/tasks?token=abc&user=7 failed', 'GET https://api.example.com/tasks failed'],
        ['GET /tasks?token=abc failed', 'GET /tasks failed'],
        ['Task 6f0000000000000000000d01 is gone', 'Task [id] is gone'],
        ['Order 123456789 not found', 'Order [id] not found'],
        ['No user 3f2504e0-4f89-41d3-9a0c-0305e82c3301', 'No user [id]'],
        ['Cannot read properties of undefined (reading \'name\')', 'Cannot read properties of undefined (reading \'name\')'],
    ])('cleans "%s"', (raw, clean) => expect(usage.cleanMessage(raw)).toBe(clean));

    it('are cut to a length the store takes', () => {
        expect(usage.cleanMessage('word '.repeat(5000)).length).toBeLessThanOrEqual(300);
    });

    it('cannot fill the table: past a number of different texts a day they are counted as one', async () => {
        for (let i = 0; i < usage.MAX_MESSAGES_A_DAY + 5; i += 1) usage.countError('board', { message: `Error number ${i}` });
        await usage.flush();
        const rows = await mockDb.crud('global', { type: SCHEMA_TYPE.PLUGIN_USAGE, data: [{}] }, 'find');
        expect(rows).toHaveLength(usage.MAX_MESSAGES_A_DAY + 1);
        expect(rows.find((row) => row.message === usage.OTHER_ERRORS).count).toBe(5);
    });
});
