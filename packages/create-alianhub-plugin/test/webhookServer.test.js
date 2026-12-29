import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { alianHub } from '../../plugin-sdk/test/support/alianhub.js';
import { makeFolder } from '../../plugin-sdk/test/support/folder.js';
import { main } from '../src/main.js';

const { signPayload } = alianHub('Modules/Webhooks/helpers/webhookRules.js');
const SECRET = 'a-secret-for-the-test';

const freePort = () => new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
        const { port } = probe.address();
        probe.close(() => resolve(port));
    });
});

/** The server of a new webhook app, on a free port; `lines` is what it printed. */
async function start(t, env) {
    let server = null;
    const parent = await makeFolder(t, {}, () => server && new Promise((resolve) => {
        server.on('exit', resolve);
        server.kill();
    }));
    const folder = join(parent, 'my-app');
    await main([folder, '--template', 'webhook'], { input: new PassThrough(), output: new PassThrough() });
    const port = await freePort();
    const inherited = { ...process.env, PORT: String(port), ...env };
    server = spawn(process.execPath, ['server.js'], { cwd: folder, env: inherited, stdio: ['ignore', 'pipe', 'pipe'] });
    let printed = '';
    [server.stdout, server.stderr].forEach((stream) => stream.on('data', (chunk) => { printed += chunk; }));
    const until = async (text) => {
        for (let i = 0; i < 200 && !printed.includes(text); i += 1) await new Promise((resolve) => { setTimeout(resolve, 25); });
        assert.ok(printed.includes(text), `${text} in ${printed}`);
    };
    await until('Waiting for webhooks');
    const send = async (body, { signature = signPayload(SECRET, body), path = '/webhook', method = 'POST' } = {}) => {
        const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: signature ? { 'X-AlianHub-Signature': signature } : {}, body: method === 'POST' ? body : undefined });
        return response.status;
    };
    return { send, until, printed: () => printed };
}

const event = (deliveryId, more = {}) => JSON.stringify({ deliveryId, event: 'task.created', companyId: 'c1', data: { TaskKey: 'WEB-1' }, ...more });

test('takes what AlianHub signed, once, and refuses the rest', async (t) => {
    const { send, until, printed } = await start(t, { ALIANHUB_WEBHOOK_SECRET: SECRET });
    assert.equal(await send(event('d1')), 200);
    assert.equal(await send(event('d1')), 200);
    assert.equal(await send(event('d2', { event: 'task.status_changed', data: { TaskKey: 'WEB-2', statusType: 'close' }, previous: { statusType: 'active' } })), 200);
    await until('c1: WEB-2 went from active to close');
    assert.equal(printed().split('c1: WEB-1 is new').length, 2);

    assert.equal(await send(event('d3'), { signature: signPayload('another-secret', event('d3')) }), 401);
    assert.equal(await send(event('d3'), { signature: '' }), 401);
    assert.equal(await send('{ not json'), 400);
    assert.equal(await send('null'), 400);
    assert.equal(await send(event('d4', { more: 'x'.repeat(1024 * 1024) })), 413);
    assert.equal(await send('', { method: 'GET' }), 404);
    assert.equal(await send(event('d5'), { path: '/other' }), 404);
});

test('refuses everything until it has the secret, and says so', async (t) => {
    const { send, printed } = await start(t, { ALIANHUB_WEBHOOK_SECRET: '' });
    assert.match(printed(), /Set ALIANHUB_WEBHOOK_SECRET/);
    assert.equal(await send(event('d1')), 401);
});
