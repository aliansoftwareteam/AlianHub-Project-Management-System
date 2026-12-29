import assert from 'node:assert/strict';
import { readFile, symlink } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startDev } from '../cli/dev/index.js';
import { verifyWebhook } from '../src/server.js';
import { alianHub } from './support/alianhub.js';
import { listen, makeFolder, writeFiles } from './support/folder.js';
import { FULL_MANIFEST, SLOW_SETTING } from './support/manifests.js';

const APP = {
    'manifest.json': FULL_MANIFEST,
    'alianhub.dev.json': { map: { 'https://my-app.dev/app/': './public/' } },
    'public/index.html': '<!doctype html><title>My app</title>',
    'public/app.js': 'export default 1;',
    'public/deep/index.html': 'deep',
    'public/.env': 'SECRET=1',
    'public/.git/config': 'SECRET=2',
    '.env': 'SECRET=3',
    'server.js': 'SECRET=4',
};

async function run(t, files, options = {}) {
    let dev = null;
    const lines = [];
    const folder = await makeFolder(t, files, () => dev?.close());
    dev = await startDev({ folder, port: 0, env: {}, out: (line) => lines.push(line), ...options });
    const ask = async (path, body, headers = {}) => {
        const response = await fetch(new URL(path, dev.url), body ? { method: 'POST', body: JSON.stringify(body), headers } : {});
        return response.json();
    };
    const call = async (method, args) => (await ask('/api/bridge', { method, args }));
    return { folder, dev, lines, ask, call };
}

/* fetch() would tidy the path before it is sent. */
const get = (origin, path, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
    const { hostname, port } = new URL(origin);
    httpRequest({ hostname, port, path, method, headers }, (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject).end();
});

/** What the page hears about changes, as an async queue. */
async function openEvents(t, dev) {
    const stop = new AbortController();
    t.after(() => stop.abort());
    const response = await fetch(new URL('/api/events', dev.url), { signal: stop.signal });
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    const queue = [];
    let text = '';
    return async function next() {
        while (!queue.length) {
            text += (await reader.read()).value;
            const parts = text.split('\n\n');
            text = parts.pop();
            queue.push(...parts.filter((part) => part.startsWith('data: ')).map((part) => JSON.parse(part.slice(6))));
        }
        return queue.shift();
    };
}

