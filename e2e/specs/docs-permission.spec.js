const { test, expect, asRole } = require('../support/test');
const { createProject, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

const ROLE_MEMBER = 3;
const DOCS = 'project_docs';

const withRole = (rule, key, permission) => [...rule.roles.filter((role) => role.key !== key), { key, permission }]
    .map((role) => ({ key: role.key, permission: role.permission }));

/* What "Set custom permissions" does on a project: copy the workspace's rows, then stop following them. */
async function letMembersOnlyRead(api, projectId) {
    const { body } = await api.post('/api/v1/importSettingsProjectFunction', { companyId: api.companyId, type: 'project', projectId });
    await api.put(`/api/v1/project/${projectId}`, { updateObject: { isGlobalPermission: false } });
    const rule = body.data.find((row) => row.key === DOCS);
    const saved = await api.put('/api/v1/projectRules/update', { id: rule._id, projectId, updateObject: { roles: withRole(rule, ROLE_MEMBER, false) } });
    expect(saved.status).toBe(200);
}

async function projectWithDoc({ owner, name }) {
    const project = await createProject(owner.api, { name: `${name} ${uniqueSuffix()}`, assigneeIds: [owner.uid], createdBy: owner.uid });
    const title = `${name} doc ${uniqueSuffix()}`;
    const { body } = await owner.api.post('/api/v2/pages', { title, projectId: String(project._id), contentBlocks: [{ type: 'paragraph', data: { text: 'Body' } }] });
    return { id: String(project._id), name: project.ProjectName, title, pageId: String(body.data._id) };
}

test.describe('the Docs row as a member', () => {
    test.use(asRole('member'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('a project where members only read docs offers no New doc and no editing, and the server refuses both', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const open = await projectWithDoc({ owner, name: 'Notes' });
        const handbook = await projectWithDoc({ owner, name: 'Handbook' });
        await letMembersOnlyRead(owner.api, handbook.id);

        await page.goto(`/#/${state.companyId}/pages`);
        await expect(page.getByPlaceholder('Search docs')).toBeVisible({ timeout: 45000 });
        const newDoc = page.getByRole('button', { name: 'New doc' });
        await page.locator('.hub__item', { hasText: open.name }).click();
        await expect(page.getByText(open.title)).toBeVisible();
        await expect(newDoc.first()).toBeVisible();
        await page.locator('.hub__item', { hasText: handbook.name }).click();
        await expect(page.getByText(handbook.title)).toBeVisible();
        await expect(newDoc).toHaveCount(0);

        await page.goto(`/#/${state.companyId}/pages/${handbook.pageId}`);
        await expect(page.locator('[data-test="doc-view-only"]')).toBeVisible();
        await page.goto(`/#/${state.companyId}/pages/${open.pageId}`);
        await expect(page.getByText(open.title).first()).toBeVisible();
        await expect(page.locator('[data-test="doc-view-only"]')).toHaveCount(0);

        const member = await loginAs('member');
        const strict = { headers: { prefer: 'status-codes' } };
        expect((await member.api.post('/api/v2/pages', { title: 'No', projectId: handbook.id }, strict)).status).toBe(403);
        expect((await member.api.put(`/api/v2/pages/${handbook.pageId}`, { title: 'No' }, strict)).status).toBe(404);
        expect((await member.api.get(`/api/v2/pages/${handbook.pageId}`)).body.data.title).toBe(handbook.title);
        expect((await member.api.put(`/api/v2/pages/${open.pageId}`, { title: `${open.title} v2` }, strict)).status).toBe(200);
    });
});

test.describe('the Docs row as the owner', () => {
    test.use(asRole('owner'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('is in Security & permissions, with Read and Write and no None', async ({ page, state }) => {
        await page.goto(`/#/${state.companyId}/settings/security-permissions`);
        await page.getByRole('tab', { name: /^Advanced/ }).click({ timeout: 45000 });
        const member = page.getByRole('combobox', { name: 'Docs · Member' });
        await expect(member).toHaveValue('true');
        await expect(member.locator('option')).toHaveText(['Read', 'Write']);
        await expect(page.getByRole('combobox', { name: 'Docs · Guest' })).toHaveValue('false');
    });
});
