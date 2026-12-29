import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { main } from '../cli/main.js';
import { listen, makeFolder } from './support/folder.js';
import { FULL_MANIFEST } from './support/manifests.js';

const KEY = 'ahd_test-key-0123456789';
const BASE = '/api/marketplace/v1';
const CHECKS = [{ name: 'manifest', result: 'pass', messages: [] }, { name: 'permissions', result: 'warn', messages: ['It can change data: data:write.'] }];
const SUBMISSION = { id: 'asb_1', pluginId: 'my-app', version: '1.2.0', status: 'submitted', checks: CHECKS, decision: null };
const ok = (data, status = 200) => ({ status, json: { status: true, statusText: 'OK', data } });
const refuse = (status, statusText, data) => ({ status, json: { status: false, statusText, data } });

async function cli(args, env = {}) {
    const lines = [];
    const code = await main(args, { env, out: (line) => lines.push(line), err: (line) => lines.push(line) });
    const text = lines.join('\n');
    assert.ok(!text.includes(KEY), 'the key was printed');
    return { code, text };
}

async function withStore(t, answer) {
    const store = await listen(t, answer);
    return { ...store, env: { ALIANHUB_DEVELOPER_KEY: KEY, ALIANHUB_STORE_URL: `${store.origin}${BASE}/` } };
}

test('submit sends the manifest as it is, with the key in a header and the notes of this version', async (t) => {
    const { requests, env } = await withStore(t, () => ok(SUBMISSION, 201));
    const folder = await makeFolder(t, { 'manifest.json': FULL_MANIFEST, 'alianhub.dev.json': { map: { 'https://my-app.dev/app/': 'http://localhost:5173/' } }, 'notes.md': 'From a file\n' });
    const { code, text } = await cli(['submit', folder], env);
    assert.equal(code, 0);
    assert.match(text, /my-app 1\.2\.0: submitted\. The automated checks are running\./);
    assert.match(text, /permissions: warn\n\s+It can change data/);
    assert.match(text, /alianhub-plugin status asb_1/);

    const [{ method, url, headers, body }] = requests;
    assert.deepEqual([method, url, headers.authorization], ['POST', `${BASE}/submissions`, `Bearer ${KEY}`]);
    assert.deepEqual(JSON.parse(body), { manifest: FULL_MANIFEST, releaseNotes: 'Widgets.', reviewNotes: '' });
    assert.doesNotMatch(body, /localhost/);

    await cli(['submit', folder, '--notes', 'Typed', '--review-notes', 'Sign in as demo'], env);
    await cli(['submit', folder, '--notes-file', `${folder}/notes.md`], env);
    const notes = requests.slice(1).map((request) => JSON.parse(request.body)).map(({ releaseNotes, reviewNotes }) => [releaseNotes, reviewNotes]);
    assert.deepEqual(notes, [['Typed', 'Sign in as demo'], ['From a file', '']]);
});

test('submit sends nothing when the manifest or the notes are not ready', async (t) => {
    const { requests, env } = await withStore(t, () => ok(SUBMISSION));
    const local = await makeFolder(t, { 'manifest.json': { ...FULL_MANIFEST, appUrl: 'http://localhost:5173/' } });
    const example = await makeFolder(t, { 'manifest.json': { ...FULL_MANIFEST, appUrl: 'https://my-app.example.com/' } });
    const ready = await makeFolder(t, { 'manifest.json': FULL_MANIFEST });
    const results = [
        [await cli(['submit', local], env), /Nothing was sent.*1 problem:\n\s+- appUrl must be an https address/],
        [await cli(['submit', example], env), /appUrl still uses an example address/],
        [await cli(['submit', ready, '--notes', 'x'.repeat(5001)], env), /at most 5000 characters/],
        [await cli(['submit', ready, '--review-notes', 'x'.repeat(2001)], env), /at most 2000 characters/],
        [await cli(['submit', ready, '--notes-file', `${ready}/none.md`], env), /none\.md could not be read: ENOENT/],
        [await cli(['submit', `${ready}/none`], env), /There is no manifest\.json/],
    ];
    results.forEach(([{ code, text }, message]) => {
        assert.equal(code, 1);
        assert.match(text, message);
    });
    assert.deepEqual(requests, []);
});

