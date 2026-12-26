const { test, expect, asRole } = require('../support/test');
const { assertOk, loginAs: signIn, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

const suffix = uniqueSuffix();
const V1 = {
    id: `e2e-update-${suffix}`,
    name: `E2E Update ${suffix}`,
    version: '1.0.0',
    description: `Update spec plugin ${suffix}`,
    author: 'E2E',
    category: 'tools',
    permissions: ['tasks:read'],
    settingsPanel: { label: 'E2E Update', fields: [{ key: 'greeting', type: 'text', label: 'Greeting', default: 'hello' }] },
};
const V2 = {
    ...V1,
    version: '1.1.0',
    permissions: ['tasks:read', 'projects:read'],
    changelog: [{ version: '1.1.0', date: '2026-12-16', changes: 'Reads projects too.' }],
    settingsPanel: { label: 'E2E Update', fields: [...V1.settingsPanel.fields, { key: 'compact', type: 'boolean', label: 'Compact', default: true }] },
};

const detail = (state) => `/#/${state.companyId}/marketplace/${V1.id}`;
/* The Featured and New rows can show the same card again; All apps lists each one once. */
const card = (page) => page.locator('[data-test="mp-section-all"] .mp-card', { has: page.getByRole('heading', { name: V1.name, exact: true }) });

test.beforeAll(async () => {
    const owner = await signIn('owner');
    assertOk(await owner.api.post('/api/v2/registry/plugins', V1), 'publish v1');
    assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: V1.id }), 'install v1');
    assertOk(await owner.api.put(`/api/v2/plugins/${V1.id}/config`, { config: { greeting: 'kept' } }), 'set a setting');
    assertOk(await owner.api.post('/api/v2/registry/plugins', V2), 'publish v1.1.0');
});

test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.post(`/api/v2/plugins/${V1.id}/uninstall`);
});

test('the server will not update without the new permissions being accepted, nor for a member', async () => {
    const member = await signIn('member');
    expect((await member.api.post(`/api/v2/plugins/${V1.id}/update`, { acceptedPermissions: ['projects:read'] })).status).toBe(403);
    const owner = await signIn('owner');
    const unaccepted = await owner.api.post(`/api/v2/plugins/${V1.id}/update`, {});
    expect(unaccepted.status).toBe(409);
    expect(unaccepted.body).toMatchObject({ code: 'permissions_changed', data: { addedPermissions: ['projects:read'] } });
});

test.describe('an admin updates a plugin', () => {
    test.use(asRole('admin'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('sees the update, accepts the new permission and keeps their settings', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/marketplace`);
        await expect(card(page).locator('[data-test="mp-update-badge"]')).toBeVisible();

        await page.goto(detail(state));
        await expect(page.locator('[data-test="pd-update-section"]')).toContainText('Reads projects too.');
        await page.locator('[data-test="pd-update"]').click();
        const dialog = page.locator('[data-test="update-confirm"]');
        await expect(dialog.locator('[data-test="update-new-permissions"]')).toHaveText('projects:read');
        await dialog.getByRole('button', { name: 'Update', exact: true }).click();

        await expect(page.getByText('Updated to v1.1.0')).toBeVisible();
        await expect(page.locator('[data-test="pd-version"]')).toHaveText('v1.1.0');
        await expect(page.locator('[data-test="pd-update"]')).toHaveCount(0);

        const owner = await signIn('owner');
        const installed = assertOk(await owner.api.get(`/api/v2/plugins/${V1.id}`), 'read the plugin').data;
        expect(installed).toMatchObject({ version: '1.1.0', previousVersion: '1.0.0', config: { greeting: 'kept', compact: true } });
        expect(installed.permissions).toEqual(['tasks:read', 'projects:read']);
    });
});
