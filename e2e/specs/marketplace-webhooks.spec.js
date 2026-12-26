const { test, expect, asRole } = require('../support/test');
const { assertOk, loginAs: signIn, uniqueSuffix, createProject, createTask } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

const suffix = uniqueSuffix();
/* Port 9 on loopback: the delivery guard refuses a private address, so every attempt lands in the history as a failure. */
const PLUGIN = {
    id: `e2e-hooks-${suffix}`,
    name: `E2E Hooks ${suffix}`,
    version: '1.0.0',
    description: `Webhook spec plugin ${suffix}`,
    author: 'E2E',
    category: 'integrations',
    permissions: ['tasks:read'],
    hooks: { events: ['task.created'], webhookUrl: 'http://127.0.0.1:9/alianhub' },
};

const history = async (api) => {
    const res = await api.get(`/api/v2/plugins/${PLUGIN.id}/hooks/history`);
    assertOk(res, 'read webhook history');
    return res.body.data.deliveries;
};

test.beforeAll(async () => {
    const owner = await signIn('owner');
    assertOk(await owner.api.post('/api/v2/registry/plugins', PLUGIN), 'publish');
    assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: PLUGIN.id }), 'install');
});

test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/uninstall`);
});

test('a member cannot read the history, send a test or see the secret, and the plugin row never carries the secret', async () => {
    const member = await signIn('member');
    expect((await member.api.get(`/api/v2/plugins/${PLUGIN.id}/hooks/history`)).status).toBe(403);
    expect((await member.api.post(`/api/v2/plugins/${PLUGIN.id}/hooks/test`)).status).toBe(403);
    expect((await member.api.get(`/api/v2/plugins/${PLUGIN.id}/hooks/secret`)).status).toBe(403);

    const owner = await signIn('owner');
    assertOk(await owner.api.get(`/api/v2/plugins/${PLUGIN.id}/hooks/secret`), 'make the secret');
    const row = await owner.api.get(`/api/v2/plugins/${PLUGIN.id}`);
    assertOk(row, 'read the plugin');
    expect(JSON.stringify(row.body)).not.toContain('webhookSecret');
    expect(row.body.data).toMatchObject({ webhookUrl: PLUGIN.hooks.webhookUrl, hooks: ['task.created'] });
});

test('a new task is offered to the plugin and its attempt is logged', async ({ state }) => {
    const owner = await signIn('owner');
    const project = await createProject(owner.api, { name: `Hooks ${suffix}`, assigneeIds: [owner.uid], createdBy: owner.uid });
    await createTask(owner.api, { project, name: `Hooked task ${suffix}`, user: state.users.owner, companyOwnerId: owner.uid });
    await expect.poll(async () => (await history(owner.api)).filter((row) => row.event === 'task.created' && row.attempt === 1).length, { timeout: 20000 })
        .toBeGreaterThan(0);
    const [first] = (await history(owner.api)).filter((row) => row.event === 'task.created');
    expect(first.success).toBe(false);
    expect(first.error).toBeTruthy();
});

test.describe('an admin opens the Webhooks tab', () => {
    test.use(asRole('admin'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('sees the URL and events, reveals the secret and sends a test that lands in the history', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/app/${PLUGIN.id}`);
        await page.locator('[data-test="pp-webhooks-tab"]').click();
        const panel = page.locator('[data-test="plugin-webhooks"]');
        await expect(panel.locator('[data-test="webhook-url"]')).toHaveText(PLUGIN.hooks.webhookUrl);
        await expect(panel).toContainText('task.created');

        await panel.locator('[data-test="webhook-reveal"]').click();
        await expect(panel.locator('[data-test="webhook-secret"]')).toHaveText(/^[a-f0-9]{48}$/);
        await panel.locator('[data-test="webhook-reveal"]').click();
        await expect(panel.locator('[data-test="webhook-secret"]')).not.toHaveText(/[a-f0-9]{48}/);

        await panel.locator('[data-test="webhook-test"]').click();
        await expect(page.getByText(/Test delivery failed/)).toBeVisible();
        const testRow = panel.locator('[data-test="webhook-history"] tbody tr', { hasText: 'plugin.test' });
        await expect(testRow.first()).toBeVisible();
        await expect(testRow.first()).toHaveAttribute('data-success', 'false');
    });
});
