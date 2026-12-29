import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chartOf, counterOf } from '../cli/dev/mock/widgets.js';
import * as kit from '../src/manifest.js';
import { ROOT } from './support/alianhub.js';

const DOCS = new URL('docs-site/developer/apps/', ROOT);
const REST_OF_A_MANIFEST = { id: 'my-app', name: 'My app', version: '1.0.0', description: 'An example from the documentation.' };
const MANIFEST_FIELDS = ['id', 'permissions', 'entryPoints', 'widgets', 'hooks'];

const pageOf = (name) => readFile(new URL(`${name}.md`, DOCS), 'utf8');
const examplesIn = (text) => [...text.matchAll(/```json\r?\n([\s\S]*?)```/g)].map(([, json]) => JSON.parse(json));
const namesIn = (text) => [...text.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`]+)`/g)].map(([, name]) => name);
const notNamed = (values, text) => values.filter((value) => !namesIn(text).includes(value));

test('every manifest in the documentation is one the store takes', async () => {
    const names = (await readdir(DOCS)).filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3));
    const examples = (await Promise.all(names.map(async (name) => examplesIn(await pageOf(name)).map((example) => ({ name, example }))))).flat();
    const manifests = examples.filter(({ example }) => MANIFEST_FIELDS.some((field) => field in example));
    assert.deepEqual([...new Set(manifests.map(({ name }) => name))].sort(), ['manifest', 'task-panel', 'webhooks', 'widgets']);
    manifests.forEach(({ name, example }) => {
        assert.deepEqual(kit.validateForStore({ ...REST_OF_A_MANIFEST, ...example }), { valid: true, errors: [], warnings: [] }, name);
    });
});

test('the documentation names every value a manifest can have', async () => {
    const [manifest, widgets, webhooks] = await Promise.all(['manifest', 'widgets', 'webhooks'].map(pageOf));
    assert.deepEqual(notNamed([...kit.VALID_PERMISSIONS, ...kit.VALID_CATEGORIES, ...kit.VALID_PLUGIN_TYPES, ...kit.FIELD_TYPES], manifest), []);
    assert.deepEqual(notNamed([...kit.WIDGET_TYPES, ...kit.CHART_TYPES], widgets), []);
    assert.deepEqual(notNamed(kit.VALID_HOOK_EVENTS, webhooks), []);
});

test('the documentation lists the icons AlianHub has', async () => {
    const component = await readFile(new URL('frontend/src/views/Marketplace/PluginIcon.vue', ROOT), 'utf8');
    const icons = [...component.match(/ICON_MAP = \{([\s\S]*?)\};/)[1].matchAll(/^\s*(\w+):/gm)].map(([, name]) => name);
    const section = (await pageOf('manifest')).match(/## Icons([\s\S]*?)## /)[1];
    assert.deepEqual(namesIn(section).sort(), icons.sort());
});

test('AlianHub can draw the widget answers in the documentation', async () => {
    const [counter, chart] = examplesIn(await pageOf('widgets')).slice(-2);
    assert.equal(counterOf(counter).value, counter.value);
    assert.deepEqual(chartOf(chart, 'line').series, chart.series);
});
