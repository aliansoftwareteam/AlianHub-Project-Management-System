/* eslint-env browser */
const { test, expect, asRole } = require('../support/test');
const { createProject, createTask, readTask, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');
const { newMember } = require('../support/twoPeople');

test.describe.configure({ timeout: 120000 });

async function projectOf({ state, owner, people, tasks }) {
    const suffix = uniqueSuffix();
    const project = await createProject(owner.api, { name: `Rows ${suffix}`, assigneeIds: [owner.uid, ...people], createdBy: owner.uid });
    const made = {};
    for (const [name, assigneeIds] of Object.entries(tasks)) {
        const TaskName = `${name} ${suffix}`;
        // eslint-disable-next-line no-await-in-loop
        made[name] = { ...await createTask(owner.api, { project, name: TaskName, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds }), TaskName };
    }
    const status = (type) => project.taskStatusData.find((row) => row.type === type).key;
    return { project, suffix, tasks: made, todo: status('default_active'), doing: status('active'), url: (tab) => `/#/${state.companyId}/project/${project._id}/p?tab=${tab}` };
}

const lane = (page, id) => page.locator(`[data-lane="assignee:${id}"]`);
const cell = (page, statusKey, id) => page.locator(`[data-cell="${statusKey}|assignee:${id}"]`);
const chooseRows = async (page, choice) => {
    await page.locator('[data-test="board-rows"]').click();
    await page.locator(`[data-rows-choice="${choice}"]`).click();
};
const held = async (api, task) => {
    const now = await readTask(api, task._id);
    return { people: now.AssigneeUserId.map(String).sort(), status: now.statusKey };
};

async function dragTo(page, row, target) {
    await row.hover();
    const from = await row.locator('.draggable_icon').first().boundingBox();
    const to = await target.boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 4, from.y + from.height / 2 + 8, { steps: 4 });
    await page.mouse.move(to.x + Math.min(60, to.width / 2), to.y + to.height / 2, { steps: 20 });
    await page.waitForTimeout(300);
    await page.mouse.up();
}

test.describe('rows in the List and the Table', () => {
    test.use(asRole('owner'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('the List splits by person with its groups inside; a drop saves the person and the status, and an added task starts with both', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Neha' });
        const { tasks, suffix, todo, doing, url } = await projectOf({ state, owner, people: [member.userId], tasks: { Mine: [owner.uid], Shared: [owner.uid, member.userId], Loose: [] } });
        const rowIn = (where, task) => where.locator('.lv2__row', { hasText: task.TaskName });

        await page.goto(url('ProjectListView'));
        await expect(page.getByText(tasks.Mine.TaskName)).toBeVisible();
        await expect(page.locator('[data-lane]')).toHaveCount(0);
        await chooseRows(page, 'assignee');
        await expect(rowIn(cell(page, todo, owner.uid), tasks.Shared)).toBeVisible();
        await expect(rowIn(cell(page, todo, member.userId), tasks.Shared)).toBeVisible();
        await expect(rowIn(cell(page, todo, ''), tasks.Loose)).toBeVisible();

        await dragTo(page, rowIn(cell(page, todo, owner.uid), tasks.Mine), cell(page, doing, member.userId));
        await expect.poll(() => held(owner.api, tasks.Mine)).toEqual({ people: [String(member.userId)], status: doing });
        await expect(rowIn(cell(page, doing, member.userId), tasks.Mine)).toBeVisible();
        await expect(rowIn(cell(page, todo, owner.uid), tasks.Mine)).toHaveCount(0);

        const added = `Added ${suffix}`;
        const target = cell(page, doing, member.userId);
        await target.locator('.lv2__add').click();
        await target.locator('.lv2__create input[type="text"]').first().fill(added);
        await target.locator('.lv2__create .save__btn-primary').click();
        await expect(rowIn(target, { TaskName: added })).toBeVisible();

        await lane(page, member.userId).locator('.lv2__lane-head').click();
        await expect(cell(page, doing, member.userId)).toHaveCount(0);
        await page.reload();
        await expect(page.getByText(tasks.Loose.TaskName)).toBeVisible();
        await chooseRows(page, 'assignee');
        await expect(lane(page, member.userId).locator('.lv2__lane-head')).toHaveAttribute('aria-expanded', 'false');
        await lane(page, member.userId).locator('.lv2__lane-head').click();
        await expect(rowIn(cell(page, doing, member.userId), { TaskName: added })).toBeVisible();
    });

    test('the Table shows the same rows, and follows a change made elsewhere', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Neha' });
        const { project, tasks, todo, url } = await projectOf({ state, owner, people: [member.userId], tasks: { Mine: [owner.uid], Shared: [owner.uid, member.userId] } });
        const count = (id) => lane(page, id).locator('.tv2__group-count');

        await page.goto(url('TableView'));
        await expect(page.getByText(tasks.Mine.TaskName)).toBeVisible();
        await chooseRows(page, 'assignee');
        await expect(cell(page, todo, owner.uid).getByText(tasks.Mine.TaskName)).toBeVisible();
        await expect(cell(page, todo, member.userId).getByText(tasks.Shared.TaskName)).toBeVisible();
        await expect(count(owner.uid)).toHaveText('2');
        await expect(count(member.userId)).toHaveText('1');

        const TaskName = `Later ${uniqueSuffix()}`;
        await createTask(owner.api, { project, name: TaskName, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds: [member.userId] });
        await expect(count(member.userId)).toHaveText('2');
        await expect(cell(page, todo, member.userId).getByText(TaskName)).toBeVisible();

        await page.locator('[data-test="board-rows"]').click();
        await page.locator('[data-rows-choice="none"]').click();
        await expect(page.locator('[data-lane]')).toHaveCount(0);
        await expect(page.getByText(tasks.Shared.TaskName)).toHaveCount(1);
    });
});
