const fs = require('node:fs');
const path = require('node:path');
const { test, expect, asRole } = require('../support/test');
const { assertOk, createProject, createTask, loginAs: signIn, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun, taskPanel } = require('../support/pages');

test.describe.configure({ mode: 'serial', timeout: 90000 });

/* The panel page is answered by the test itself, so the app runs on an origin of its own as a real one would. */
const APP_ORIGIN = 'https://task-notes.e2e.alianhub.test';
const APP_PAGE = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'task-panel-plugin.html'), 'utf8');

const suffix = uniqueSuffix();
const TAB = `Notes ${suffix}`;
const PLUGIN = {
    id: `e2e-task-notes-${suffix}`,
    name: `E2E Task Notes ${suffix}`,
    version: '1.0.0',
    description: `Task panel spec plugin ${suffix}`,
    author: 'E2E',
    category: 'productivity',
    pluginType: 'feature',
    projectToggle: true,
    permissions: ['tasks:read', 'data:read', 'data:write'],
    entryPoints: { taskPanel: { label: TAB, url: `${APP_ORIGIN}/panel.html` } },
};

const fixture = {};
const notesFrame = (page) => page.frameLocator('[data-test="plugin-task-panel"] iframe');
const taskUrl = (companyId, project, task) => `/#/${companyId}/project/${project._id}/s/${task.sprintId}?task=${task._id}`;

test.beforeAll(async () => {
    const owner = await signIn('owner');
    const member = await signIn('member');
    const people = [owner.uid, member.uid];
    fixture.on = await createProject(owner.api, { name: `Notes on ${suffix}`, assigneeIds: people, createdBy: owner.uid });
    fixture.off = await createProject(owner.api, { name: `Notes off ${suffix}`, assigneeIds: people, createdBy: owner.uid });
    const user = { userId: owner.uid };
    fixture.first = await createTask(owner.api, { project: fixture.on, name: `First ${suffix}`, user, companyOwnerId: owner.uid, assigneeIds: people });
    fixture.second = await createTask(owner.api, { project: fixture.on, name: `Second ${suffix}`, user, companyOwnerId: owner.uid, assigneeIds: people });
    fixture.hidden = await createTask(owner.api, { project: fixture.off, name: `Hidden ${suffix}`, user, companyOwnerId: owner.uid, assigneeIds: people });
    assertOk(await owner.api.post('/api/v2/registry/plugins', PLUGIN), 'publish the task notes plugin');
    assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: PLUGIN.id }), 'install the task notes plugin');
    assertOk(await owner.api.put(`/api/v2/plugins/${PLUGIN.id}/projects/${fixture.off._id}`, { enabled: false }), 'switch the plugin off in one project');
});

test.afterAll(async () => {
    const owner = await signIn('owner');
    await owner.api.post(`/api/v2/plugins/${PLUGIN.id}/uninstall`);
});

test.beforeEach(async ({ page, context }) => {
    await skipFirstRun(page);
    await context.route(`${APP_ORIGIN}/**`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: APP_PAGE }));
});

test.describe('an app adds a tab to the task view and keeps data there', () => {
    test.use(asRole('owner'));

    test('opens the app tab on a task, saves a personal note, and the note is there after a reload', async ({ page, state }) => {
        await page.goto(taskUrl(state.companyId, fixture.on, fixture.first));
        const panel = taskPanel(page);
        await expect(panel).toBeVisible();
        await panel.getByRole('tab', { name: TAB }).click();
        const app = notesFrame(page);
        await expect(app.locator('#task')).toHaveText(`First ${suffix}`);
        await expect(panel.locator('[data-test="plugin-task-panel"] iframe')).toHaveCSS('height', '360px');
        const widthOf = (selector) => panel.locator(selector).evaluate((element) => Math.round(element.getBoundingClientRect().width));
        expect(await widthOf('[data-test="plugin-task-panel"] iframe')).toBe(await widthOf('.ah-detail__pane'));

        await app.locator('#note').fill('Check the release notes');
        await app.locator('#save').click();
        await expect(app.locator('#status')).toHaveText('saved');

        await page.reload();
        await taskPanel(page).getByRole('tab', { name: TAB }).click();
        await expect(notesFrame(page).locator('#note')).toHaveValue('Check the release notes');
    });

    test('hears a change to the shared board made by someone else', async ({ page, state }) => {
        await page.goto(taskUrl(state.companyId, fixture.on, fixture.second));
        await taskPanel(page).getByRole('tab', { name: TAB }).click();
        const app = notesFrame(page);
        await expect(app.locator('#task')).toHaveText(`Second ${suffix}`);
        await expect(app.locator('#note')).toHaveValue('');

        const member = await signIn('member');
        assertOk(await member.api.put(`/api/v2/plugins/${PLUGIN.id}/data/board`, { value: 'Standup moved to 10:30' }), 'share on the board');
        await expect(app.locator('#shared')).toHaveText('Standup moved to 10:30');
        await expect(app.locator('#changes')).toHaveText('1');
    });

    test('shows no app tab in a project where an admin switched the app off', async ({ page, state }) => {
        await page.goto(taskUrl(state.companyId, fixture.off, fixture.hidden));
        const panel = taskPanel(page);
        await expect(panel.getByRole('tab', { name: 'Description' })).toBeVisible();
        await expect(panel.getByRole('tab', { name: TAB })).toHaveCount(0);
    });
});

