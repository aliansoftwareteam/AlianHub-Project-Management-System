import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AlianHubError, createApp, languageTag } from '../src/client.js';
import { CONTEXT, createPage, HOST } from './support/page.js';

const withCode = (code) => (error) => error instanceof AlianHubError && error.name === 'AlianHubError' && error.code === code;

async function open(options) {
    const fake = createPage();
    const starting = createApp({ window: fake.page, ...options });
    fake.hear('init', CONTEXT);
    return { ...fake, app: await starting };
}

test('waits for the context and gives it frozen', async () => {
    const { app, sent } = await open();
    assert.deepEqual(app.context, CONTEXT);
    assert.throws(() => { app.context.userId = 'someone-else'; }, TypeError);
    assert.deepEqual(sent, []);
});

test('refuses to start outside a frame, and stops waiting for a host that never answers', async () => {
    const alone = {};
    alone.parent = alone;
    await assert.rejects(createApp({ window: alone }), withCode('not_embedded'));
    await assert.rejects(createApp({ window: createPage().page, timeoutMs: 5 }), withCode('timeout'));
});

test('an app that starts late still gets the context AlianHub sent when the page loaded', async (t) => {
    const fake = createPage();
    globalThis.window = fake.page;
    t.after(() => { delete globalThis.window; });
    const late = await import('../src/client.js?late');
    fake.hear('init', CONTEXT);
    assert.deepEqual((await late.createApp()).context, CONTEXT);
});

test('each method asks the host under its own name and gets the answer to its own request', async () => {
    const { app, hear, sentOf } = await open();
    const methods = ['getTasks', 'getProjects', 'getUsers', 'getComments', 'getConfig', 'getData', 'setData', 'deleteData', 'listData'];
    const answers = methods.map((method) => app[method]({ key: method }));
    const calls = sentOf('api');

    assert.deepEqual(calls.map(({ payload }) => payload.method), methods);
    assert.ok(calls.every(({ target }) => target === HOST));
    assert.equal(new Set(calls.map(({ payload }) => payload.requestId)).size, methods.length);
    assert.deepEqual(calls[0].payload.args, { key: 'getTasks' });

    [...calls].reverse().forEach(({ payload }) => hear('api-response', { requestId: payload.requestId, result: `for ${payload.method}` }));
    assert.deepEqual(await Promise.all(answers), methods.map((method) => `for ${method}`));
});

test('a refused call rejects with the code and the message of AlianHub', async () => {
    const { app, hear, sentOf } = await open();
    const asked = app.getProjects();
    const error = { code: 'permission_denied', message: 'This plugin lacks permission: projects:read' };
    hear('api-response', { requestId: sentOf('api')[0].payload.requestId, error });
    await assert.rejects(asked, (thrown) => withCode('permission_denied')(thrown) && thrown.message === error.message);
});

test('a call without an answer ends with a timeout, and the late answer is ignored', async () => {
    const { app, hear, sentOf } = await open({ timeoutMs: 5 });
    await assert.rejects(app.getTasks(), withCode('timeout'));
    hear('api-response', { requestId: sentOf('api')[0].payload.requestId, result: [] });
});

test('arguments are sent as JSON, and what is not JSON is refused before it is sent', async () => {
    const { app, sentOf } = await open();
    app.setData({ key: 'when', value: { at: new Date(0), skip: undefined } }).catch(() => {});
    assert.deepEqual(sentOf('api')[0].payload.args, { key: 'when', value: { at: '1970-01-01T00:00:00.000Z' } });

    const loop = {};
    loop.self = loop;
    await assert.rejects(app.setData({ key: 'loop', value: loop }), withCode('invalid_request'));
    assert.equal(sentOf('api').length, 1);
});

test('only the parent window is heard', async () => {
    const { page, hear, emit } = createPage();
    let isStarted = false;
    const starting = createApp({ window: page }).then((app) => { isStarted = true; return app; });
    hear('init', { ...CONTEXT, userId: 'attacker' }, { source: page });
    hear('init', { ...CONTEXT, userId: 'attacker' }, { source: { postMessage() {} } });
    hear('init', { ...CONTEXT, userId: 'attacker' }, { origin: 'null' });
    emit('message', { source: page.parent, origin: HOST, data: 'alianhub:v1:init' });
    emit('message', { source: page.parent, origin: HOST, data: { type: 'alianhub:v1:init', payload: null } });
    await new Promise((resolve) => { setImmediate(resolve); });
    assert.equal(isStarted, false);

    hear('init', CONTEXT);
    assert.equal((await starting).context.userId, CONTEXT.userId);
});

test('the origin of the first context is the only one heard and the only one written to', async () => {
    const { app, hear, sentOf } = await open();
    hear('context-changed', { theme: 'dark' }, { origin: 'https://evil.example.net' });
    assert.equal(app.context.theme, 'light');

    const asked = app.getTasks();
    const { requestId } = sentOf('api')[0].payload;
    hear('api-response', { requestId, result: ['forged'] }, { origin: 'https://evil.example.net' });
    hear('api-response', { requestId, result: ['real'] });
    assert.deepEqual(await asked, ['real']);
    assert.equal(sentOf('api')[0].target, HOST);
});