test('serves the app under the path it has on the internet, on an origin of its own', async (t) => {
    const { dev, ask } = await run(t, APP);
    const { result } = await ask('/api/app');
    assert.equal(result.app.page.url, `${dev.filesOrigin}/app/`);
    assert.equal(result.app.taskPanel.url, `${dev.filesOrigin}/app/task.html`);
    assert.notEqual(new URL(dev.url).origin, dev.filesOrigin);

    const page = await get(dev.filesOrigin, '/app/?projectId=1');
    assert.equal(page.status, 200);
    assert.equal(page.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal((await get(dev.filesOrigin, '/app/app.js')).headers['content-type'], 'text/javascript; charset=utf-8');
    assert.equal((await get(dev.filesOrigin, '/app/deep')).headers.location, '/app/deep/');
    assert.equal((await get(dev.filesOrigin, '/app/app.js', { method: 'HEAD' })).text, '');
    assert.equal((await get(dev.filesOrigin, '/app/', { method: 'POST' })).status, 405);
});

test('never serves a file outside the folder, or one that starts with a dot', async (t) => {
    const { dev, folder } = await run(t, APP);
    const outside = await makeFolder(t, { 'secret.txt': 'SECRET=5' });
    await symlink(outside, join(folder, 'public', 'linked'), 'junction');
    await symlink(join(folder, 'server.js'), join(folder, 'public', 'linked.js')).catch((error) => assert.equal(error.code, 'EPERM'));

    const paths = [
        '/app/../server.js', '/app/../../server.js', '/app/deep/../../server.js', '/app/%2e%2e/server.js', '/app/%2e%2e%2fserver.js', '/app/..%2fserver.js', '/app/..%5cserver.js',
        '/app/..\\server.js', '/app/%252e%252e/server.js', '/app/....//server.js', '/app//../server.js', '/app/.env', '/app/%2eenv', '/app/.git/config', '/app/deep/../.env', '/app/.',
        '/app/linked/secret.txt', '/app/linked.js', '/app/app.js%00.html', '/app/app.js::$DATA', '/app/C:/Windows/win.ini', `/app/${encodeURIComponent(join(outside, 'secret.txt'))}`,
        '/server.js', '/manifest.json', '/.env', '/app/%zz', '/', '//app/app.js', 'http://example.com/app/app.js',
    ];
    for (const path of paths) {
        const { status, text } = await get(dev.filesOrigin, path);
        assert.equal(status, 404, path);
        assert.doesNotMatch(text, /SECRET/, path);
    }
});

test('answers only on this computer, and only under its own address', async (t) => {
    const { dev } = await run(t, APP);
    const other = Object.values(networkInterfaces()).flat().find(({ family, internal }) => family === 'IPv4' && !internal);
    await Promise.all([[dev.url, '/'], [dev.filesOrigin, '/app/']].map(async ([origin, path]) => {
        const { port } = new URL(origin);
        assert.equal((await get(origin, path, { headers: { Host: `localhost:${port}` } })).status, 200);
        assert.equal((await get(origin, path, { headers: { Host: `rebound.example.com:${port}` } })).status, 403);
        if (other) await assert.rejects(get(`http://${other.address}:${port}`, path));
    }));
    const call = { method: 'POST', headers: { Origin: dev.filesOrigin } };
    assert.equal((await get(dev.url, '/api/bridge', call)).status, 403);
    assert.equal((await get(dev.url, '/api/webhook', call)).status, 403);
    assert.equal((await get(dev.url, '/api/app')).headers['access-control-allow-origin'], undefined);
});

test('answers bridge calls with the permissions of the manifest, and follows it when it changes', async (t) => {
    const { call, folder, dev } = await run(t, APP);
    assert.equal((await call('getProjects')).error.code, 'permission_denied');
    assert.equal((await call('getTasks', { limit: 1 })).result.length, 1);
    assert.equal((await call('getTasks', { limit: 0 })).error.code, 'invalid_request');
    assert.equal((await call('getSecrets')).error.code, 'unknown_method');

    const next = await openEvents(t, dev);
    await writeFiles(folder, { 'manifest.json': { ...FULL_MANIFEST, permissions: ['projects:read'] } });
    assert.deepEqual(await next(), { type: 'reload-app' });
    assert.equal((await call('getProjects')).result.length, 3);
    assert.equal((await call('getTasks')).error.code, 'permission_denied');
});

test('app data lasts until the server stops, and every open frame hears of a change', async (t) => {
    const first = await run(t, APP);
    const next = await openEvents(t, first.dev);
    await first.call('setData', { key: 'board', value: { open: true } });
    assert.deepEqual(await next(), { type: 'data-changed', key: 'board' });
    assert.deepEqual((await first.call('getData', { key: 'board' })).result.value, { open: true });
    const second = await run(t, APP);
    assert.equal((await second.call('getData', { key: 'board' })).result, null);
});

test('loads the app again when a file changes, and not when one is only read', async (t) => {
    const { dev, folder } = await run(t, APP);
    const next = await openEvents(t, dev);
    await get(dev.filesOrigin, '/app/app.js');
    await readFile(join(folder, 'public/app.js'));
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    await writeFiles(folder, { 'public/app.js': 'export default 22;' });
    assert.deepEqual(await next(), { type: 'reload-frames' });
    assert.match((await get(dev.filesOrigin, '/app/app.js')).text, /22/);
    await writeFiles(folder, { 'public/new.html': 'new' });
    assert.deepEqual(await next(), { type: 'reload-frames' });
});

test('keeps the last app that worked while the manifest has a problem', async (t) => {
    const { dev, folder, ask, lines } = await run(t, APP);
    const next = await openEvents(t, dev);
    await writeFiles(folder, { 'manifest.json': '{ "id": ' });
    await next();
    const broken = (await ask('/api/app')).result;
    assert.match(broken.problems.join(), /manifest\.json is not valid JSON/);
    assert.equal(broken.app.id, 'my-app');
    assert.match(lines.join(), /is not valid JSON/);

    await writeFiles(folder, { 'manifest.json': { ...FULL_MANIFEST, name: 'Better' } });
    await next();
    assert.deepEqual([(await ask('/api/app')).result.problems, (await ask('/api/app')).result.app.name], [[], 'Better']);
});

test('starts with a manifest that has problems and shows what they are', async (t) => {
    const manifest = { ...FULL_MANIFEST, settingsPanel: { label: 'Settings', fields: [SLOW_SETTING] } };
    const { ask, call } = await run(t, { 'manifest.json': manifest });
    const { result } = await ask('/api/app');
    assert.equal(result.app, null);
    assert.deepEqual(result.problems, ['settingsPanel.fields[0].pattern takes too long to check']);
    assert.equal((await call('getConfig')).error.code, 'not_active');
    assert.equal((await ask('/api/widget?key=open')).error.code, 'not_active');
    assert.equal((await ask('/api/webhook', { event: 'plugin.test' })).error.code, 'not_active');
});

test('sends each event of the manifest signed, with the fields and headers of AlianHub', async (t) => {
    const receiver = await listen(t, () => ({ text: 'thanks' }));
    const manifest = { ...FULL_MANIFEST, permissions: ['tasks:read', 'comments:read', 'projects:read'], hooks: { ...FULL_MANIFEST.hooks, events: ['task.created', 'task.status_changed', 'project.created', 'comment.created', 'page.updated'] } };
    const { ask, dev } = await run(t, { ...APP, 'manifest.json': manifest, 'alianhub.dev.json': { map: { 'https://api.my-app.dev/': `${receiver.origin}/` } } });
    const { webhooks } = (await ask('/api/app')).result.app;
    assert.deepEqual(webhooks.events, ['plugin.test', 'task.created', 'task.status_changed', 'comment.created', 'page.updated']);

    for (const event of webhooks.events) assert.equal((await ask('/api/webhook', { event })).result.answer, 'thanks');
    const bodies = receiver.requests.map(({ headers, body, method, url }) => {
        const parsed = JSON.parse(body);
        assert.deepEqual([method, url], ['POST', '/webhook']);
        assert.equal(verifyWebhook({ secret: dev.secret, body, signature: headers['x-alianhub-signature'] }), true);
        assert.deepEqual([headers['user-agent'], headers['x-alianhub-event'], headers['x-alianhub-plugin'], headers['x-alianhub-delivery'], headers['x-alianhub-delivery-attempt']],
            ['AlianHub-Plugins/1.0', parsed.event, 'my-app', parsed.deliveryId, '1']);
        assert.deepEqual(Object.keys(parsed), ['deliveryId', 'event', 'occurredAt', 'pluginId', 'companyId', 'actor', 'entity', 'scope', 'data', 'changedFields', 'previous']);
        return parsed;
    });

    const { trimTask, trimComment, trimPage } = alianHub('event/domainEventBus.js');
    const [sent, created, changed, comment, page] = bodies;
    assert.deepEqual(sent.data, { message: 'A test delivery from AlianHub.' });
    assert.deepEqual(changed.data, trimTask(changed.data));
    assert.deepEqual(changed.previous, trimTask(changed.previous));
    assert.notEqual(changed.previous.statusType, changed.data.statusType);
    assert.deepEqual([created.previous, created.changedFields], [null, []]);
    assert.deepEqual(comment.data, trimComment(comment.data));
    assert.deepEqual(page.data, trimPage(page.data));

    assert.equal((await ask('/api/webhook', { event: 'task.updated' })).error.code, 'invalid_request');
    assert.equal((await ask('/api/webhook', { event: 'project.created' })).error.code, 'invalid_request');
});

test('never sends a webhook or asks for a widget anywhere but on this computer', async (t) => {
    const { ask } = await run(t, APP);
    assert.equal((await ask('/api/webhook', { event: 'plugin.test' })).error.code, 'not_local');
    assert.equal((await ask('/api/widget?key=open')).error.code, 'not_local');
});

test('asks the server of the app for its numbers', async (t) => {
    let answer = { json: { value: 12, unit: 'tasks' } };
    const receiver = await listen(t, () => answer);
    const { ask, dev } = await run(t, { ...APP, 'alianhub.dev.json': { map: { 'https://api.my-app.dev/': `${receiver.origin}/` } } });
    assert.deepEqual((await ask('/api/widget?key=open')).result, { type: 'counter', value: 12, label: '', unit: 'tasks', trend: null });
    const [{ headers, body, url }] = receiver.requests;
    assert.deepEqual([url, headers['x-alianhub-event'], headers['x-alianhub-widget'], headers.accept], ['/open', 'widget.data', 'open', 'application/json']);
    assert.deepEqual(Object.keys(JSON.parse(body)), ['event', 'pluginId', 'companyId', 'widgetKey', 'requestedAt']);
    assert.equal(verifyWebhook({ secret: dev.secret, body, signature: headers['x-alianhub-signature'] }), true);

    answer = { json: { value: 'twelve' } };
    assert.equal((await ask('/api/widget?key=open')).error.code, 'widget_invalid');
    answer = { status: 302, headers: { Location: '/elsewhere' } };
    assert.equal((await ask('/api/widget?key=open')).error.message, 'The plugin answered 302');
    assert.equal((await ask('/api/widget?key=board')).error.code, 'not_a_data_widget');
    assert.equal((await ask('/api/widget?key=nope')).error.code, 'not_found');
});

test('runs the server of the app without the developer key, and again after a change', async (t) => {
    const script = (word) => `console.log('${word}', process.env.ALIANHUB_WEBHOOK_SECRET, process.env.ALIANHUB_DEVELOPER_KEY ?? 'no key'); setInterval(() => {}, 1000);`;
    const { folder, lines } = await run(t, { ...APP, 'alianhub.dev.json': { map: { 'https://my-app.dev/app/': './public/' }, server: 'server.js' }, 'server.js': script('first') }, {
        env: { ...process.env, ALIANHUB_DEVELOPER_KEY: 'ahd_never', ALIANHUB_WEBHOOK_SECRET: 'chosen' },
    });
    const line = async (text) => {
        for (let i = 0; i < 200 && !lines.includes(text); i += 1) await new Promise((resolve) => { setTimeout(resolve, 25); });
        assert.ok(lines.includes(text), `${text} in ${lines}`);
    };
    await line('[server] first chosen no key');
    await writeFiles(folder, { 'server.js': script('second') });
    await line('[server] second chosen no key');
    await writeFiles(folder, { 'public/app.js': 'export default 3;' });
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    assert.equal(lines.filter((one) => one.startsWith('[server] second')).length, 1);
});

test('says what is wrong with alianhub.dev.json', async (t) => {
    const cases = [
        [{ map: [] }, /map must be an object/],
        [{ map: { 'my-app.dev/': './public/' } }, /must be a web address/],
        [{ map: { 'https://my-app.dev/app': './public/' } }, /ends with "\/"/],
        [{ map: { 'https://my-app.dev/app/': '../' } }, /outside this folder/],
        [{ map: { 'https://my-app.dev/app/': './nowhere/' } }, /does not exist/],
        [{ map: { 'https://my-app.dev/app/': './server.js' } }, /must name a folder/],
        [{ map: { 'https://my-app.dev/app/': 'https://example.com/' } }, /on this computer/],
        [{ map: { 'https://a.dev/x/': './public/', 'https://b.dev/x/': './public/deep/' } }, /same path/],
        [{ server: '.env' }, /outside this folder or hidden/],
        [{ config: 5 }, /config must be an object/],
        [{ ports: 5 }, /no setting called ports/],
    ];
    for (const [settings, message] of cases) {
        await assert.rejects(run(t, { ...APP, 'alianhub.dev.json': settings }), message);
    }
});

test('two apps can run at once, and a chosen port that is taken is an error', async (t) => {
    const first = await run(t, APP, { port: undefined });
    const second = await run(t, APP, { port: undefined });
    assert.notEqual(first.dev.url, second.dev.url);
    await assert.rejects(run(t, APP, { port: Number(new URL(first.dev.url).port) }), /is in use/);
});
