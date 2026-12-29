jest.mock('../Modules/Plugins/helpers/lifecycle', () => ({ getPlugin: jest.fn() }));
jest.mock('../Modules/Plugins/store/usage', () => ({ countError: jest.fn(() => true) }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const usage = require('../Modules/Plugins/store/usage');
const controller = require('../Modules/Plugins/controller/errors');

const call = async (body, uid = 'u1') => {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(answer) { this.body = answer; return this; } };
    await controller.report({ headers: { companyid: 'c1' }, uid, params: { pluginId: 'board' }, body }, res);
    return res;
};

beforeEach(() => {
    jest.clearAllMocks();
    controller._reset();
    lifecycle.getPlugin.mockResolvedValue({ pluginId: 'board', status: 'active' });
});

it('counts an error an active app reports', async () => {
    expect((await call({ message: 'Oops', source: 'app.js:3' })).body.data).toEqual({ counted: true });
    expect(usage.countError).toHaveBeenCalledWith('board', { message: 'Oops', source: 'app.js:3' });
});

it('refuses a report without a message or from an app that is not active', async () => {
    expect((await call({})).code).toBe(400);
    expect((await call({ message: { $gt: '' } })).code).toBe(400);
    lifecycle.getPlugin.mockResolvedValue({ status: 'blocked' });
    expect((await call({ message: 'Oops' })).code).toBe(404);
    expect(usage.countError).not.toHaveBeenCalled();
});

it('answers an app in a loop without counting every report, and limits each person apart', async () => {
    for (let i = 0; i < 40; i += 1) await call({ message: 'Oops' });
    expect(usage.countError).toHaveBeenCalledTimes(30);
    expect((await call({ message: 'Oops' }, 'u2')).body.data).toEqual({ counted: true });
});