test.describe('another person using the same app', () => {
    test.use(asRole('member'));

    test('sees the shared board but not the owner\'s personal note', async ({ page, state }) => {
        await page.goto(taskUrl(state.companyId, fixture.on, fixture.first));
        await taskPanel(page).getByRole('tab', { name: TAB }).click();
        const app = notesFrame(page);
        await expect(app.locator('#task')).toHaveText(`First ${suffix}`);
        await expect(app.locator('#shared')).toHaveText('Standup moved to 10:30');
        await expect(app.locator('#note')).toHaveValue('');
    });
});

test('the data routes keep areas apart, check the key and refuse an app without the permission', async () => {
    const owner = await signIn('owner');
    const member = await signIn('member');
    const ownNote = await owner.api.get(`/api/v2/plugins/${PLUGIN.id}/data/note.${fixture.first._id}?scope=user`);
    expect(ownNote.body.data.value).toBe('Check the release notes');
    const memberView = await member.api.get(`/api/v2/plugins/${PLUGIN.id}/data/note.${fixture.first._id}?scope=user`);
    expect(memberView.body.data).toBeNull();

    const badKey = await owner.api.put(`/api/v2/plugins/${PLUGIN.id}/data/${encodeURIComponent('$where')}`, { value: 1 });
    expect(badKey.status).toBe(400);
    const tooBig = await owner.api.put(`/api/v2/plugins/${PLUGIN.id}/data/big`, { value: 'x'.repeat(1024 * 1024) });
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.code).toBe('quota_exceeded');

    const listed = await owner.api.get(`/api/v2/plugins/${PLUGIN.id}/data?scope=user&prefix=note.`);
    expect(listed.body.data.map((row) => row.key)).toEqual([`note.${fixture.first._id}`]);

    const plain = `e2e-no-data-${suffix}`;
    assertOk(await owner.api.post('/api/v2/registry/plugins', { id: plain, name: `No data ${suffix}`, version: '1.0.0', category: 'tools', permissions: ['tasks:read'] }), 'publish a plugin without data permissions');
    assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: plain }), 'install it');
    const refused = await owner.api.put(`/api/v2/plugins/${plain}/data/k`, { value: 1 });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('permission_denied');
    await owner.api.post(`/api/v2/plugins/${plain}/uninstall`);
});

test.describe('uninstalling the app', () => {
    test.use(asRole('owner'));

    test('warns that its saved items go too, and deletes them', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/marketplace/${PLUGIN.id}`);
        await page.getByRole('button', { name: 'Uninstall', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: `Uninstall ${PLUGIN.name}?` });
        await expect(dialog.getByText('items it saved will be deleted too.', { exact: false })).toBeVisible();
        await dialog.getByRole('button', { name: 'Uninstall', exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Install', exact: true })).toBeVisible();

        const owner = await signIn('owner');
        assertOk(await owner.api.post('/api/v2/plugins/install', { pluginId: PLUGIN.id }), 'install the plugin again');
        const board = await owner.api.get(`/api/v2/plugins/${PLUGIN.id}/data/board`);
        expect(board.body.data).toBeNull();
    });
});
