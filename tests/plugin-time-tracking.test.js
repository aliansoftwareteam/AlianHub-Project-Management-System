jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/registry/catalog', () => ({ adjustInstallCount: jest.fn() }));

const fs = require('fs');
const path = require('path');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { myCache } = require('../Config/config');
const { validateManifest } = require('../Modules/Plugins/helpers/manifest');
const { SEED_PLUGINS } = require('../Modules/Plugins/registry/seed');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const timeTracking = require('../Modules/Plugins/helpers/timeTracking');

const C = '6f0000000000000000000c01';
const D = '6f0000000000000000000c02';
const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, '../Modules/Plugins/bundled/alianhub-time-tracking.json'), 'utf8'));

let rows;
const plugin = (overrides = {}) => ({ pluginId: timeTracking.TIME_PLUGIN, status: 'active', config: { MCP_TOOLS_TIME: true }, ...overrides });

beforeEach(() => {
    jest.clearAllMocks();
    myCache.flushAll();
    rows = { [C]: plugin() };
    MongoDbCrudOpration.mockImplementation(async (companyId, { data }, method) => {
        if (method === 'findOne' && data[0].pluginId === timeTracking.TIME_PLUGIN) return rows[companyId] || null;
        return null;
    });
});

const call = (req) => new Promise((resolve) => {
    const res = {
        status(code) { this.code = code; return this; },
        send(body) { resolve({ refused: true, code: this.code, body }); },
    };
    timeTracking.gate({ headers: {}, body: {}, query: {}, params: {}, ...req }, res, () => resolve({ refused: false }));
});

describe('the bundled manifest', () => {
    it('is valid, bundled, and matches its registry entry', () => {
        expect(validateManifest(MANIFEST)).toEqual({ valid: true, errors: [] });
        expect(lifecycle.bundledManifests().map((m) => m.id)).toContain(timeTracking.TIME_PLUGIN);
        const entry = SEED_PLUGINS.find((s) => s.pluginId === MANIFEST.id);
        expect(entry).toMatchObject({ latestVersion: MANIFEST.version, pluginType: MANIFEST.pluginType, settingsPanel: MANIFEST.settingsPanel });
    });

    it('lets an admin choose whether agents may use time tools, on by default', () => {
        expect(MANIFEST.settingsPanel.fields).toEqual([expect.objectContaining({ key: 'MCP_TOOLS_TIME', type: 'boolean', default: true })]);
    });
});

describe('the route gate', () => {
    it('covers timers, manual time, timesheets, approvals and the desktop tracker', () => {
        const covered = (p) => timeTracking.TIME_ROUTES.some((pattern) => pattern.test(p));
        for (const p of ['/api/v2/timeTracker/start', '/api/v3/timetracker/capture', '/api/v2/timetracker/running', '/api/v2/manualLogtime',
            '/api/v2/deleteManualLogtime', '/api/v1/timesheet', '/api/v1/timesheet/week', '/api/v2/timesheet-approval/submit',
            '/api/v2/tracker/handshake', '/api/v1/manageTrackerUserPermission']) expect([p, covered(p)]).toEqual([p, true]);
        for (const p of ['/api/v1/estimatedTime', '/api/v1/tracker', '/api/v1/timesheets-elsewhere', '/api/v2/tasks']) expect([p, covered(p)]).toEqual([p, false]);
    });

    it('lets a time route through while the plugin is active', async () => {
        expect(await call({ path: '/api/v1/timesheet/week', headers: { companyid: C } })).toEqual({ refused: false });
    });

    it('refuses a time route with 403 time_tracking_off once the plugin is deactivated or uninstalled', async () => {
        for (const status of ['inactive', 'uninstalled']) {
            myCache.flushAll();
            rows[C] = plugin({ status });
            const answer = await call({ path: '/api/v2/timeTracker/start', headers: { companyid: C } });
            expect(answer).toMatchObject({ refused: true, code: 403, body: { status: false, code: 'time_tracking_off' } });
        }
    });

    it('leaves other routes alone even when it is off', async () => {
        rows[C] = plugin({ status: 'inactive' });
        expect(await call({ path: '/api/v1/estimatedTime', headers: { companyid: C } })).toEqual({ refused: false });
        expect(MongoDbCrudOpration).not.toHaveBeenCalled();
    });

    it('keeps time tracking on in a workspace not seeded yet', async () => {
        expect(await call({ path: '/api/v1/timesheet/week', headers: { companyid: D } })).toEqual({ refused: false });
    });

    it('checks a company named only in the body, as the desktop tracker sends it', async () => {
        rows[C] = plugin({ status: 'inactive' });
        expect(await call({ path: '/api/v2/timetracker/capture', body: { companyId: C } })).toMatchObject({ refused: true });
    });

    it('refuses when any company the request names has it off', async () => {
        rows[D] = plugin({ status: 'inactive' });
        expect(await call({ path: '/api/v1/timesheet/week', headers: { companyid: C }, body: { companyId: D } })).toMatchObject({ refused: true });
    });

    it('passes a request that names no company, and one whose check fails, to the route', async () => {
        expect(await call({ path: '/api/v1/timesheet/week' })).toEqual({ refused: false });
        MongoDbCrudOpration.mockRejectedValueOnce(new Error('db down'));
        expect(await call({ path: '/api/v1/timesheet/week', headers: { companyid: C } })).toEqual({ refused: false });
    });

    it('reads the plugin once, until the plugin cache is cleared', async () => {
        await call({ path: '/api/v1/timesheet/week', headers: { companyid: C } });
        await call({ path: '/api/v1/timesheet/user', headers: { companyid: C } });
        expect(MongoDbCrudOpration).toHaveBeenCalledTimes(1);
        rows[C] = plugin({ status: 'inactive' });
        lifecycle.clearPluginCache(C);
        expect(await call({ path: '/api/v1/timesheet/week', headers: { companyid: C } })).toMatchObject({ refused: true });
    });
});

describe('agent time actions', () => {
    it('are refused while the plugin is off', async () => {
        rows[C] = plugin({ status: 'inactive' });
        expect(await timeTracking.agentRefusal(C, 'timelog.start')).toMatch(/turned off in this workspace/);
        expect(await timeTracking.agentRefusal(C, 'timesheet.week.submit')).toMatch(/turned off in this workspace/);
    });

    it('are refused when the admin turned agent access off, and allowed otherwise', async () => {
        expect(await timeTracking.agentRefusal(C, 'timelog.create')).toBe('');
        myCache.flushAll();
        rows[C] = plugin({ config: { MCP_TOOLS_TIME: false } });
        expect(await timeTracking.agentRefusal(C, 'timelog.create')).toMatch(/turned off for agents/);
    });

    it('never touch other actions', async () => {
        rows[C] = plugin({ status: 'inactive' });
        expect(await timeTracking.agentRefusal(C, 'task.update')).toBe('');
        expect(MongoDbCrudOpration).not.toHaveBeenCalled();
    });
});
