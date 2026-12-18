const { test, expect } = require('../support/test');
const { createApiClient } = require('../support/api');
const { PASSWORD, assertOk, createWorkspace, emailFor, login, readState, registerVerifiedAccount, uniqueSuffix } = require('../support/fixtures');
const { signInThroughForm, skipFirstRun } = require('../support/pages');

/* Installing an app reaches the whole workspace, so this spec uses one of its own. */
test.describe.configure({ mode: 'serial', timeout: 120000 });

const APP = 'alianhub-developer-tools';

let workspace;

test.beforeAll(async () => {
    const state = readState();
    const suffix = uniqueSuffix();
    const ownerEmail = emailFor('owner', `devtools${suffix}`);
    await registerVerifiedAccount(state.baseURL, { firstName: 'Dev', lastName: `Owner${suffix}`, email: ownerEmail });
    const companyId = await createWorkspace(state.baseURL, { email: ownerEmail, name: `Dev Tools ${suffix}` });
    const session = await login(state.baseURL, ownerEmail);
    workspace = { companyId, ownerEmail, owner: createApiClient({ baseURL: state.baseURL, accessToken: session.accessToken, companyId }) };
});

test('Developer Tools installs, formats JSON in the browser, downloads it and uninstalls', async ({ page }) => {
    const { owner, ownerEmail, companyId } = workspace;
    assertOk(await owner.post('/api/v2/plugins/install', { pluginId: APP }), 'install Developer Tools');

    await skipFirstRun(page);
    await signInThroughForm(page, { email: ownerEmail, password: PASSWORD, companyId });

    await page.goto(`/#/${companyId}/app/${APP}`);
    await expect(page.getByRole('heading', { name: 'Developer Tools', level: 1 }).last()).toBeVisible();
    await expect(page.locator('[data-test^="tool-card-"]')).toHaveCount(19);

    await page.getByPlaceholder(/Search \d+ tools/).fill('json formatter');
    await page.locator('[data-test="tool-card-json-format"]').click();

    const uploads = [];
    page.on('request', (request) => { if ((request.postData() || '').includes('"b":1')) uploads.push(request.url()); });

    await page.locator('[data-test="dev-json-input"]').fill('{"b":1,"a":[true,null]}');
    await page.getByText('Sort keys').click();
    await page.locator('[data-test="dev-json-format"]').click();
    await expect(page.locator('[data-test="dev-json-valid"]')).toBeVisible();
    await expect(page.locator('[data-test="tool-output"]')).toHaveValue('{\n  "a": [\n    true,\n    null\n  ],\n  "b": 1\n}');

    const downloading = page.waitForEvent('download');
    await page.locator('[data-test="tool-download"]').click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('formatted.json');
    expect(uploads).toEqual([]);

    await page.locator('[data-test="dev-json-input"]').fill('{"a":1,}');
    await page.locator('[data-test="dev-json-format"]').click();
    await expect(page.locator('[data-test="dev-error"]')).toContainText('line 1');

    await page.locator('[data-test="tool-back"]').click();
    await expect(page.locator('[data-test="tool-card-json-format"]')).toBeVisible();

    assertOk(await owner.post(`/api/v2/plugins/${APP}/uninstall`), 'uninstall Developer Tools');
    const after = await owner.get('/api/v2/plugins');
    expect((after.body.data || []).find((p) => p.pluginId === APP)).toBeUndefined();
});
