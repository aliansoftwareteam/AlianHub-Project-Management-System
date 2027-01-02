const { test, expect } = require('../support/test');
const { createApiClient } = require('../support/api');
const { PASSWORD, assertOk, createWorkspace, emailFor, login, readState, registerVerifiedAccount, uniqueSuffix } = require('../support/fixtures');
const { signInThroughForm, skipFirstRun } = require('../support/pages');

/* Installing an app reaches the whole workspace, so these tests use one of their own. */
test.describe.configure({ mode: 'serial', timeout: 120000 });

const APPS = ['alianhub-image-tools', 'alianhub-developer-tools', 'alianhub-text-tools', 'alianhub-data-tools'];
const IMAGE = APPS[0];

let workspace;

test.beforeAll(async () => {
    const state = readState();
    const suffix = uniqueSuffix();
    const ownerEmail = emailFor('owner', `tools${suffix}`);
    await registerVerifiedAccount(state.baseURL, { firstName: 'Tia', lastName: `Owner${suffix}`, email: ownerEmail });
    const companyId = await createWorkspace(state.baseURL, { email: ownerEmail, name: `Tools ${suffix}` });
    const session = await login(state.baseURL, ownerEmail);
    workspace = { companyId, ownerEmail, owner: createApiClient({ baseURL: state.baseURL, accessToken: session.accessToken, companyId }) };
});

test('the four tool apps are in the catalog and not installed in a new workspace', async () => {
    const { owner } = workspace;
    const catalog = await owner.get('/api/v2/registry/plugins');
    assertOk(catalog, 'catalog');
    const listed = (catalog.body.data || []).filter((entry) => APPS.includes(entry.pluginId));
    expect(listed.map((entry) => entry.pluginId).sort()).toEqual([...APPS].sort());
    listed.forEach((entry) => expect(entry).toMatchObject({ pluginType: 'app', author: 'Alian Software' }));

    const installed = await owner.get('/api/v2/plugins');
    assertOk(installed, 'installed plugins');
    expect((installed.body.data || []).filter((p) => APPS.includes(p.pluginId))).toEqual([]);
});

test('an installed app opens its own page, and PDF Tools still opens on the shared layout', async ({ page }) => {
    const { owner, ownerEmail, companyId } = workspace;
    assertOk(await owner.post('/api/v2/plugins/install', { pluginId: IMAGE }), 'install Image Tools');

    await skipFirstRun(page);
    await signInThroughForm(page, { email: ownerEmail, password: PASSWORD, companyId });

    await page.goto(`/#/${companyId}/app/${IMAGE}`);
    await expect(page.getByRole('heading', { name: 'Image Tools', level: 1 }).last()).toBeVisible();
    await expect(page.locator('[data-test="tool-app"]')).toBeVisible();

    await page.goto(`/#/${companyId}/app/alianhub-pdf-tools`);
    // Image Tools has the same search box, and stays on screen until this page is here.
    await expect(page.getByRole('heading', { name: 'PDF Tools', level: 1 }).last()).toBeVisible();
    await page.getByPlaceholder(/Search \d+ tools/).fill('merge');
    await expect(page.locator('[data-test="tool-card-merge"]')).toBeVisible();
    await expect(page.locator('[data-test="tool-card-split"]')).toHaveCount(0);
    await page.locator('[data-test="tool-card-merge"]').click();
    await expect(page.locator('[data-test="tool-drop"], .fdz').first()).toBeVisible();
    await page.locator('[data-test="tool-back"]').click();
    await expect(page.locator('[data-test="tool-card-merge"]')).toBeVisible();

    assertOk(await owner.post(`/api/v2/plugins/${IMAGE}/uninstall`), 'uninstall Image Tools');
    const after = await owner.get('/api/v2/plugins');
    expect((after.body.data || []).find((p) => p.pluginId === IMAGE)).toBeUndefined();
});
