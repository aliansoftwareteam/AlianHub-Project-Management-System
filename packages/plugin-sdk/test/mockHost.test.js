import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as mock from '../cli/dev/host/bridge.js';
import { createMockApi } from '../cli/dev/mock/api.js';
import { createAppData } from '../cli/dev/mock/appData.js';
import { chartOf, counterOf } from '../cli/dev/mock/widgets.js';
import { createWorkspace } from '../cli/dev/mock/workspace.js';
import { VALID_PERMISSIONS } from '../src/manifest.js';
import { alianHub, ROOT } from './support/alianhub.js';
import { FULL_MANIFEST } from './support/manifests.js';

const real = await import(new URL('frontend/src/views/Marketplace/pluginBridge.js', ROOT));
const { callBridge, BRIDGE_METHODS } = alianHub('Modules/Plugins/helpers/bridgeApi.js');
const { checkChart, checkCounter } = alianHub('Modules/Plugins/helpers/widgets.js');

const ORIGIN = 'https://my-app.dev';
const TASK = 'e00000000000000000000001';

const FROM_AN_APP = [
    ['api', { requestId: 1, method: 'getTasks', args: { limit: 5 } }],
    ['api', { requestId: 'no-args', method: 'getTasks' }],
    ['api', { requestId: 'no-permission', method: 'getProjects', args: {} }],
    ['api', { requestId: 'open-to-all', method: 'getConfig' }],
    ['api', { requestId: 'bad-args', method: 'getConfig', args: [] }],
    ['api', { requestId: 'null-args', method: 'getConfig', args: null }],
    ['api', { requestId: 'inherited', method: 'constructor' }],
    ['api', { requestId: 'no-method' }],
    ['api', { requestId: 'refused', method: 'getTasks', args: { fail: true } }],
    ['api', { requestId: '', method: 'getTasks' }],
    ['api', { requestId: 'x'.repeat(65), method: 'getTasks' }],
    ['api', { requestId: 1.5, method: 'getTasks' }],
    ['api', { method: 'getTasks' }],
    ['navigate', { path: '/c1/project/p1' }], ['navigate', { path: '//example.com' }], ['navigate', { path: '/\\example.com' }], ['navigate', { path: 'https://example.com' }],
    ['navigate', { path: '/a b' }], ['navigate', { path: `/${'x'.repeat(2048)}` }], ['navigate', {}],
    ['resize', { height: 12.2 }], ['resize', { height: 99999 }], ['resize', { height: 0 }], ['resize', { height: -1 }], ['resize', { height: '5' }], ['resize', {}],
    ['error', { message: 'still here', fatal: false, source: 'x.js' }], ['error', { message: 'gone' }], ['error', { message: 'gone', fatal: true, source: 5 }],
    ['error', { message: ' ' }], ['error', { fatal: false }], ['error', { message: 5, fatal: 'no' }],
    ...Array.from({ length: 25 }, () => ['error', { message: 'again', fatal: false }]),
    ['unknown', {}], ['init', {}], ['navigate', null], ['navigate', 'text'], ['navigate', []], ['resize', undefined],
];

async function record(create, options) {
    const said = [];
    const posted = [];
    const frame = { postMessage: (message, origin) => posted.push({ ...message, origin }) };
    const bridge = create({
        ...options,
        target: () => frame,
        context: () => ({ companyId: 'c1', projectId: null, locale: 'en', theme: 'dark', taskId: TASK }),
        callApi: async (method, args) => {
            if (args.fail) throw Object.assign(new Error('limit must be a positive whole number.'), { code: 'invalid_request' });
            return { method, args };
        },
        navigate: (path) => { said.push(['navigate', path]); },
        resize: (height) => { said.push(['resize', height]); },
        onError: ({ message, source }) => { said.push(['stopped', message, source]); },
        reportError: (error) => { said.push(['counted', error]); },
        maxHeight: 2400,
    });
    const hear = (data, from = {}) => bridge.handleMessage({ source: frame, origin: ORIGIN, data, ...from });

    const taken = FROM_AN_APP.map(([action, payload]) => hear({ type: `alianhub:v1:${action}`, payload }));
    hear({ type: 'alianhub:v1:resize', payload: { height: 1 } }, { origin: 'https://evil.example.net' });
    hear({ type: 'alianhub:v1:resize', payload: { height: 2 } }, { source: {} });
    ['text', null, { type: 'other:resize', payload: { height: 3 } }, { payload: {} }].forEach((data) => hear(data));
    await new Promise((resolve) => { setImmediate(resolve); });
    bridge.sendInit();
    bridge.sendContextChanged();
    bridge.sendDataChanged('board');
    return { origin: bridge.origin, said, posted, acted: taken.filter((isTaken, i) => isTaken && FROM_AN_APP[i][0] !== 'api').length };
}