test('a change of the context keeps what did not change, until the listener is removed', async () => {
    const { app, hear } = await open();
    const seen = [];
    const stop = app.onContextChange((context, previous) => seen.push([previous.theme, context.theme]));
    hear('context-changed', { projectId: 'b00000000000000000000001', locale: 'ge', theme: 'dark' });
    assert.deepEqual(app.context, { ...CONTEXT, projectId: 'b00000000000000000000001', locale: 'ge', theme: 'dark' });
    stop();
    hear('context-changed', { theme: 'light' });
    assert.deepEqual(seen, [['light', 'dark']]);
    assert.equal(app.context.theme, 'light');
});

test('tells which key of the company data changed', async () => {
    const { app, hear } = await open();
    const keys = [];
    const stop = app.onDataChange(({ key }) => keys.push(key));
    hear('data-changed', { key: 'board' });
    stop();
    hear('data-changed', { key: 'other' });
    assert.deepEqual(keys, ['board']);
});

test('opens pages of AlianHub only, and asks for a height that makes sense', async () => {
    const { app, sent } = await open();
    app.navigate('/c1/project/p1?view=board');
    app.resize(420.5);
    assert.deepEqual(sent.map(({ type, payload }) => [type, payload]), [
        ['alianhub:v1:navigate', { path: '/c1/project/p1?view=board' }],
        ['alianhub:v1:resize', { height: 420.5 }],
    ]);
    ['https://example.com', '//example.com', '/\\example.com', '/a b', '', undefined].forEach((path) => assert.throws(() => app.navigate(path), withCode('invalid_request')));
    [-1, NaN, Infinity, '20'].forEach((height) => assert.throws(() => app.resize(height), withCode('invalid_request')));
});

test('an error report always says whether the app is broken, and says no by default', async () => {
    const { app, sentOf } = await open();
    app.reportError(new TypeError('x is not a function'));
    app.reportError('The board could not be drawn', { fatal: true, source: 'board.js' });
    app.reportError({ message: 'y'.repeat(5000) }, { fatal: 'yes' });
    app.reportError(undefined);
    const payloads = sentOf('error').map(({ payload }) => payload);
    assert.deepEqual(payloads[0], { message: 'TypeError: x is not a function', fatal: false });
    assert.deepEqual(payloads[1], { message: 'The board could not be drawn', fatal: true, source: 'board.js' });
    assert.equal(payloads[2].message.length, 2000);
    assert.equal(payloads[2].fatal, false);
    assert.deepEqual(payloads[3], { message: 'Unknown error', fatal: false });
});

test('uncaught errors are reported only when asked for, never as fatal, and not without end', async () => {
    const quiet = await open();
    quiet.emit('error', { error: new Error('unseen') });
    assert.deepEqual(quiet.sent, []);

    const { emit, sentOf } = await open({ reportErrors: true });
    emit('error', { error: new RangeError('too far'), filename: 'https://app.example.com/js/board.js?v=3', lineno: 12 });
    emit('error', { message: 'Script error.', filename: '', lineno: 0 });
    emit('unhandledrejection', { reason: new Error('no answer') });
    assert.deepEqual(sentOf('error').map(({ payload }) => payload), [
        { message: 'RangeError: too far', fatal: false, source: 'board.js:12' },
        { message: 'Script error.', fatal: false },
        { message: 'no answer', fatal: false, source: 'unhandledrejection' },
    ]);
    for (let i = 0; i < 100; i += 1) emit('error', { error: new Error('again') });
    assert.equal(sentOf('error').length, 20);
});

test('an error before the context arrives is sent once the host is known', async () => {
    const { page, hear, emit, sent } = createPage();
    const starting = createApp({ window: page, reportErrors: true });
    emit('error', { error: new Error('early') });
    assert.deepEqual(sent, []);
    hear('init', CONTEXT);
    await starting;
    assert.deepEqual(sent, [{ type: 'alianhub:v1:error', payload: { message: 'early', fatal: false }, target: HOST }]);
});

test('follows the height of the page when asked to', async () => {
    const fake = createPage();
    let height = 300.2;
    let measure;
    fake.page.document.documentElement.getBoundingClientRect = () => ({ height });
    fake.page.ResizeObserver = class {
        constructor(callback) { measure = callback; }

        observe(element) { assert.equal(element, fake.page.document.documentElement); }
    };
    const starting = createApp({ window: fake.page, autoResize: true });
    fake.hear('init', CONTEXT);
    await starting;
    measure();
    measure();
    height = 640;
    measure();
    assert.deepEqual(fake.sentOf('resize').map(({ payload }) => payload.height), [301, 640]);
});

test('AlianHub language codes become tags that Intl takes', () => {
    ['en', 'ar', 'ch', 'fr', 'ge', 'gr', 'gu', 'hi', 'it', 'ja', 'ko', 'ptBr', 'ru', 'spa'].forEach((locale) => assert.ok(new Intl.DateTimeFormat(languageTag(locale)).format(new Date(0))));
    assert.equal(languageTag('ge'), 'de');
    assert.equal(languageTag(undefined), 'en');
});
