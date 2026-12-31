const { test, expect, asRole } = require('../support/test');
const { assertOk, createProject, loginAs: signIn, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

/* A plugin of this run's own, so installing and removing it leaves PDF Tools, which every
 * workspace gets, and the other specs sharing the workspace alone. */
const suffix = uniqueSuffix();
const PLUGIN = {
    id: `e2e-plugin-${suffix}`,
    name: `E2E Plugin ${suffix}`,
    version: '1.0.0',
    description: `Marketplace spec plugin ${suffix}`,
    author: 'E2E',
    category: 'tools',
    pluginType: 'app',
    projectToggle: true,
    permissions: ['tasks:read'],
    tags: ['e2e', `tag${suffix}`],
    sidebar: { icon: 'extension', label: `E2E Plugin ${suffix}` },
    screenshots: [
        { url: '/marketplace/screenshots/alianhub-pdf-tools-1.jpg', caption: 'First screen' },
        { url: '/marketplace/screenshots/alianhub-pdf-tools-2.jpg', caption: 'Second screen' },
    ],
    changelog: [{ version: '1.0.0', date: '2026-12-23', changes: 'First release of the spec plugin.' }],
};

const marketplace = (state) => `/#/${state.companyId}/marketplace`;
const detail = (state) => `/#/${state.companyId}/marketplace/${PLUGIN.id}`;
const rail = (page) => page.getByRole('navigation', { name: 'Primary' });
const appsLink = (page) => rail(page).getByRole('link', { name: 'Apps', exact: true });
const inApps = (page) => page.locator(`[data-test="ap-app-${PLUGIN.id}"]`);
/* The Featured and New rows can show the same card again; All apps lists each one once. */
const card = (page) => page.locator('[data-test="mp-section-all"] .mp-card', { has: page.getByRole('heading', { name: PLUGIN.name, exact: true }) });
const registryEntry = async (api) => assertOk(await api.get(`/api/v2/registry/plugins/${PLUGIN.id}`), 'registry entry').data;

let project;

test.beforeAll(async () => {
    const owner = await signIn('owner');
    assertOk(await owner.api.post('/api/v2/registry/plugins', PLUGIN), 'publish the spec plugin');
    project = await createProject(owner.api, { name: `MARKETPLACE ${suffix}`, assigneeIds: [owner.uid], createdBy: owner.uid });
});

test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/uninstall`);
});

test.describe('an admin manages a plugin from the marketplace', () => {
    test.use(asRole('admin'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('browses the marketplace, installs the plugin, and another open tab sees it without a reload', async ({ page, context, state, loginAs }) => {
        const otherTab = await context.newPage();
        await otherTab.goto(`/#/${state.companyId}/apps`);
        await expect(otherTab.getByRole('heading', { level: 1, name: 'Apps' })).toBeVisible();
        await expect(inApps(otherTab)).toHaveCount(0);

        await page.goto(marketplace(state));
        await expect(page.getByRole('heading', { level: 1, name: 'App Marketplace' })).toBeVisible();
        await page.getByPlaceholder('Search plugins…').fill(suffix);
        await expect(card(page)).toBeVisible();
        await expect(card(page).getByText('0 installs')).toBeVisible();

        await card(page).getByRole('button', { name: 'Install', exact: true }).click();
        await expect(card(page).getByText('Installed', { exact: true })).toBeVisible();
        await expect(card(page).getByText('1 install', { exact: true })).toBeVisible();
        await expect(appsLink(page)).toBeVisible();
        await expect(rail(page).getByRole('link', { name: PLUGIN.name })).toHaveCount(0);
        await expect(inApps(otherTab)).toBeVisible();

        const admin = await loginAs('admin');
        const installed = assertOk(await admin.api.get('/api/v2/plugins'), 'installed plugins').data;
        expect(installed.find((p) => p.pluginId === PLUGIN.id)).toMatchObject({ status: 'active', name: PLUGIN.name });
        expect((await registryEntry(admin.api)).installCount).toBe(1);
    });

    test('opens the plugin page from Apps', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}`);
        await appsLink(page).click();
        await inApps(page).click();
        await expect(page).toHaveURL(new RegExp(`/app/${PLUGIN.id}$`));
        await expect(page.getByRole('heading', { level: 1, name: PLUGIN.name })).toBeVisible();
        await expect(page.getByText('This app is not yet available.')).toBeVisible();
    });

    test('deactivates the plugin and activates it again', async ({ page, state }) => {
        await page.goto(detail(state));
        await expect(page.getByRole('heading', { level: 2, name: PLUGIN.name })).toBeVisible();

        await page.getByRole('button', { name: 'Deactivate', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Activate', exact: true })).toBeVisible();
        await expect(page.getByText('Inactive', { exact: true })).toBeVisible();
        await appsLink(page).click();
        await expect(page.locator('[data-test="ap-list"]')).toBeVisible();
        await expect(inApps(page)).toHaveCount(0);

        await page.goto(detail(state));
        await page.getByRole('button', { name: 'Activate', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Deactivate', exact: true })).toBeVisible();
        await appsLink(page).click();
        await expect(inApps(page)).toBeVisible();
    });

    test('turns the plugin off for one project', async ({ page, state, loginAs }) => {
        await page.goto(`/#/${state.companyId}/project/${project._id}/plugins`);
        const row = page.locator(`[data-test="pt-row-${PLUGIN.id}"]`);
        const toggle = row.getByRole('checkbox', { name: 'Toggle for this project' });
        await expect(toggle).toBeChecked();

        await row.locator('.pt-toggle').click();
        await expect(toggle).not.toBeChecked();

        const admin = await loginAs('admin');
        await expect.poll(async () => (await admin.api.get(`/api/v2/plugins/${PLUGIN.id}/projects/${project._id}`)).body.data.enabled).toBe(false);
    });

    test('uninstalls the plugin after confirming, and the dialog names the project with its own setting', async ({ page, state, loginAs }) => {
        await page.goto(detail(state));
        await page.getByRole('button', { name: 'Uninstall', exact: true }).click();

        const dialog = page.getByRole('dialog', { name: `Uninstall ${PLUGIN.name}?` });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText(`This will remove ${PLUGIN.name} and its settings from all projects. Continue?`, { exact: false })).toBeVisible();
        await expect(dialog.getByText('1 project has its own setting for it.', { exact: false })).toBeVisible();

        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Deactivate', exact: true })).toBeVisible();

        await page.getByRole('button', { name: 'Uninstall', exact: true }).click();
        await dialog.getByRole('button', { name: 'Uninstall', exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Install', exact: true })).toBeVisible();
        await appsLink(page).click();
        await expect(page.locator('[data-test="ap-list"]')).toBeVisible();
        await expect(inApps(page)).toHaveCount(0);

        const admin = await loginAs('admin');
        const installed = assertOk(await admin.api.get('/api/v2/plugins'), 'installed plugins').data;
        expect(installed.some((p) => p.pluginId === PLUGIN.id)).toBe(false);
        expect((await registryEntry(admin.api)).installCount).toBe(0);
        expect((await admin.api.get(`/api/v2/plugins/${PLUGIN.id}/projects/${project._id}`)).body.data.enabled).toBe(true);
    });
});