test('the mock takes, answers and drops the same messages as the page of AlianHub', async () => {
    const permissions = ['tasks:read'];
    const ours = await record(mock.createBridge, { address: `${ORIGIN}/app/`, permissions });
    const theirs = await record(real.createPluginBridge, { plugin: { appUrl: `${ORIGIN}/app/`, permissions } });
    assert.ok(theirs.said.length > 20 && theirs.posted.length > 10);
    const byRequest = ({ payload }) => String(payload.requestId);
    const sorted = ({ posted }) => posted.toSorted((a, b) => byRequest(a).localeCompare(byRequest(b)));
    assert.deepEqual(sorted(ours), sorted(theirs));
    assert.deepEqual(ours.said, theirs.said);
    assert.deepEqual([ours.origin, ours.acted], [theirs.origin, theirs.acted]);
    assert.deepEqual({ ...mock.METHOD_PERMISSIONS }, { ...real.BRIDGE_METHODS });
    assert.deepEqual([mock.PAGE_MAX_HEIGHT, mock.MAX_ERROR_REPORTS], [real.DEFAULT_MAX_HEIGHT, real.MAX_ERROR_REPORTS]);
});

const CALLS = [
    ['getTasks'], ['getTasks', { filter: { ProjectID: TASK, statusType: ['active'], AssigneeUserId: 'someone' }, limit: 5 }], ['getTasks', { filter: null, limit: '7' }],
    ['getTasks', { filter: [] }], ['getTasks', { filter: 'x' }], ['getTasks', { filter: { $where: '1' } }],
    ['getTasks', { filter: { _id: 'short' } }], ['getTasks', { filter: { _id: { $ne: null } } }], ['getTasks', { filter: { sprintId: [TASK, 5] } }],
    ['getTasks', { filter: { AssigneeUserId: 'x'.repeat(201) } }], ['getTasks', { filter: { statusType: Array(101).fill('active') } }],
    ['getTasks', { limit: 0 }], ['getTasks', { limit: 1.5 }], ['getTasks', { limit: 'many' }], ['getTasks', { limit: null }], ['getTasks', { limit: 5000 }], ['getTasks', []],
    ['getProjects'], ['getProjects', { filter: { ProjectName: 'x' } }], ['getUsers'], ['getUsers', { filter: { name: 'x' } }],
    ['getComments'], ['getComments', { filter: { taskId: 5 } }], ['getComments', { filter: { taskId: TASK } }], ['getComments', { filter: { taskId: TASK, userId: 'x' } }],
    ['getConfig'], ['getData'], ['getData', { key: 'a b' }], ['getData', { key: 'a', scope: 'team' }], ['getData', { key: 'never-saved' }], ['getData', { key: 'x'.repeat(201) }],
    ['setData', { key: 'a' }], ['setData', { key: 'a', value: null }], ['setData', { key: 'a', value: 'x'.repeat(1024 * 1024) }], ['setData', { key: '', value: 1 }],
    ['listData'], ['listData', { prefix: 'a b' }], ['listData', { prefix: 5 }], ['deleteData', { key: '' }], ['deleteData', { key: 'a', scope: null }],
    ['getSettings'], ['toString'], [undefined],
];

const outcomeOf = async (call) => {
    try {
        await call();
        return 'answered';
    } catch ({ code, message }) {
        return `${code}: ${message}`;
    }
};

const mockApi = (workspace, permissions, config = {}) => createMockApi({ workspace, appData: createAppData(), current: () => ({ manifest: { ...FULL_MANIFEST, permissions }, config }) });

test('the mock server refuses the same calls as the one of AlianHub, in the same words', async () => {
    const workspace = createWorkspace();
    const call = mockApi(workspace, VALID_PERMISSIONS);
    const plugin = { pluginId: FULL_MANIFEST.id, status: 'active', permissions: VALID_PERMISSIONS };
    const answered = new Set();
    for (const [method, args] of CALLS) {
        const theirs = await outcomeOf(() => callBridge({ companyId: workspace.companyId, uid: workspace.userId, plugin, method, args }));
        assert.equal(await outcomeOf(() => call(method, args)), theirs, `${method} ${JSON.stringify(args)?.slice(0, 80)}`);
        if (theirs === 'answered') answered.add(method);
    }
    assert.deepEqual([...answered].sort(), [...BRIDGE_METHODS].sort());
    assert.deepEqual(Object.keys(mock.METHOD_PERMISSIONS).sort(), [...BRIDGE_METHODS].sort());
});

test('the mock server refuses every call the manifest has no permission for', async () => {
    const workspace = createWorkspace();
    const args = { key: 'a', value: 1, filter: { taskId: TASK } };
    for (const [method, needs] of Object.entries(mock.METHOD_PERMISSIONS)) {
        const others = VALID_PERMISSIONS.filter((permission) => permission !== needs);
        const expected = needs ? `permission_denied: Plugin "my-app" lacks permission: ${needs}` : 'answered';
        assert.equal(await outcomeOf(() => mockApi(workspace, others)(method, args)), expected);
        assert.equal(await outcomeOf(() => mockApi(workspace, [])(method, args)), expected);
    }
    const plugin = { pluginId: FULL_MANIFEST.id, status: 'active', permissions: [] };
    for (const method of ['getTasks', 'getProjects', 'getUsers', 'getData', 'setData', 'deleteData', 'listData']) {
        const theirs = await outcomeOf(() => callBridge({ companyId: workspace.companyId, uid: workspace.userId, plugin, method, args: { key: 'a', value: 1 } }));
        assert.equal(await outcomeOf(() => mockApi(workspace, [])(method, { key: 'a', value: 1 })), theirs);
    }
});