test('says why the store did not take a version', async (t) => {
    let answer;
    const { env } = await withStore(t, () => answer);
    const folder = await makeFolder(t, { 'manifest.json': FULL_MANIFEST });
    const cases = [
        [refuse(422, 'The manifest needs changes before it can be sent.', { code: 'manifest_invalid', errors: ['version must be higher than the live version 1.3.0'] }), /needs changes.*\n\s+- version must be higher/],
        [refuse(409, 'Already waiting.', { code: 'submission_pending', submission: { id: 'asb_0', version: '1.1.0', status: 'in_review' } }), /Already waiting\.\n\s+- version 1\.1\.0, in review: alianhub-plugin status asb_0/],
        [refuse(404, 'Another developer already uses this app id.', { code: 'app_id_taken' }), /already uses this app id/],
        [refuse(401, 'No.', { code: 'developer_key_invalid' }), /does not accept this key/],
        [{ status: 502, text: '<html>Bad gateway</html>' }, /The store answered 502\./],
        [{ status: 200, text: 'hello' }, /The store answered 200\./],
        [refuse(500, `It broke for ${KEY}\u001b[31m`, { code: 'internal_error' }), /It broke for ahd_…\[31m/],
    ];
    for (const [reply, message] of cases) {
        answer = reply;
        const { code, text } = await cli(['submit', folder], env);
        assert.equal(code, 1);
        assert.match(text, message);
    }
});

test('status shows one version, or every app of the key', async (t) => {
    const { requests, env } = await withStore(t, ({ url }) => (url.endsWith('/me')
        ? ok({ developer: { name: 'Example Ltd' }, apps: [{ pluginId: 'my-app', liveVersion: '1.1.0', status: 'in_review' }, { pluginId: 'other', liveVersion: null, status: 'blocked' }] })
        : ok({ ...SUBMISSION, status: 'rejected', decision: { reason: 'The page asks for a password.', at: '2026-01-01T00:00:00.000Z' } })));
    const one = await cli(['status', 'asb_1/../me'], env);
    assert.match(one.text, /rejected\. It was not accepted\. Change it and submit again\.\nReason: The page asks for a password\./);
    assert.equal(requests[0].url, `${BASE}/submissions/asb_1%2F..%2Fme`);
    const all = await cli(['status'], env);
    assert.match(all.text, /Apps of Example Ltd:\n\s+- my-app: in review, 1\.1\.0 is live\n\s+- other: blocked, nothing is live/);
});

test('the key comes from the environment only and goes nowhere but the store', async (t) => {
    const elsewhere = await listen(t, () => ok(SUBMISSION));
    const { requests, env } = await withStore(t, () => ({ status: 307, headers: { Location: `${elsewhere.origin}/submissions` } }));
    const folder = await makeFolder(t, { 'manifest.json': FULL_MANIFEST });

    const redirected = await cli(['submit', folder], env);
    assert.match(redirected.text, /redirect, which is not followed/);
    assert.equal(requests.length, 1);
    assert.deepEqual(elsewhere.requests, []);

    for (const args of [['submit', folder, KEY], ['submit', folder, `--key=${KEY}`], ['status', '--key', KEY], [KEY]]) {
        const { code, text } = await cli(args, { ALIANHUB_STORE_URL: env.ALIANHUB_STORE_URL });
        assert.equal(code, 2);
        assert.match(text, /passed as an argument/);
    }
    const cases = [
        [{ ALIANHUB_STORE_URL: env.ALIANHUB_STORE_URL }, /Set ALIANHUB_DEVELOPER_KEY/],
        [{ ...env, ALIANHUB_DEVELOPER_KEY: 'my-password' }, /does not hold a developer key/],
        [{ ...env, ALIANHUB_DEVELOPER_KEY: `${KEY}\nX-Other: 1` }, /does not hold a developer key/],
        [{ ...env, ALIANHUB_STORE_URL: 'http://store.example.com/api' }, /must be an https address/],
        [{ ...env, ALIANHUB_STORE_URL: 'http://localhost.example.com/api' }, /must be an https address/],
        [{ ...env, ALIANHUB_STORE_URL: `https://${KEY}@store.example.com/api` }, /must be a plain address/],
        [{ ...env, ALIANHUB_STORE_URL: 'the store' }, /is not an address/],
    ];
    for (const [variables, message] of cases) {
        const { code, text } = await cli(['status'], variables);
        assert.equal(code, 1);
        assert.match(text, message);
        assert.doesNotMatch(text, /my-password/);
    }
    assert.equal(requests.length, 1);
});

test('a store that cannot be reached is said so', async (t) => {
    const { origin } = await listen(t, () => ok(SUBMISSION));
    const { text } = await cli(['status'], { ALIANHUB_DEVELOPER_KEY: KEY, ALIANHUB_STORE_URL: `http://127.0.0.1:1/${new URL(origin).port}` });
    assert.match(text, /could not be reached/);
});

test('validate says what is wrong, what is worth a look, and ends with the matching code', async (t) => {
    const good = await makeFolder(t, { 'manifest.json': `\uFEFF${JSON.stringify(FULL_MANIFEST)}` });
    assert.deepEqual(await cli(['validate', good]), { code: 0, text: 'my-app 1.2.0 follows the rules of the marketplace.' });
    const bad = await makeFolder(t, { 'manifest.json': { ...FULL_MANIFEST, id: 'My App', permissions: ['tasks:delete'] } });
    const { code, text } = await cli(['validate', bad]);
    assert.equal(code, 1);
    assert.match(text, /2 problems:\n\s+- id is required.*\n\s+- Unknown permissions: tasks:delete/);
    const broken = await makeFolder(t, { 'manifest.json': '{ id: 1 }' });
    assert.match((await cli(['validate', broken])).text, /manifest\.json is not valid JSON/);
});

test('explains itself, and refuses what it does not know', async () => {
    assert.match((await cli(['--help'])).text, /alianhub-plugin dev/);
    assert.match((await cli(['--version'])).text, /^\d+\.\d+\.\d+$/);
    assert.equal((await cli([])).code, 2);
    for (const args of [['publish'], ['validate', '--force'], ['validate', 'a', 'b'], ['dev', '--port', 'many'], ['constructor']]) assert.equal((await cli(args)).code, 2, args.join(' '));
    const bin = fileURLToPath(new URL('../bin/alianhub-plugin.js', import.meta.url));
    await assert.rejects(promisify(execFile)(process.execPath, [bin, 'publish']), (error) => error.code === 2 && /There is no command "publish"/.test(error.stderr));
});
