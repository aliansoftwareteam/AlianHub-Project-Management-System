jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const socketEmitter = require('../event/socketEventEmitter');
const { getProjectToggle, setProjectToggle } = require('../Modules/Plugins/controller/projectToggle');

const C = '6f0000000000000000000c01';
const PLUGIN = 'test-plugin';
const PROJECT = '6f0000000000000000000a01';

const reply = () => {
    const res = { statusCode: 200 };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.body = body; return res; };
    return res;
};

beforeEach(() => jest.clearAllMocks());

describe('getProjectToggle', () => {
    it('returns the stored setting when it exists', async () => {
        const setting = { pluginId: PLUGIN, projectId: PROJECT, enabled: false, config: {} };
        MongoDbCrudOpration.mockResolvedValueOnce(setting);
        const res = reply();
        await getProjectToggle({
            headers: { companyid: C },
            params: { pluginId: PLUGIN, projectId: PROJECT },
        }, res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.enabled).toBe(false);
    });

    it('defaults to enabled when no setting exists', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        const res = reply();
        await getProjectToggle({
            headers: { companyid: C },
            params: { pluginId: PLUGIN, projectId: PROJECT },
        }, res);
        expect(res.body.data.enabled).toBe(true);
    });
});

describe('setProjectToggle', () => {
    it('updates existing setting', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: PLUGIN, projectId: PROJECT, enabled: true });
        const res = reply();
        await setProjectToggle({
            headers: { companyid: C },
            params: { pluginId: PLUGIN, projectId: PROJECT },
            body: { enabled: false },
        }, res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.enabled).toBe(false);
        expect(socketEmitter.emit).toHaveBeenCalledWith('update', expect.objectContaining({
            module: 'plugins',
            data: expect.objectContaining({ pluginId: PLUGIN, enabled: false }),
        }));
    });

    it('creates a new setting when none exists', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        const res = reply();
        await setProjectToggle({
            headers: { companyid: C },
            params: { pluginId: PLUGIN, projectId: PROJECT },
            body: { enabled: true },
        }, res);
        expect(res.body.status).toBe(true);
        const saveCall = MongoDbCrudOpration.mock.calls[1];
        expect(saveCall[2]).toBe('save');
    });

    it('coerces enabled to boolean', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        const res = reply();
        await setProjectToggle({
            headers: { companyid: C },
            params: { pluginId: PLUGIN, projectId: PROJECT },
            body: { enabled: 0 },
        }, res);
        expect(res.body.data.enabled).toBe(false);
    });
});
