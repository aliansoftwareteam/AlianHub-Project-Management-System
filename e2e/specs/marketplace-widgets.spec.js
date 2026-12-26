const fs = require('node:fs');
const path = require('node:path');
const { test, expect, asRole } = require('../support/test');
const { assertOk, loginAs: signIn, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

const WIDGET_ORIGIN = 'https://widget-plugin.e2e.alianhub.test';
const WIDGET_PAGE = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'widget-plugin.html'), 'utf8');

const suffix = uniqueSuffix();
/* The counter's data is fetched by the server, which refuses a private address, so it shows the plugin as unreachable. */
const PLUGIN = {
    id: `e2e-widgets-${suffix}`,
    name: `E2E Widgets ${suffix}`,
    version: '1.0.0',
    description: `Widget spec plugin ${suffix}`,
    author: 'E2E',
    category: 'analytics',
    permissions: ['tasks:read'],
    widgets: [
        { key: 'board', label: `Board ${suffix}`, type: 'iframe', url: `${WIDGET_ORIGIN}/board.html`, size: { w: 6, h: 8 } },
        { key: 'open-bugs', label: `Open bugs ${suffix}`, type: 'counter', dataUrl: 'http://127.0.0.1:9/open-bugs', description: 'Bugs still open' },
    ],
};

let dashboardId;

test.beforeAll(async () => {
    const owner = await signIn('owner');
    assertOk(await owner.api.post('/api/v2/registry/plugins', PLUGIN), 'publish');
    assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: PLUGIN.id }), 'install');
    const admin = await signIn('admin');
    const created = await admin.api.post('/api/v1/dashboards', { title: `Widgets ${suffix}`, visibility: 'private' });
    assertOk(created, 'create a dashboard');
    dashboardId = created.body.data._id;
});

test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/uninstall`);
    const admin = await signIn('admin');
    if (dashboardId) await admin.api.delete(`/api/v1/dashboards/${dashboardId}`);
});

test('any member may ask for a data widget, and is told when the plugin does not answer', async () => {
    const member = await signIn('member');
    const counter = await member.api.get(`/api/v2/plugins/${PLUGIN.id}/widgets/open-bugs/data`);
    expect(counter.status).toBe(502);
    expect(counter.body).toMatchObject({ code: 'widget_unavailable' });
    expect((await member.api.get(`/api/v2/plugins/${PLUGIN.id}/widgets/board/data`)).body).toMatchObject({ code: 'not_a_data_widget' });
    expect((await member.api.get(`/api/v2/plugins/${PLUGIN.id}/widgets/nope/data`)).status).toBe(404);
});

test('a widget that breaks the rules is refused at publish', async () => {
    const owner = await signIn('owner');
    const refused = await owner.api.post('/api/v2/registry/plugins', {
        ...PLUGIN, id: `e2e-widgets-bad-${suffix}`, widgets: [{ key: 'x', label: 'X', type: 'iframe', url: 'javascript:alert(1)' }],
    });
    expect(refused.status).toBe(400);
});

test.describe('an admin adds plugin widgets to a dashboard', () => {
    test.use(asRole('admin'));
    test.use({ expectedConsoleErrors: [/502 \(Bad Gateway\).*\/widgets\/open-bugs\/data/] });

    test.beforeEach(async ({ page, context }) => {
        await skipFirstRun(page);
        await context.route(`${WIDGET_ORIGIN}/**`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: WIDGET_PAGE }));
    });

    test('finds them under From your plugins, and each renders in its card', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/dashboards/${dashboardId}`);
        await page.getByRole('button', { name: '+ Card' }).first().click();
        const picker = page.getByRole('dialog', { name: 'Add a card' });
        await expect(picker).toContainText('From your plugins');

        const boardEntry = picker.locator('.dpick__card', { hasText: `Board ${suffix}` });
        await expect(boardEntry).toContainText(PLUGIN.name);
        await boardEntry.getByRole('button', { name: 'Add' }).click();

        const boardCard = page.locator('.dcard', { hasText: `Board ${suffix}` });
        await expect(boardCard.frameLocator('iframe').locator('#status')).toHaveText(`widget board of ${PLUGIN.id} in en`);

        await page.getByRole('button', { name: '+ Card' }).first().click();
        await page.getByRole('dialog', { name: 'Add a card' }).locator('.dpick__card', { hasText: `Open bugs ${suffix}` }).getByRole('button', { name: 'Add' }).click();
        const counterCard = page.locator('.dcard', { hasText: `Open bugs ${suffix}` });
        await expect(counterCard.locator('[data-test="dcard-error"]')).toContainText('The plugin did not answer');

        await page.reload();
        await expect(page.locator('.dcard', { hasText: `Board ${suffix}` }).frameLocator('iframe').locator('#status')).toHaveText(/widget board/);

        const owner = await signIn('owner');
        assertOk(await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/deactivate`), 'deactivate');
        await page.reload();
        await expect(page.locator('[data-test="dash-hidden-plugin-cards"]')).toContainText('2 cards come from plugins that are not active');
        await expect(page.locator('.dcard', { hasText: `Board ${suffix}` })).toHaveCount(0);
        assertOk(await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/activate`), 'activate again');
    });
});
