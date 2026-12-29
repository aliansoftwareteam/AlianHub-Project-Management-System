import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createContext, runInContext } from 'node:vm';
import * as client from '../src/client.js';
import { ROOT } from './support/alianhub.js';
import { CONTEXT, createPage } from './support/page.js';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const pathOf = (path) => fileURLToPath(new URL(path, import.meta.url));

test('the plain-script build is up to date and sets one global with the same names', async () => {
    await run(process.execPath, [pathOf('../scripts/build.mjs'), '--check']);

    const fake = createPage();
    const scope = createContext({ window: fake.page, setTimeout, clearTimeout });
    const before = Object.getOwnPropertyNames(scope);
    runInContext(await readFile(pathOf('../dist/alianhub.js'), 'utf8'), scope);
    assert.deepEqual(Object.getOwnPropertyNames(scope).filter((name) => !before.includes(name)), ['AlianHub']);
    assert.deepEqual(Object.keys(scope.AlianHub).sort(), Object.keys(client).sort());

    fake.hear('init', CONTEXT);
    assert.equal((await scope.AlianHub.createApp()).context.pluginId, CONTEXT.pluginId);
});

test('the types fit a small app', async () => {
    const tsc = require.resolve('typescript/bin/tsc');
    await run(process.execPath, [tsc, '--noEmit', '-p', pathOf('./types/tsconfig.json')]).catch(({ stdout }) => assert.fail(stdout));
});

test('the client has a tag for every language AlianHub has', async () => {
    const files = await readdir(new URL('frontend/src/locales/', ROOT));
    const locales = files.filter((file) => /^\w+\.js$/.test(file) && file !== 'main.js').map((file) => file.replace('.js', ''));
    assert.ok(locales.length > 1);
    locales.forEach((locale) => {
        const tag = client.languageTag(locale);
        assert.equal(new Intl.DateTimeFormat(tag).resolvedOptions().locale.split('-')[0], tag.split('-')[0], locale);
    });
});
