import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startDev } from '../../plugin-sdk/cli/dev/index.js';
import { validateForStore } from '../../plugin-sdk/src/manifest.js';
import { makeFolder } from '../../plugin-sdk/test/support/folder.js';
import { main } from '../src/main.js';
import { TEMPLATES } from '../src/templates.js';

const run = promisify(execFile);
const pathOf = (path) => fileURLToPath(new URL(path, import.meta.url));
const readJson = async (...path) => JSON.parse(await readFile(join(...path), 'utf8'));
const exists = (path) => stat(path).then(() => true, () => false);

function terminal({ isTTY = false } = {}) {
    const input = Object.assign(new PassThrough(), { isTTY });
    const output = new PassThrough();
    let text = '';
    output.on('data', (chunk) => { text += chunk; });
    return { streams: { input, output, errors: output }, input, output, text: () => text };
}

async function create(...args) {
    const { streams, text } = terminal();
    return { code: await main(args, streams), text: text() };
}

for (const template of Object.keys(TEMPLATES)) {
    test(`an app from the template ${template} is valid and runs in the mock AlianHub at once`, async (t) => {
        let dev = null;
        const parent = await makeFolder(t, {}, () => dev?.close());
        const folder = join(parent, 'my-app');
        const { code, text } = await create(folder, '--template', template);
        assert.equal(code, 0, text);
        assert.match(text, /npm install\n\s+npm run dev/);

        const manifest = await readJson(folder, 'manifest.json');
        assert.deepEqual(validateForStore(manifest), { valid: true, errors: [], warnings: [] });
        assert.deepEqual([manifest.id, manifest.name], ['my-app', 'My app']);
        assert.match(await readFile(join(folder, 'README.md'), 'utf8'), /^# My app\n/);
        assert.match(await readFile(join(folder, '.gitignore'), 'utf8'), /^node_modules\/$/m);

        dev = await startDev({ folder, port: 0, env: process.env });
        const { result } = await (await fetch(new URL('/api/app', dev.url))).json();
        assert.deepEqual(result.problems, []);
        const place = result.app.page || result.app.taskPanel;
        if (place) assert.match(await (await fetch(place.url)).text(), /<script type="module" src="app.js">/);
        else assert.equal(result.app.webhooks.url, 'http://localhost:8787/webhook');
    });
}

test('the flags end up everywhere they belong', async (t) => {
    const parent = await makeFolder(t, {});
    const folder = join(parent, 'team-notes');
    const { code } = await create(folder, '--template', 'app', '--name', 'Team notes & more', '--url', 'https://notes.example.org/app');
    assert.equal(code, 0);
    const manifest = await readJson(folder, 'manifest.json');
    assert.deepEqual([manifest.id, manifest.name, manifest.sidebar.label, manifest.appUrl], ['team-notes', 'Team notes & more', 'Team notes & more', 'https://notes.example.org/app/']);
    assert.deepEqual(await readJson(folder, 'alianhub.dev.json'), { map: { 'https://notes.example.org/app/': './public/' } });
    const { name, scripts, devDependencies } = await readJson(folder, 'package.json');
    assert.deepEqual([name, scripts.dev], ['team-notes', 'alianhub-plugin dev']);
    assert.equal(resolve(folder, devDependencies['@alianhub/plugin-sdk'].replace(/^file:/, '')), pathOf('../../plugin-sdk'));
    assert.equal(await readFile(join(folder, '.npmrc'), 'utf8'), 'install-links=true\n');
});

test('a folder that holds something is left alone', async (t) => {
    const folder = await makeFolder(t, { 'my-app/.keep': '', 'taken-file': '' });
    const refused = await create(join(folder, 'my-app'));
    assert.equal(refused.code, 1);
    assert.match(refused.text, /is not empty/);
    assert.deepEqual(await readdir(join(folder, 'my-app')), ['.keep']);
    assert.match((await create(join(folder, 'taken-file'))).text, /cannot be used: ENOTDIR/);
});

test('what cannot be right is refused before anything is made', async (t) => {
    const parent = await makeFolder(t, {});
    const cases = [
        [['My-App'], /cannot be the id/], [['ab'], /cannot be the id/], [['my_app'], /cannot be the id/], [['x'.repeat(61)], /cannot be the id/], [['alianhub-notes'], /official apps/],
        [['my-app', '--template', 'game'], /no template "game"/], [['my-app', '--template', 'constructor'], /no template/],
        [['my-app', '--name', ' '], /1 to 60 characters/], [['my-app', '--name', 'x'.repeat(61)], /1 to 60 characters/], [['my-app', '--name', 'two\nlines'], /one line/],
        [['my-app', '--url', 'http://my-app.example.com'], /takes an https address/], [['my-app', '--url', 'https://my-app.example.com/?a=1'], /takes an https address/],
        [['my-app', '--url', 'https://name:word@my-app.example.com'], /takes an https address/], [['my-app', '--url', 'my-app'], /takes an https address/],
        [['my', 'app'], /Name one folder/], [['my-app', '--force'], /Unknown option '--force'/],
    ];
    for (const [[name, ...rest], message] of cases) {
        const { code, text } = await create(join(parent, name), ...rest);
        assert.equal(code, 1, name);
        assert.match(text, message);
    }
    assert.deepEqual(await readdir(parent), []);
    const { code, text } = await create();
    assert.deepEqual([code, /Name the folder/.test(text)], [1, true]);
});

test('asks in a terminal for what the flags leave out, and again after an answer it cannot use', async (t) => {
    const parent = await makeFolder(t, {});
    const { streams, input, output, text } = terminal({ isTTY: true });
    const answers = [
        ['Folder of the new app (my-app): ', join(parent, 'My App')], ['Folder of the new app (my-app): ', join(parent, 'task-notes')],
        ['Template (app): ', 'nothing'], ['Template (app): ', '2'], ['Name people see (Task notes): ', ''],
    ];
    let seen = 0;
    output.on('data', () => {
        const [question, answer] = answers[0] || [];
        if (question && text().indexOf(question, seen) >= 0) {
            seen = text().length;
            answers.shift();
            setImmediate(() => input.write(`${answer}\n`));
        }
    });
    assert.equal(await main([], streams), 0, text());
    assert.match(text(), /cannot be the id[\s\S]*There is no template "nothing"/);
    const manifest = await readJson(parent, 'task-notes', 'manifest.json');
    assert.deepEqual([manifest.name, Boolean(manifest.entryPoints.taskPanel)], ['Task notes', true]);

    const all = terminal({ isTTY: true });
    assert.equal(await main([join(parent, 'other-app'), '--template', 'webhook', '--name', 'Other'], all.streams), 0);
    assert.doesNotMatch(all.text(), /Template/);

    const left = terminal({ isTTY: true });
    const leaving = main([], left.streams);
    left.input.end();
    assert.equal(await leaving, 1);
    assert.match(left.text(), /Nothing was made/);
});

test('works on its own, as npm would install it', async (t) => {
    const parent = await makeFolder(t, {});
    for (const part of ['bin', 'src', 'templates', 'package.json']) await cp(pathOf(`../${part}`), join(parent, 'package', part), { recursive: true });
    const { stdout } = await run(process.execPath, [join(parent, 'package/bin/create-alianhub-plugin.js'), 'my-app'], { cwd: parent });
    assert.match(stdout, /^My app is ready[\s\S]*\n {2}cd my-app\n/);
    const { version } = await readJson(pathOf('../package.json'));
    assert.equal((await readJson(parent, 'my-app/package.json')).devDependencies['@alianhub/plugin-sdk'], `^${version}`);
    assert.equal(version, (await readJson(pathOf('../../plugin-sdk/package.json'))).version);
    assert.equal(await exists(join(parent, 'my-app/public/alianhub.js')), true);
    assert.equal(await exists(join(parent, 'my-app/.npmrc')), false);
});

test('the copies of the developer kit are up to date', async () => {
    await run(process.execPath, [pathOf('../scripts/copySdk.mjs'), '--check']);
});

test('no template builds HTML from text', async () => {
    const files = (await readdir(pathOf('../templates'), { recursive: true })).filter((file) => /\.(js|html)$/.test(file));
    assert.ok(files.length > 6);
    for (const file of files) {
        const code = await readFile(pathOf(`../templates/${file.replace(/\\/g, '/')}`), 'utf8');
        assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|document\.write|DOMParser|\beval\(|new Function/, file);
    }
});
