const { test, expect, asRole } = require('../support/test');
const { assertOk, loginAs: signIn, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

const suffix = uniqueSuffix();
const PLUGIN = {
    id: `e2e-reviews-${suffix}`,
    name: `E2E Reviews ${suffix}`,
    version: '1.0.0',
    description: `Reviews spec plugin ${suffix}`,
    author: 'E2E',
    category: 'tools',
    pluginType: 'app',
    permissions: ['tasks:read'],
    sidebar: { icon: 'extension', label: `E2E Reviews ${suffix}` },
};
const REVIEWS = `/api/v2/plugins/${PLUGIN.id}/reviews`;
const ADMIN_TEXT = `Saves me an hour a week ${suffix}`;

test.beforeAll(async () => {
    const owner = await signIn('owner');
    assertOk(await owner.api.post('/api/v2/registry/plugins', PLUGIN), 'publish the reviews plugin');
});

test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/uninstall`);
});

test('an app can be rated only where it is installed', async () => {
    const owner = await signIn('owner');
    expect((await owner.api.put(REVIEWS, { rating: 5 })).status).toBeGreaterThanOrEqual(400);
    assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: PLUGIN.id }), 'install the reviews plugin');
    expect((await owner.api.put(REVIEWS, { rating: 9 })).status).toBe(400);
});

test('only the instance owner publishes to the catalogue', async () => {
    const member = await signIn('member');
    const refused = await member.api.post('/api/v2/registry/plugins', { ...PLUGIN, version: '1.1.0' });
    expect(refused.status).toBe(403);
});

test.describe('an admin rates an app', () => {
    test.use(asRole('admin'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('posts a review, changes it, and the stars follow', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/marketplace/${PLUGIN.id}`);
        await page.getByRole('tab', { name: 'Reviews' }).click();
        await expect(page).toHaveURL(/tab=reviews/);
        await expect(page.getByText('No reviews yet.')).toBeVisible();

        await page.getByRole('radio', { name: '5 stars' }).check();
        await page.getByLabel('Your review (optional)').fill(ADMIN_TEXT);
        await page.getByRole('button', { name: 'Post review' }).click();
        const mine = page.locator('[data-test="prv-company"] [data-test="review"]');
        await expect(mine).toContainText(ADMIN_TEXT);
        await expect(page.locator('[data-test="pd-rating"]')).toContainText('5.0 (1)');

        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        await page.getByRole('radio', { name: '3 stars' }).check();
        await page.getByRole('button', { name: 'Update review' }).click();
        await expect(page.locator('[data-test="pd-rating"]')).toContainText('3.0 (1)');
    });
});

test.describe('a colleague', () => {
    test.use(asRole('member'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('sees who wrote it and can remove only their own', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/marketplace/${PLUGIN.id}?tab=reviews`);
        const company = page.locator('[data-test="prv-company"]');
        await expect(company).toContainText(ADMIN_TEXT);
        await expect(company).not.toContainText('Someone at another company');
        await expect(company.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);

        await page.getByRole('radio', { name: '5 stars' }).check();
        await page.getByRole('button', { name: 'Post review' }).click();
        await expect(page.locator('[data-test="pd-rating"]')).toContainText('4.0 (2)');
        await company.getByRole('button', { name: 'Delete', exact: true }).click();
        await expect(page.locator('[data-test="pd-rating"]')).toContainText('3.0 (1)');
    });
});
