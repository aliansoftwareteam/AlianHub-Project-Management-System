const { test, expect } = require('../support/test');
const { createApiClient } = require('../support/api');
const { PASSWORD, assertOk, createWorkspace, emailFor, login, readState, registerVerifiedAccount, uniqueSuffix } = require('../support/fixtures');
const { signInThroughForm, skipFirstRun } = require('../support/pages');

/* Installing an app reaches the whole workspace, so these tests use one of their own. */
test.describe.configure({ mode: 'serial', timeout: 120000 });

const TEXT = 'alianhub-text-tools';

let workspace;

test.beforeAll(async () => {
    const state = readState();
    const suffix = uniqueSuffix();
    const ownerEmail = emailFor('owner', `text${suffix}`);
    await registerVerifiedAccount(state.baseURL, { firstName: 'Tex', lastName: `Owner${suffix}`, email: ownerEmail });
    const companyId = await createWorkspace(state.baseURL, { email: ownerEmail, name: `Text ${suffix}` });
    const session = await login(state.baseURL, ownerEmail);
    workspace = { companyId, ownerEmail, owner: createApiClient({ baseURL: state.baseURL, accessToken: session.accessToken, companyId }) };
});

test('Text Tools installs, counts words, converts case and downloads the result, then uninstalls', async ({ page }) => {
    const { owner, ownerEmail, companyId } = workspace;
    assertOk(await owner.post('/api/v2/plugins/install', { pluginId: TEXT }), 'install Text Tools');

    await skipFirstRun(page);
    await signInThroughForm(page, { email: ownerEmail, password: PASSWORD, companyId });

    await page.goto(`/#/${companyId}/app/${TEXT}`);
    await expect(page.getByRole('heading', { name: 'Text Tools', level: 1 }).last()).toBeVisible();
    await expect(page.locator('[data-test^="tool-card-"]')).toHaveCount(12);

    await page.locator('[data-test="tool-card-counter"]').click();
    await page.locator('[data-test="text-input"]').fill('One two three. Four five!\n\nSix.');
    await expect(page.locator('[data-test="stat-words"]')).toContainText('6');
    await expect(page.locator('[data-test="stat-sentences"]')).toContainText('3');
    await expect(page.locator('[data-test="stat-paragraphs"]')).toContainText('2');
    await page.locator('[data-test="tool-back"]').click();

    await page.getByPlaceholder(/Search \d+ tools/).fill('snake');
    await expect(page.locator('[data-test="tool-card-case"]')).toBeVisible();
    await page.locator('[data-test="tool-card-case"]').click();
    await page.locator('[data-test="text-input"]').fill('Hello Big World');
    await page.locator('[data-test="case-snake"]').click();
    await expect(page.locator('[data-test="tool-output"]')).toHaveValue('hello_big_world');

    const download = page.waitForEvent('download');
    await page.locator('[data-test="tool-download"]').click();
    expect((await download).suggestedFilename()).toBe('converted.txt');

    assertOk(await owner.post(`/api/v2/plugins/${TEXT}/uninstall`), 'uninstall Text Tools');
    const after = await owner.get('/api/v2/plugins');
    expect((after.body.data || []).find((p) => p.pluginId === TEXT)).toBeUndefined();
});
