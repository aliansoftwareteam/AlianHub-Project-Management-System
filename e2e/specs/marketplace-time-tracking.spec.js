const { test, expect } = require('../support/test');
const { createApiClient } = require('../support/api');
const { PASSWORD, assertOk, createWorkspace, emailFor, inviteMember, login, readState, registerVerifiedAccount, uniqueSuffix } = require('../support/fixtures');
const { signInThroughForm, skipFirstRun } = require('../support/pages');

/* Turning Time Tracking off reaches the whole workspace, so these tests use one of their own and leave the shared one alone. */
test.describe.configure({ mode: 'serial', timeout: 120000 });

const TIME = 'alianhub-time-tracking';
const NAV_PREFERENCES = '/api/v2/users/nav-preferences';

let workspace;

async function workspaceOfItsOwn(state) {
    const suffix = uniqueSuffix();
    const ownerEmail = emailFor('owner', `time${suffix}`);
    await registerVerifiedAccount(state.baseURL, { firstName: 'Tess', lastName: `Owner${suffix}`, email: ownerEmail });
    const companyId = await createWorkspace(state.baseURL, { email: ownerEmail, name: `Time ${suffix}` });
    const ownerSession = await login(state.baseURL, ownerEmail);
    const owner = createApiClient({ baseURL: state.baseURL, accessToken: ownerSession.accessToken, companyId });
    assertOk(await owner.put(NAV_PREFERENCES, { mode: 'full' }), 'full rail for the owner');
    const memberEmail = emailFor('member', `time${suffix}`);
    await inviteMember({ baseURL: state.baseURL, ownerApi: owner, companyId, role: 'member', email: memberEmail, firstName: 'Mo', lastName: `Member${suffix}` });
    const memberSession = await login(state.baseURL, memberEmail);
    const member = createApiClient({ baseURL: state.baseURL, accessToken: memberSession.accessToken, companyId });
    return { companyId, ownerEmail, owner, member };
}

test.beforeAll(async () => {
    workspace = await workspaceOfItsOwn(readState());
});

test('every workspace has Time Tracking as an active bundled plugin', async () => {
    const listed = await workspace.owner.get('/api/v2/plugins');
    assertOk(listed, 'list plugins');
    expect((listed.body.data || []).find((p) => p.pluginId === TIME)).toMatchObject({ status: 'active', bundled: true, pluginType: 'feature' });
});

test('turning it off refuses the time routes, and turning it on lets them through again', async () => {
    const { owner, member } = workspace;
    expect((await member.get('/api/v2/timetracker/running')).status).toBe(200);

    assertOk(await owner.post(`/api/v2/plugins/${TIME}/deactivate`), 'deactivate');
    for (const path of ['/api/v2/timetracker/running', '/api/v1/timesheet/week', '/api/v2/timesheet-approval/mine']) {
        const refused = await member.get(path);
        expect([path, refused.status, refused.body.code]).toEqual([path, 403, 'time_tracking_off']);
    }

    assertOk(await owner.post(`/api/v2/plugins/${TIME}/activate`), 'activate');
    expect((await member.get('/api/v2/timetracker/running')).status).toBe(200);
});

test('it can be uninstalled and installed again like PDF Tools', async () => {
    const { owner, member } = workspace;
    assertOk(await owner.post(`/api/v2/plugins/${TIME}/uninstall`), 'uninstall');
    expect((await member.get('/api/v2/timetracker/running')).body).toMatchObject({ code: 'time_tracking_off' });

    assertOk(await owner.post('/api/v2/plugins/install', { pluginId: TIME }), 'install again');
    expect((await member.get('/api/v2/timetracker/running')).status).toBe(200);
});

test.describe('the app follows the plugin', () => {
    test.use({ expectedConsoleErrors: [/403 \(Forbidden\)/] });

    test('Time leaves the rail and settings, and its pages open the plugin page instead', async ({ page }) => {
        const { companyId, ownerEmail, owner } = workspace;
        const settled = (part) => page.waitForResponse((res) => res.url().includes(part) && res.request().method() === 'GET');
        const pluginsLoaded = settled('/api/v2/plugins');
        await skipFirstRun(page);
        await signInThroughForm(page, { email: ownerEmail, password: PASSWORD, companyId });
        await pluginsLoaded;
        const rail = page.locator('.ah-rail__item', { hasText: /^Time$/ });

        const trackerCard = settled('/api/v2/tracker/desktop-app');
        await page.goto(`/#/${companyId}/settings/time-tracking`);
        await trackerCard;
        await expect(page).toHaveURL(/settings\/time-tracking/);
        await expect(rail).toHaveCount(1);
        await expect(page.getByText('Connect this workspace')).toBeVisible();

        assertOk(await owner.post(`/api/v2/plugins/${TIME}/deactivate`), 'deactivate');
        await expect(rail).toHaveCount(0);
        await page.goto(`/#/${companyId}/timesheet/user`);
        await expect(page).toHaveURL(new RegExp(`/app/${TIME}$`));
        await page.goto(`/#/${companyId}/settings/time-tracking`);
        await expect(page).toHaveURL(new RegExp(`/app/${TIME}$`));

        assertOk(await owner.post(`/api/v2/plugins/${TIME}/activate`), 'activate');
        await expect(rail).toHaveCount(1);
        await page.goto(`/#/${companyId}/timesheet/user`);
        await expect(page).toHaveURL(/timesheet\/user/);
    });
});
