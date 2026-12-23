/* eslint-env browser */
const { test, expect, asRole } = require('../support/test');
const { createProject, createTask, readTask, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');

test.describe.configure({ timeout: 120000 });

const ok = (res, what) => {
    expect(res.status, `${what}: ${JSON.stringify(res.body).slice(0, 200)}`).toBeLessThan(400);
    expect(res.body.status, what).toBe(true);
    return res.body.data;
};

/* A project whose backlog holds `names`, two points each. */
async function projectWithBacklog({ state, owner, names }) {
    const suffix = uniqueSuffix();
    const project = await createProject(owner.api, { name: `Planning ${suffix}`, assigneeIds: [owner.uid], createdBy: owner.uid });
    const backlog = ok(await owner.api.post('/api/v2/sprints/backlog', { projectId: String(project._id) }), 'backlog');
    const tasks = [];
    for (const name of names) {
        // eslint-disable-next-line no-await-in-loop
        const task = await createTask(owner.api, { project, name: `${name} ${suffix}`, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds: [owner.uid], sprint: backlog });
        // eslint-disable-next-line no-await-in-loop
        ok(await owner.api.patch('/api/v2/tasks', {
            action: 'updatePoints', firebaseObj: { points: 2 }, projectData: { _id: project._id, ProjectName: project.ProjectName, CompanyId: state.companyId },
            taskData: { ...task, sprintId: backlog._id, ProjectID: project._id }, userData: { id: owner.uid, Employee_Name: 'Owner', companyOwnerId: owner.uid },
        }), 'points');
        tasks.push({ ...task, TaskName: `${name} ${suffix}` });
    }
    return { project, backlog, tasks, url: `/#/${state.companyId}/project/${project._id}/p?tab=BacklogView` };
}

const backlogPane = (page) => page.getByRole('region', { name: 'Backlog', exact: true });
const card = (page, name) => page.getByRole('article', { name });
const names = (section) => section.locator('.pr__title').allInnerTexts();

async function dragOnto(page, row, target) {
    const a = await row.locator('.pr__title').boundingBox();
    const b = await target.boundingBox();
    await page.mouse.move(a.x + 10, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 24, a.y + a.height / 2 + 10, { steps: 5 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 });
    await page.waitForTimeout(250);
    await page.mouse.up();
}

test.describe('planning a sprint', () => {
    test.use(asRole('owner'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('a lead makes a sprint, drags two ticked tasks in, orders them, and starts it', async ({ state, loginAs, page }) => {
        const owner = await loginAs('owner');
        const { tasks, url } = await projectWithBacklog({ state, owner, names: ['Cart', 'Coupons', 'Search'] });
        await page.goto(url);
        await expect(backlogPane(page).locator('.pr')).toHaveCount(3);

        await page.getByRole('button', { name: 'New sprint' }).click();
        const form = page.getByRole('form', { name: 'New sprint' });
        const sprintName = await form.getByLabel('Name').inputValue();
        expect(sprintName).not.toBe('');
        await form.getByLabel('Sprint goal').fill('Sell more');
        await form.getByRole('button', { name: 'Create sprint' }).click();
        const sprint = card(page, sprintName);
        await expect(sprint).toContainText('Sell more');

        const row = (task) => page.locator(`[data-task="${task._id}"]`);
        await row(tasks[0]).getByRole('checkbox').check();
        await row(tasks[1]).getByRole('checkbox').check();
        await dragOnto(page, row(tasks[0]), sprint.locator('.pk__drop'));
        await expect(sprint.locator('.ptot')).toHaveAttribute('data-points', '4');
        await expect.poll(() => names(sprint)).toEqual([tasks[0].TaskName, tasks[1].TaskName]);
        await expect.poll(async () => String((await readTask(owner.api, tasks[1]._id)).sprintId)).toBe(await sprint.getAttribute('data-section'));

        await dragOnto(page, row(tasks[1]), row(tasks[0]));
        await expect.poll(() => names(sprint)).toEqual([tasks[1].TaskName, tasks[0].TaskName]);
        await page.waitForTimeout(1500);
        await page.reload();
        await expect.poll(() => names(card(page, sprintName))).toEqual([tasks[1].TaskName, tasks[0].TaskName]);

        await card(page, sprintName).locator('.lm__more').click();
        await page.getByRole('menuitem', { name: 'Start sprint' }).click();
        await expect(card(page, sprintName)).toContainText(/left|Active/i);
    });

    test('a move is undone, and a move made elsewhere shows without a reload', async ({ state, loginAs, page }) => {
        const owner = await loginAs('owner');
        const { project, tasks, url } = await projectWithBacklog({ state, owner, names: ['One', 'Two'] });
        const list = ok(await owner.api.post('/api/v1/sprint', { companyId: state.companyId, projectId: project._id, sprintName: 'Sprint A', folder: null, type: 'addSprint' }), 'list');
        const start = new Date();
        ok(await owner.api.post('/api/v2/sprints/scrum', { sprintId: list._id, isScrum: true, startDate: start, endDate: new Date(start.getTime() + 7 * 86400000) }), 'sprint');
        await page.goto(url);
        const sprint = card(page, 'Sprint A');
        await expect(backlogPane(page).locator('.pr')).toHaveCount(2);

        await page.locator(`[data-task="${tasks[0]._id}"]`).locator('.pk__move').click();
        await page.getByRole('menuitem', { name: 'Sprint A' }).click();
        await expect.poll(() => names(sprint)).toEqual([tasks[0].TaskName]);
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect.poll(() => names(backlogPane(page))).toEqual([tasks[0].TaskName, tasks[1].TaskName]);

        ok(await owner.api.post('/api/v2/tasks/bulk', {
            action: 'bulkMove', taskIds: [tasks[1]._id], userData: { id: owner.uid, Employee_Name: 'Owner', companyOwnerId: owner.uid },
            sprintObj: { id: list._id, name: 'Sprint A' }, projectData: { id: project._id, ProjectName: project.ProjectName, ProjectCode: project.ProjectCode },
        }), 'move elsewhere');
        await expect.poll(() => names(sprint), { timeout: 5000 }).toEqual([tasks[1].TaskName]);
    });
});
