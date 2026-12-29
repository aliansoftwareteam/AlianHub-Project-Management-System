const fs = require('fs');
const { test, expect } = require('../support/test');
const { createApiClient } = require('../support/api');
const { PASSWORD, assertOk, createWorkspace, emailFor, login, readState, registerVerifiedAccount, uniqueSuffix } = require('../support/fixtures');
const { signInThroughForm, skipFirstRun } = require('../support/pages');

/* Installing an app reaches the whole workspace, so these tests use one of their own. */
test.describe.configure({ mode: 'serial', timeout: 120000 });

const DATA = 'alianhub-data-tools';

let workspace;

test.beforeAll(async () => {
    const state = readState();
    const suffix = uniqueSuffix();
    const ownerEmail = emailFor('owner', `data${suffix}`);
    await registerVerifiedAccount(state.baseURL, { firstName: 'Dana', lastName: `Owner${suffix}`, email: ownerEmail });
    const companyId = await createWorkspace(state.baseURL, { email: ownerEmail, name: `Data ${suffix}` });
    const session = await login(state.baseURL, ownerEmail);
    workspace = { companyId, ownerEmail, owner: createApiClient({ baseURL: state.baseURL, accessToken: session.accessToken, companyId }) };
});

test('Data Tools installs, converts a CSV to JSON in the browser, downloads it and uninstalls', async ({ page }) => {
    const { owner, ownerEmail, companyId } = workspace;
    assertOk(await owner.post('/api/v2/plugins/install', { pluginId: DATA }), 'install Data Tools');

    await skipFirstRun(page);
    await signInThroughForm(page, { email: ownerEmail, password: PASSWORD, companyId });

    await page.goto(`/#/${companyId}/app/${DATA}`);
    await expect(page.getByRole('heading', { name: 'Data Tools', level: 1 }).last()).toBeVisible();
    await expect(page.locator('[data-test^="tool-card-"]')).toHaveCount(11);

    await page.locator('[data-test="tool-card-csv-json"]').click();
    const leaks = [];
    page.on('request', (request) => { if ((request.postData() || '').includes('Lee, Ada')) leaks.push(request.url()); });
    await page.locator('[data-test="data-input"]').fill('name,city\n"Lee, Ada",Oslo\nBo,=cmd\n');

    const output = page.locator('[data-test="tool-output"]');
    await expect(output).toHaveValue(/"name": "Lee, Ada"/);
    expect(JSON.parse(await output.inputValue())).toEqual([{ name: 'Lee, Ada', city: 'Oslo' }, { name: 'Bo', city: '=cmd' }]);

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-test="tool-download"]').click()]);
    expect(download.suggestedFilename()).toBe('data.json');
    const saved = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    expect(saved).toHaveLength(2);
    expect(leaks).toEqual([]);

    await page.locator('[data-test="csv-json-to-csv"]').click();
    await page.locator('[data-test="data-input"]').fill(JSON.stringify(saved));
    await expect(output).toHaveValue(/'=cmd/);

    await page.locator('[data-test="tool-back"]').click();
    await expect(page.locator('[data-test="tool-card-csv-json"]')).toBeVisible();

    assertOk(await owner.post(`/api/v2/plugins/${DATA}/uninstall`), 'uninstall Data Tools');
    const after = await owner.get('/api/v2/plugins');
    expect((after.body.data || []).find((p) => p.pluginId === DATA)).toBeUndefined();
});
