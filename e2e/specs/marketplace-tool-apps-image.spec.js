const { test, expect } = require('../support/test');
const { createApiClient } = require('../support/api');
const { PASSWORD, assertOk, createWorkspace, emailFor, login, readState, registerVerifiedAccount, uniqueSuffix } = require('../support/fixtures');
const { signInThroughForm, skipFirstRun } = require('../support/pages');

/* Installing an app reaches the whole workspace, so these tests use one of their own. */
test.describe.configure({ mode: 'serial', timeout: 120000 });

const IMAGE = 'alianhub-image-tools';
const PNG_8X6 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVR4nGMwTjuDFTEMpAQAgVNC8W5T+J4AAAAASUVORK5CYII=', 'base64');

let workspace;

test.beforeAll(async () => {
    const state = readState();
    const suffix = uniqueSuffix();
    const ownerEmail = emailFor('owner', `img${suffix}`);
    await registerVerifiedAccount(state.baseURL, { firstName: 'Ira', lastName: `Owner${suffix}`, email: ownerEmail });
    const companyId = await createWorkspace(state.baseURL, { email: ownerEmail, name: `Images ${suffix}` });
    const session = await login(state.baseURL, ownerEmail);
    workspace = { companyId, ownerEmail, owner: createApiClient({ baseURL: state.baseURL, accessToken: session.accessToken, companyId }) };
});

test('Image Tools installs, resizes an image in the browser, and uninstalls', async ({ page }) => {
    const { owner, ownerEmail, companyId } = workspace;
    assertOk(await owner.post('/api/v2/plugins/install', { pluginId: IMAGE }), 'install Image Tools');

    await skipFirstRun(page);
    await signInThroughForm(page, { email: ownerEmail, password: PASSWORD, companyId });
    await page.goto(`/#/${companyId}/app/${IMAGE}`);
    await expect(page.locator('[data-test="tool-app"]')).toBeVisible();
    await expect(page.locator('[data-test^="tool-card-"]')).toHaveCount(20);

    await page.locator('[data-test="tool-search"]').fill('resize');
    await page.locator('[data-test="tool-card-resize"]').click();

    const uploads = [];
    page.on('request', (request) => { if (request.method() !== 'GET' && /\/api\//.test(request.url())) uploads.push(request.url()); });

    await page.locator('[data-test="tool-file-input"]').setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: PNG_8X6 });
    await expect(page.locator('[data-test="image-filebar"]')).toContainText('8 × 6 px');
    await page.locator('[data-test="resize-width"]').fill('16');
    await expect(page.locator('[data-test="resize-height"]')).toHaveValue('12');

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-test="image-download"]').click()]);
    expect(download.suggestedFilename()).toBe('tiny_16x12.png');
    expect(uploads).toEqual([]);

    await page.locator('[data-test="tool-back"]').click();
    await expect(page.locator('[data-test="tool-search"]')).toBeVisible();

    assertOk(await owner.post(`/api/v2/plugins/${IMAGE}/uninstall`), 'uninstall Image Tools');
    const after = await owner.get('/api/v2/plugins');
    expect((after.body.data || []).find((p) => p.pluginId === IMAGE)).toBeUndefined();
});
