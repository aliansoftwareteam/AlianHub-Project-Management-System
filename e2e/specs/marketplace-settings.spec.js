const { test, expect, asRole } = require('../support/test');
const { assertOk, loginAs: signIn } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

const PDF = 'alianhub-pdf-tools';
const agentAccess = (page) => page.locator('[data-field="MCP_TOOLS_PDF"]').getByRole('switch');

/* PDF Tools is shared by every spec in the workspace, so the setting goes back to on whatever happens. */
test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.put(`/api/v2/plugins/${PDF}/config`, { config: { MCP_TOOLS_PDF: true } });
});

test.describe('an admin changes a plugin setting', () => {
    test.use(asRole('admin'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('turns PDF Tools agent access off, and it is still off after a reload', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/app/${PDF}`);
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        await expect(agentAccess(page)).toHaveAttribute('aria-checked', 'true');
        await agentAccess(page).click();
        await page.locator('[data-test="plugin-settings-save"]').click();
        await expect(page.getByText('Settings saved')).toBeVisible();

        await page.reload();
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        await expect(agentAccess(page)).toHaveAttribute('aria-checked', 'false');
    });
});

test('the server refuses a value that does not fit the field', async () => {
    const owner = await signIn('owner');
    const refused = await owner.api.put(`/api/v2/plugins/${PDF}/config`, { config: { MCP_TOOLS_PDF: 'no' } });
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ code: 'invalid_config', data: { errors: { MCP_TOOLS_PDF: 'type' } } });
    assertOk(await owner.api.put(`/api/v2/plugins/${PDF}/config`, { config: { MCP_TOOLS_PDF: true } }), 'a boolean is accepted');
});