test('answers with the shapes AlianHub has, filtered and limited', () => {
    const workspace = createWorkspace();
    const call = mockApi(workspace, VALID_PERMISSIONS, { more: 1 });
    const open = call('getTasks', { filter: { AssigneeUserId: workspace.userId, statusType: ['default_active', 'active'] } });
    assert.ok(open.length > 0 && open.length < workspace.tasks.length);
    assert.ok(open.every((task) => task.AssigneeUserId.includes(workspace.userId) && task.statusType !== 'close'));
    assert.deepEqual(Object.keys(open[0]), ['_id', 'TaskName', 'TaskKey', 'ProjectID', 'sprintId', 'status', 'statusType', 'AssigneeUserId', 'DueDate', 'Task_Priority', 'createdAt', 'updatedAt']);
    assert.equal(call('getTasks', { limit: 2 }).length, 2);
    assert.deepEqual(call('getUsers', { filter: { userId: workspace.userId } }), [{ userId: workspace.userId, name: 'Alex Example', roleType: 1 }]);
    assert.deepEqual(call('getComments', { filter: { taskId: TASK } }).map(({ taskId }) => taskId), [TASK, TASK]);
    assert.deepEqual(call('getConfig'), { showDone: false, more: 1 });
});

test('app data is kept per key and per scope, within the limits', () => {
    const changed = [];
    const data = createAppData({ maxKeys: 2, maxValueBytes: 20, onCompanyChange: (key) => changed.push(key) });
    const saved = data.setData({ key: 'a.1', value: { n: 1 } });
    assert.deepEqual({ ...saved, updatedAt: '' }, { key: 'a.1', scope: 'company', size: 7, updatedAt: '' });
    data.setData({ key: 'a.1', value: 'mine', scope: 'user' });
    assert.deepEqual(data.getData({ key: 'a.1' }).value, { n: 1 });
    assert.equal(data.getData({ key: 'a.1', scope: 'user' }).value, 'mine');

    data.setData({ key: 'a.0', value: 0 });
    assert.deepEqual(data.listData({ prefix: 'a.' }).map(({ key, size }) => [key, size]), [['a.0', 1], ['a.1', 7]]);
    assert.throws(() => data.setData({ key: 'b', value: 1 }), { code: 'quota_exceeded', message: 'This app may keep at most 2 keys here.' });
    assert.throws(() => data.setData({ key: 'a.1', value: 'é'.repeat(20) }), { code: 'quota_exceeded', message: 'A value may be at most 20 bytes.' });
    assert.deepEqual(data.deleteData({ key: 'a.0' }), { key: 'a.0', scope: 'company', deleted: true });
    assert.equal(data.deleteData({ key: 'a.0' }).deleted, false);
    assert.equal(data.getData({ key: 'a.0' }), null);
    assert.deepEqual(changed, ['a.1', 'a.0', 'a.0']);
});

test('widget answers are checked as AlianHub checks them', async () => {
    const counters = [{ value: 12, label: 'Open', unit: '%', trend: -3 }, { value: 1, label: 'x'.repeat(61), unit: 'x'.repeat(13), trend: 'up' }, { value: '12' }, { value: NaN }, {}, null, 'text'];
    for (const answer of counters) {
        assert.deepEqual(await outcomeOf(() => counterOf(answer)), await outcomeOf(() => checkCounter(answer)));
        if (await outcomeOf(() => checkCounter(answer)) === 'answered') assert.deepEqual(counterOf(answer), { type: 'counter', ...checkCounter(answer) });
    }
    const series = [{ name: 'Done', values: [1, 2] }];
    const charts = [
        [{ labels: ['a', 'b'], series }], [{ labels: ['a', 2], series }, 'line'], [{ chartType: 'gauge', labels: ['a', 'b'], series }, 'area'], [{ chartType: 'pie', labels: ['a', 'b'], series }],
        [{ labels: ['a', 'b'], series: [...series, ...series] }, 'pie'], [{ labels: [], series }], [{ labels: ['a'], series }], [{ labels: ['a', 'b'], series: [] }],
        [{ labels: ['a', 'b'], series: Array(6).fill(series[0]) }], [{ labels: ['a', 'b'], series: [{ values: ['1', 2] }] }], [{ labels: Array(51).fill('a'), series }], [null], ['text'],
    ];
    for (const [answer, declared] of charts) {
        assert.deepEqual(await outcomeOf(() => chartOf(answer, declared)), await outcomeOf(() => checkChart(answer, declared)));
        if (await outcomeOf(() => checkChart(answer, declared)) === 'answered') assert.deepEqual(chartOf(answer, declared), { type: 'chart', ...checkChart(answer, declared) });
    }
});
