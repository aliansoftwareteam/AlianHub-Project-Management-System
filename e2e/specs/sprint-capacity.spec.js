/* eslint-env browser */
const AxeBuilder = require('@axe-core/playwright').default;
const { test, expect, asRole } = require('../support/test');
const { createFolder, createList, createProject, createTask, uniqueSuffix } = require('../support/fixtures');
const { fadesFinished, skipFirstRun } = require('../support/pages');
const { newMember } = require('../support/twoPeople');

test.describe.configure({ timeout: 120000 });

const HOUR = 60;
const DATES = { startDate: '2026-01-05T00:00:00.000Z', endDate: '2026-01-16T23:59:59.999Z' };

const ok = (res, what) => {
    expect(res.status, `${what}: ${JSON.stringify(res.body).slice(0, 200)}`).toBeLessThan(400);
    expect(res.body.status, what).toBe(true);
    return res.body.data;
};

const estimate = async ({ state, owner, project, task, hours }) => ok(await owner.api.patch('/api/v2/tasks', {
    action: 'updateTaskTotalEstimate',
    firebaseObj: { totalEstimatedTime: hours * HOUR },
    projectData: { _id: String(project._id), CompanyId: state.companyId },
    taskData: { _id: String(task._id), sprintId: task.sprintId },
    obj: {},
    userData: { id: owner.uid, Employee_Name: 'Owner', companyOwnerId: owner.uid },
}), 'estimate');

/* A planned sprint of ten working days in January, with `hours` of work for one person who is away for two of them. */
async function sprintWithWork({ state, owner, person, hours, label = 'Capacity', inFolder = false }) {
    const suffix = uniqueSuffix();
    const project = await createProject(owner.api, { name: `${label} ${suffix}`, assigneeIds: [owner.uid, person.userId], createdBy: owner.uid });
    const name = `Sprint ${suffix}`;
    const user = { id: owner.uid, Employee_Name: 'Owner' };
    const folder = inFolder ? await createFolder(owner.api, { project, name: `Launch ${suffix}`, user }) : undefined;
    const list = await createList(owner.api, { project, name, user, folder });
    const sprint = { ...list, _id: String(list._id || list.id), name };
    ok(await owner.api.post('/api/v2/sprints/scrum', { sprintId: sprint._id, isScrum: true, ...DATES }), 'dates');
    ok(await owner.api.post('/api/v1/pto', { userId: person.userId, status: 'approved', startDate: '2026-01-07', endDate: '2026-01-08', hoursPerDay: 9 }), 'time off');
    const task = await createTask(owner.api, { project, sprint, name: `Checkout ${suffix}`, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds: [person.userId] });
    await estimate({ state, owner, project, task, hours });
    return { project, folder, sprint, task: { ...task, TaskName: `Checkout ${suffix}` }, url: `/#/${state.companyId}/project/${project._id}/s/${sprint._id}` };
}

const chip = (page) => page.locator('[data-test="capacity-chip"]');
const panel = (page) => page.getByRole('dialog', { name: /capacity/ });
const warning = (page) => page.getByRole('alertdialog');
const accessibilityFaults = async (page, selector) => {
    await fadesFinished(page);
    const { violations } = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    return violations.map((fault) => `${selector} ${fault.id}: ${fault.nodes.map((node) => `${node.target.join(' ')} [${(node.any[0] && node.any[0].message) || ''}]`).join(' | ')}`);
};
const start = async (page) => {
    await page.locator('.ph2__crumb .lm__more').click();
    await page.locator('.task-menu [data-item="start-sprint"]').click();
};
const stateOf = async (owner, sprintId) => (await owner.api.get('/api/v2/sprints/report', { query: { sprintId } })).body.data.state;

