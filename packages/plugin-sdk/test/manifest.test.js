import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adviceFor, exampleAddresses } from '../cli/advice.js';
import * as manifestRules from '../src/manifest.js';
import { alianHub } from './support/alianhub.js';
import { FULL_MANIFEST, SLOW_SETTING, without } from './support/manifests.js';

const { addressesOf, validateForStore, validateManifest } = manifestRules;
const problemsOf = (changes) => validateForStore({ ...FULL_MANIFEST, ...changes }).errors;

test('checks a manifest with the rules AlianHub itself has', () => {
    const real = alianHub('Modules/Plugins/helpers/manifest.js');
    ['VALID_PERMISSIONS', 'VALID_CATEGORIES', 'VALID_PLUGIN_TYPES', 'VALID_HOOK_EVENTS'].forEach((name) => assert.deepEqual(manifestRules[name], real[name]));
    [FULL_MANIFEST, { id: 'Not An Id' }, { ...FULL_MANIFEST, permissions: ['tasks:delete'], hooks: ['task.gone'] }, null, 'text']
        .forEach((manifest) => assert.deepEqual(validateManifest(manifest), real.validateManifest(manifest)));
});

test('a complete manifest is ready for the store', () => {
    assert.deepEqual(validateForStore(FULL_MANIFEST), { valid: true, errors: [], warnings: [] });
    assert.deepEqual(adviceFor(FULL_MANIFEST), []);
    assert.deepEqual(addressesOf(FULL_MANIFEST).map(({ field }) => field), [
        'appUrl', 'entryPoints.taskPanel.url', 'widgets[0].dataUrl', 'widgets[1].url', 'hooks.webhookUrl', 'screenshots[0].url', 'authorUrl',
    ]);
});

test('names what the store adds to the shared rules', () => {
    assert.deepEqual(problemsOf({ id: 'ab' }), ['id must be 3 to 60 characters']);
    assert.deepEqual(problemsOf({ id: 'alianhub-notes' }), ['id may not start with alianhub-']);
    assert.deepEqual(problemsOf({ name: 'x'.repeat(61) }), ['name must be 1 to 60 characters']);
    assert.deepEqual(problemsOf({ name: 'My\napp' }), ['name must be one line of text']);
    assert.deepEqual(problemsOf({ description: 'Too short' }), ['description must be 20 to 2000 characters']);
    assert.deepEqual(problemsOf({ version: 'v1.2.0' }), ['version must be written as 1.2.3, or 1.2.3-beta.1 for an early version']);
    assert.deepEqual(problemsOf({ author: 'x'.repeat(201) }), ['author must be text of at most 200 characters']);
    assert.deepEqual(validateForStore({ ...FULL_MANIFEST, featured: true, bundled: true }).warnings, [
        'featured is set by the store, so yours is dropped', 'bundled is set by the store, so yours is dropped',
    ]);
});

test('takes only addresses the internet can reach, and names each field once', () => {
    [
        'http://my-app.dev/', 'http://localhost:4000/', 'https://localhost/', 'https://app.localhost/', 'https://hub/', 'https://hub.local/', 'https://printer.lan./',
        'https://127.0.0.1/', 'https://10.1.2.3/', 'https://192.168.1.4:8443/', 'https://169.254.169.254/', 'https://2130706433/', 'https://0x7f.1/',
        'https://[::1]/', 'https://[fd00::1]/', 'https://[::ffff:10.0.0.1]/', 'https://user:pass@my-app.dev/', 'javascript:alert(1)', `https://my-app.dev/${'x'.repeat(2048)}`,
    ].forEach((appUrl) => assert.deepEqual(problemsOf({ appUrl }), ['appUrl must be an https address on the public internet'], appUrl));
    ['https://my-app.dev/', 'https://my-app.dev:8443/a?b=c', 'https://8.8.8.8/', 'https://[2606:4700::1111]/'].forEach((appUrl) => assert.deepEqual(problemsOf({ appUrl }), [], appUrl));
    assert.deepEqual(problemsOf({ screenshots: [{ url: '/files/shot.png' }] }), ['screenshots[0].url must be an https address on the public internet']);
    ['https://intranet/', 5].forEach((authorUrl) => assert.deepEqual(problemsOf({ authorUrl }), ['authorUrl must be an https address on the public internet']));
});

test('tries the pattern of a setting on its default, and not for longer than a moment', () => {
    const withField = (field) => problemsOf({ settingsPanel: { label: 'Settings', fields: [{ ...SLOW_SETTING, ...field }] } });
    assert.deepEqual(withField({ pattern: '[A-Z]+', default: 'ABC' }), []);
    assert.deepEqual(withField({ pattern: '[A-Z]+', default: 'abc' }), ['settingsPanel.fields[0].default does not fit the field']);
    assert.deepEqual(withField({}), ['settingsPanel.fields[0].pattern takes too long to check']);
});

test('refuses what the store could not keep', () => {
    const nested = (levels) => (levels ? { deeper: nested(levels - 1) } : 1);
    assert.deepEqual(problemsOf({ extra: nested(12) }), ['the manifest is nested more than 10 levels deep']);
    assert.deepEqual(problemsOf({ extra: 'x'.repeat(64 * 1024) }), ['the manifest is larger than 64 KB']);
    assert.deepEqual(problemsOf({ extra: { $where: 1 } }), ['"$where" cannot be used as a key']);
    assert.deepEqual(problemsOf(JSON.parse('{"extra":{"__proto__":{"a":1}}}')), ['"__proto__" cannot be used as a key']);
    [null, [], 'text', 5].forEach((wrong) => assert.deepEqual(validateForStore(wrong).errors, ['Manifest must be a JSON object']));
});

test('points at what passes the rules and would still not work', () => {
    assert.match(adviceFor(without(FULL_MANIFEST, 'appUrl')).join(), /not yet available/);
    assert.match(adviceFor({ ...FULL_MANIFEST, hooks: ['task.created'] }).join(), /no webhookUrl/);
    assert.match(adviceFor({ ...FULL_MANIFEST, permissions: ['data:read'] }).join(), /the permission tasks:read/);
    assert.match(adviceFor({ ...FULL_MANIFEST, permissions: ['tasks:read', 'time:write'] }).join(), /no call needs time:write/);
    const example = { ...FULL_MANIFEST, appUrl: 'https://my-app.example.com/' };
    assert.deepEqual(exampleAddresses(example), ['appUrl']);
    assert.match(adviceFor(example).join(), /appUrl still uses an example address/);
});