test.describe('a member sees the marketplace without the admin controls', () => {
    test.use(asRole('member'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('sees no Install button, is told to contact an admin, and the server refuses an install', async ({ page, state, loginAs }) => {
        await page.goto(marketplace(state));
        await page.getByPlaceholder('Search plugins…').fill(suffix);
        await expect(card(page)).toBeVisible();
        await expect(page.getByText('Only workspace owners and admins can install or manage plugins. Contact your admin.')).toBeVisible();
        await expect(card(page).getByRole('button', { name: 'Install', exact: true })).toHaveCount(0);

        await page.goto(detail(state));
        await expect(page.getByRole('heading', { level: 2, name: PLUGIN.name })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Install', exact: true })).toHaveCount(0);

        const member = await loginAs('member');
        expect((await member.api.post('/api/v2/plugins/install', { pluginId: PLUGIN.id })).status).toBe(403);
    });
});

test.describe('an admin finds an app by category, tag and screenshots', () => {
    test.use(asRole('admin'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('opens a category from the rail, searches a tag, sorts, and reads the app page', async ({ page, state }) => {
        await page.goto(marketplace(state));
        const tools = page.getByRole('navigation', { name: 'Categories' }).getByRole('link', { name: /Tools/ });
        await tools.click();
        await expect(page).toHaveURL(/#\/[a-f0-9]+\/marketplace\/category\/tools/);
        await expect(page.getByRole('heading', { level: 2, name: 'Tools' })).toBeVisible();
        await expect(card(page)).toBeVisible();

        await page.getByPlaceholder('Search plugins…').fill(`tag${suffix}`);
        await expect(page).toHaveURL(new RegExp(`q=tag${suffix}`));
        await expect(card(page)).toBeVisible();
        await expect(card(page).locator('[data-test="mp-card-shot"]')).toHaveAttribute('src', PLUGIN.screenshots[0].url);
        await page.locator('[data-test="mp-sort"]').selectOption('installs');
        await expect(page).toHaveURL(/sort=installs/);

        await card(page).click();
        await expect(page.locator('[data-test="pss-caption"]')).toHaveText('First screen');
        await page.locator('[data-test="pss-next"]').click();
        await expect(page.locator('[data-test="pss-caption"]')).toHaveText('Second screen');
        await expect(page.locator('[data-test="pd-whats-new"]')).toContainText('First release of the spec plugin.');
        await expect(page.locator('[data-test="pd-tags"]').getByRole('link', { name: `tag${suffix}` })).toBeVisible();

        await page.getByRole('button', { name: 'Back to marketplace' }).click();
        await expect(page.getByPlaceholder('Search plugins…')).toHaveValue(`tag${suffix}`);
        await expect(page).toHaveURL(/category\/tools/);
    });
});
