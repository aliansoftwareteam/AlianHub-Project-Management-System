const fs = require('node:fs');
const path = require('node:path');
const { test, expect, asRole } = require('../support/test');
const { assertOk, loginAs: signIn, readState, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

/* The plugin's page is answered by the test itself, so the app runs on an origin of its own as a real one would. */
const APP_ORIGIN = 'https://bridge-plugin.e2e.alianhub.test';
const APP_PAGE = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'bridge-plugin.html'), 'utf8');

const suffix = uniqueSuffix();
const PLUGIN = {
    id: `e2e-bridge-${suffix}`,
    name: `E2E Bridge ${suffix}`,
    version: '1.0.0',
    description: `Bridge spec plugin ${suffix}`,
    author: 'E2E',
    category: 'tools',
    pluginType: 'app',
    permissions: ['projects:read'],
    sidebar: { icon: 'extension', label: `E2E Bridge ${suffix}` },
};

const appFrame = (page) => page.frameLocator('iframe.pp-iframe');

test.beforeAll(async () => {
    const { projects } = readState();
    const owner = await signIn('owner');
    const appUrl = `${APP_ORIGIN}/index.html?projects=${projects.shared._id},${projects.restricted._id}`;
    assertOk(await owner.api.post('/api/v2/registry/plugins', { ...PLUGIN, appUrl }), 'publish the bridge plugin');
    assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: PLUGIN.id }), 'install the bridge plugin');
});

test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/uninstall`);
});

test.beforeEach(async ({ page, context }) => {
    await skipFirstRun(page);
    await context.route(`${APP_ORIGIN}/**`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: APP_PAGE }));
});

test.describe('an app plugin talks to AlianHub through the bridge', () => {
    test.use(asRole('admin'));

    test('gets the workspace context and reads what an admin can see, within its manifest', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/app/${PLUGIN.id}`);
        const app = appFrame(page);
        await expect(app.locator('#context')).toHaveText(new RegExp(`^${PLUGIN.id} en (light|dark) signed-in$`));
        await expect(app.locator('#projects')).toHaveText([state.projects.shared.name, state.projects.restricted.name].sort().join(', '));
        await expect(app.locator('#users')).toHaveText('error permission_denied');
        await expect(page.locator('.pp-iframe-wrap')).toHaveCSS('height', '320px');
    });
});

test.describe('a member using the same app', () => {
    test.use(asRole('member'));

    test('reads only the projects the member can open', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/app/${PLUGIN.id}`);
        const app = appFrame(page);
        await expect(app.locator('#projects')).toHaveText(state.projects.shared.name);
    });
});

test('the server refuses a raw query and a method outside the manifest', async () => {
    const member = await signIn('member');
    const operator = await member.api.post(`/api/v2/plugins/${PLUGIN.id}/bridge`, { method: 'getProjects', args: { filter: { _id: { $ne: null } } } });
    expect(operator.status).toBe(400);
    const outside = await member.api.post(`/api/v2/plugins/${PLUGIN.id}/bridge`, { method: 'getTasks' });
    expect(outside.status).toBe(403);
    expect(outside.body.code).toBe('permission_denied');
});