test.describe('sprint capacity', () => {
    test.use({ ...asRole('owner'), timezoneId: 'UTC', viewport: { width: 1600, height: 900 } });
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('the header and the panel say 75h of 64h, and an estimate changed elsewhere changes them', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Ravi' });
        const { project, sprint, task, url } = await sprintWithWork({ state, owner, person: member, hours: 75 });

        await page.goto(url);
        await expect(chip(page)).toHaveText(/75h of 64h\s*11h over/);
        await chip(page).focus();
        await page.keyboard.press('Enter');
        await expect(panel(page).locator('[data-test="capacity-team"]')).toContainText('75h of 64h');
        const row = panel(page).locator('[data-test="capacity-person"]').first();
        await expect(row).toContainText('Ravi');
        await expect(row).toContainText('2 days off');
        await row.getByRole('button').first().press('Enter');
        await expect(row.locator('[data-test="capacity-task"]')).toContainText(task.TaskName);
        await page.keyboard.press('Escape');
        await expect(panel(page)).toHaveCount(0);

        await estimate({ state, owner, project, task: { ...task, sprintId: sprint._id }, hours: 60 });
        await expect(chip(page)).toHaveText(/60h of 64h\s*4h free/);
    });

    test('the planning screen shows the same figures on the sprint, and opens the same panel', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Ravi' });
        const { project, sprint, task } = await sprintWithWork({ state, owner, person: member, hours: 75 });

        await page.goto(`/#/${state.companyId}/project/${project._id}/p?tab=BacklogView`);
        const card = page.getByRole('article', { name: sprint.name });
        await expect(chip(card)).toHaveText(/75h of 64h\s*11h over/);
        expect(await accessibilityFaults(page, '.bv__card-head')).toEqual([]);
        await chip(card).click();
        await expect(panel(page).locator('[data-test="capacity-team"]')).toContainText('75h of 64h');
        await expect(panel(page).locator('[data-test="capacity-person"]').first()).toContainText('Ravi');
        await page.keyboard.press('Escape');
        await expect(panel(page)).toHaveCount(0);
        await expect(chip(card)).toBeFocused();

        await estimate({ state, owner, project, task: { ...task, sprintId: sprint._id }, hours: 60 });
        await expect(chip(card)).toHaveText(/60h of 64h\s*4h free/);
    });

    test('a folder of several lists gives the capacity on the line of the open sprint alone, in the List view and on the Calendar', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Ravi' });
        const { project, folder, sprint } = await sprintWithWork({ state, owner, person: member, hours: 75, inFolder: true });
        await createList(owner.api, { project, name: `Ideas ${uniqueSuffix()}`, user: { id: owner.uid, Employee_Name: 'Owner' }, folder });
        const reads = [];
        page.on('request', (request) => { if (request.url().includes('/sprints/capacity?')) reads.push(request.url()); });

        for (const [tab, line, fold, opened] of [
            ['ProjectListView', '.lv2__sprint', '.lv2__sprint-head', '.lv2__sprint-head[aria-expanded="true"]'],
            ['Calendar', '.sprint', '.spr__id', '.spr__head.is-open'],
        ]) {
            await page.goto(`/#/${state.companyId}/project/${project._id}/f/${folder._id}?tab=${tab}`);
            const own = page.locator(line).filter({ has: page.locator(fold, { hasText: sprint.name }) });
            /* The lists are drawn again while the page loads, which can fold the one just opened. An open one shows its
             * capacity only once that is read, so a missing figure does not mean it is folded. */
            await expect(async () => {
                await expect(own).toHaveCount(1, { timeout: 5000 });
                if (!await own.locator(opened).count()) await own.locator(fold).click({ timeout: 5000 });
                await expect(chip(own)).toHaveCount(1, { timeout: 5000 });
            }).toPass();
            await expect(chip(page)).toHaveCount(1);
            await expect(chip(own)).toHaveText(/75h of 64h\s*11h over/);
            await chip(own).click();
            await expect(panel(page).locator('[data-test="capacity-team"]')).toContainText('75h of 64h');
            await page.keyboard.press('Escape');
            await expect(panel(page)).toHaveCount(0);
        }
        expect(new Set(reads.map((url) => new URL(url).searchParams.get('sprintId')))).toEqual(new Set([sprint._id]));
    });

    test('starting an over-full sprint warns, and starts only when told to', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Ravi' });
        const { sprint, url } = await sprintWithWork({ state, owner, person: member, hours: 75 });

        await page.goto(url);
        await start(page);
        await expect(warning(page)).toContainText('11h too much');
        await warning(page).getByRole('button', { name: 'Review capacity' }).click();
        await expect(panel(page)).toBeVisible();
        await page.keyboard.press('Escape');
        expect(await stateOf(owner, sprint._id)).toBe('planned');

        await start(page);
        await expect(warning(page)).toContainText('11h too much');
        await warning(page).getByRole('button', { name: 'Start anyway' }).click();
        await expect.poll(() => stateOf(owner, sprint._id)).not.toBe('planned');
    });

    test('a sprint that fits starts at once', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Neha' });
        const { sprint, url } = await sprintWithWork({ state, owner, person: member, hours: 20 });

        await page.goto(url);
        await expect(chip(page)).toHaveText(/20h of 64h\s*44h free/);
        await start(page);
        await expect.poll(() => stateOf(owner, sprint._id)).not.toBe('planned');
        await expect(warning(page)).toHaveCount(0);
    });

    test('a lead sets the hours a person gives to the sprint and adds a teammate, and the sprint keeps the figures it started with', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Ravi' });
        const { project, sprint, url } = await sprintWithWork({ state, owner, person: member, hours: 20 });

        await page.goto(url);
        await chip(page).click();
        const rows = panel(page).locator('[data-test="capacity-person"]');
        await rows.first().getByRole('button').first().click();
        const hours = rows.first().getByRole('spinbutton', { name: 'Hours a day in this sprint' });
        await hours.fill('4');
        await hours.press('Tab');
        await expect(panel(page).locator('[data-test="capacity-team"]')).toContainText('20h of 32h');
        await expect(chip(page)).toHaveText(/20h of 32h\s*12h free/);

        await panel(page).getByRole('combobox', { name: 'Add a person' }).selectOption(String(owner.uid));
        await expect(rows).toHaveCount(2);
        await page.keyboard.press('Escape');

        await start(page);
        await expect.poll(async () => (await owner.api.get('/api/v2/sprints/report', { query: { sprintId: sprint._id } })).body.data.capacity)
            .toEqual({ availableMinutes: 112 * HOUR, assignedMinutes: 20 * HOUR, peopleOver: 0 });

        await page.goto(`/#/${state.companyId}/reports/sprint`);
        await page.getByRole('combobox', { name: 'Project', exact: true }).selectOption(String(project._id));
        await expect(page.locator('[data-test="report-capacity"]')).toHaveText('Planned 20h of 112h available when it started');
    });

    test('at 390 px the panel is a full-width sheet, and the page does not scroll sideways for it', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Ravi' });
        const { url } = await sprintWithWork({ state, owner, person: member, hours: 75 });

        await page.setViewportSize({ width: 390, height: 844 });
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.goto(url);
        await expect(chip(page)).toHaveText(/11h over/);
        await chip(page).click();
        const box = await panel(page).boundingBox();
        expect([box.x, box.width]).toEqual([0, 390]);
        expect(await panel(page).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    });

    for (const theme of ['light', 'dark']) {
        test(`the summary, the panel and the warning can be read and worked by keyboard in ${theme} mode`, async ({ page, state, loginAs }) => {
            const { owner, member } = await newMember({ state, loginAs, firstName: 'Ravi' });
            const { url } = await sprintWithWork({ state, owner, person: member, hours: 75 });
            await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
            await page.addInitScript((value) => localStorage.setItem('ah.theme', value), theme);
            await page.goto(url);
            await expect(chip(page)).toHaveText(/11h over/);
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
            const faults = await accessibilityFaults(page, '[data-test="capacity-chip"]');

            await chip(page).focus();
            await page.keyboard.press('Enter');
            const toggle = panel(page).locator('[data-test="capacity-person"]').getByRole('button').first();
            await toggle.press('Enter');
            const hours = panel(page).getByRole('spinbutton', { name: 'Hours a day in this sprint' });
            await hours.fill('6');
            await page.keyboard.press('Enter');
            await expect(panel(page).locator('[data-test="capacity-team"]')).toContainText('75h of 48h');
            await expect(hours).toBeFocused();
            for (let presses = 0; presses < 12; presses += 1) {
                await page.keyboard.press('Tab');
                expect(await panel(page).evaluate((node) => node.contains(document.activeElement))).toBe(true);
            }
            faults.push(...await accessibilityFaults(page, '[role="dialog"]'));
            await page.screenshot({ path: test.info().outputPath(`panel-${theme}.png`) });
            await page.keyboard.press('Escape');
            await expect(chip(page)).toBeFocused();

            await start(page);
            await expect(warning(page)).toContainText('27h too much');
            faults.push(...await accessibilityFaults(page, '[role="alertdialog"]'));
            await page.screenshot({ path: test.info().outputPath(`warning-${theme}.png`) });
            expect(faults).toEqual([]);
        });
    }
});
