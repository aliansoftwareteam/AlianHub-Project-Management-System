const { test, expect, asRole } = require('../support/test');
const { createApiClient } = require('../support/api');
const { PASSWORD, assertOk, createWorkspace, emailFor, login, readState, registerVerifiedAccount, uniqueSuffix } = require('../support/fixtures');
const { signInThroughForm, skipFirstRun } = require('../support/pages');

/* The Apps item goes away with the last app, PDF Tools included, so these tests use a workspace of their own. */
test.describe.configure({ mode: 'serial', timeout: 120000 });

const PDF = 'alianhub-pdf-tools';
const IMAGE = 'alianhub-image-tools';

const rail = (page) => page.getByRole('navigation', { name: 'Primary' });
const railLink = (page, name) => rail(page).getByRole('link', { name, exact: true });
const listed = (page, pluginId) => page.locator(`[data-test="ap-app-${pluginId}"]`);

let workspace;

test.beforeAll(async () => {
    const state = readState();
    const suffix = uniqueSuffix();
    const ownerEmail = emailFor('owner', `apps${suffix}`);
    await registerVerifiedAccount(state.baseURL, { firstName: 'Ada', lastName: `Owner${suffix}`, email: ownerEmail });
    const companyId = await createWorkspace(state.baseURL, { email: ownerEmail, name: `Apps ${suffix}` });
    const session = await login(state.baseURL, ownerEmail);
    workspace = { companyId, ownerEmail, owner: createApiClient({ baseURL: state.baseURL, accessToken: session.accessToken, companyId }) };
});

const signIn = async (page) => {
    await skipFirstRun(page);
    await signInThroughForm(page, { email: workspace.ownerEmail, password: PASSWORD, companyId: workspace.companyId });
};

test('an installed app is opened from Apps, pinned to the rail, and gone once uninstalled', async ({ page }) => {
    const { companyId, owner } = workspace;
    await signIn(page);

    await page.goto(`/#/${companyId}/marketplace/${IMAGE}`);
    await page.getByRole('button', { name: 'Install', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Deactivate', exact: true })).toBeVisible();
    await expect(railLink(page, 'Image Tools')).toHaveCount(0);

    await railLink(page, 'Apps').click();
    await expect(page).toHaveURL(new RegExp(`/${companyId}/apps$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Apps' })).toBeVisible();
    await expect(page.locator('[data-test="ap-list"] a')).toHaveCount(2);
    await expect(railLink(page, 'Apps')).toHaveAttribute('aria-current', 'page');

    await listed(page, IMAGE).click();
    await expect(page.locator('[data-test="tool-app"]')).toBeVisible();
    await expect(railLink(page, 'Apps')).toHaveAttribute('aria-current', 'page');

    await page.getByRole('button', { name: 'Pin to sidebar', exact: true }).click();
    await expect(railLink(page, 'Image Tools')).toHaveAttribute('aria-current', 'page');
    await expect(railLink(page, 'Apps')).not.toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: 'Pinned', exact: true }).click();
    await expect(railLink(page, 'Image Tools')).toHaveCount(0);

    await page.getByRole('button', { name: 'Back to apps' }).click();
    await expect(listed(page, IMAGE)).toBeVisible();

    assertOk(await owner.post(`/api/v2/plugins/${IMAGE}/uninstall`), 'uninstall Image Tools');
    await expect(listed(page, IMAGE)).toHaveCount(0);
    await expect(listed(page, PDF)).toBeVisible();

    assertOk(await owner.post(`/api/v2/plugins/${PDF}/uninstall`), 'uninstall PDF Tools');
    await expect(page.locator('[data-test="ap-empty"]')).toBeVisible();
    await expect(railLink(page, 'Apps')).toHaveCount(0);
    await page.getByRole('button', { name: 'Browse the Marketplace' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'App Marketplace' })).toBeVisible();
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('Apps is a tile in the More sheet, and an app opens from the page', async ({ page }) => {
        assertOk(await workspace.owner.post('/api/v2/plugins/install', { pluginId: IMAGE }), 'install Image Tools');
        await signIn(page);

        await page.locator('[data-test="tab-more"]').click();
        await page.locator('.ah-sheet').getByRole('link', { name: 'Apps', exact: true }).click();
        await expect(listed(page, IMAGE)).toBeVisible();
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(390);
        await listed(page, IMAGE).click();
        await expect(page.locator('[data-test="tool-app"]')).toBeVisible();
    });
});

for (const role of ['member', 'guest']) {
    test.describe(`a ${role}`, () => {
        test.use(asRole(role));

        test('sees the installed apps without a way to the Marketplace on the page', async ({ page, state }) => {
            await skipFirstRun(page);
            await page.goto(`/#/${state.companyId}`);
            await railLink(page, 'Apps').click();
            await expect(listed(page, PDF)).toBeVisible();
            await expect(page.locator('[data-test="ap-browse"]')).toHaveCount(0);
            await listed(page, PDF).click();
            await expect(page.getByRole('heading', { level: 1, name: 'PDF Tools' }).first()).toBeVisible();
        });
    });
}
