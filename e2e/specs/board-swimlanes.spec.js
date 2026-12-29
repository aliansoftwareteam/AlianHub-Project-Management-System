/* eslint-env browser */
const { test, expect, asRole } = require('../support/test');
const { createProject, createTask, readTask, uniqueSuffix } = require('../support/fixtures');
const { skipFirstRun } = require('../support/pages');
const { newMember } = require('../support/twoPeople');

test.describe.configure({ timeout: 120000 });

async function boardOf({ state, owner, people, tasks }) {
    const suffix = uniqueSuffix();
    const project = await createProject(owner.api, { name: `Rows ${suffix}`, assigneeIds: [owner.uid, ...people], createdBy: owner.uid });
    const made = {};
    for (const [name, assigneeIds] of Object.entries(tasks)) {
        const TaskName = `${name} ${suffix}`;
        // eslint-disable-next-line no-await-in-loop
        made[name] = { ...await createTask(owner.api, { project, name: TaskName, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds }), TaskName };
    }
    return { project, tasks: made, url: `/#/${state.companyId}/project/${project._id}/p?tab=ProjectKanban` };
}

const lane = (page, id) => page.locator(`[data-lane="${id}"]`);
const person = (page, id) => lane(page, `assignee:${id}`);
const count = (row) => row.locator('.kanban-lane__count');
const chooseRows = async (page, choice) => {
    await page.locator('[data-test="board-rows"]').click();
    await page.locator(`[data-rows-choice="${choice}"]`).click();
    await expect(page.locator('[data-rows-choice]')).toHaveCount(0);
};

test.describe('the Board in rows', () => {
    test.use(asRole('owner'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('by assignee: a shared task is in both rows, a free person has a row, and a folded row stays folded after a reload', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Neha' });
        const { tasks, url } = await boardOf({ state, owner, people: [member.userId], tasks: { Mine: [owner.uid], Shared: [owner.uid, member.userId], Loose: [] } });

        await page.goto(url);
        await expect(page.getByText(tasks.Mine.TaskName)).toBeVisible();
        await chooseRows(page, 'assignee');
        await expect(count(person(page, owner.uid))).toHaveText('2');
        await expect(count(person(page, member.userId))).toHaveText('1');
        await expect(person(page, member.userId)).toContainText(tasks.Shared.TaskName);
        await expect(lane(page, 'assignee:')).toContainText(tasks.Loose.TaskName);

        await person(page, member.userId).getByRole('button', { expanded: true }).first().click();
        await expect(person(page, member.userId).locator('.kanban-card')).toHaveCount(0);
        await page.reload();
        await chooseRows(page, 'assignee');
        await expect(person(page, member.userId).locator('.kanban-lane__toggle')).toHaveAttribute('aria-expanded', 'false');
        await expect(person(page, owner.uid).locator('.kanban-card')).toHaveCount(2);
    });

    test('a task another person adds is counted without a reload', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const { project, tasks, url } = await boardOf({ state, owner, people: [], tasks: { First: [owner.uid] } });
        await page.goto(url);
        await expect(page.getByText(tasks.First.TaskName)).toBeVisible();
        await chooseRows(page, 'assignee');
        await expect(count(person(page, owner.uid))).toHaveText('1');
        await createTask(owner.api, { project, name: `Second ${uniqueSuffix()}`, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds: [owner.uid] });
        await expect(count(person(page, owner.uid))).toHaveText('2');
    });
});

/* A real pointer drag, as the Board library listens for it. `at` picks the point in the target cell. */
async function dragTo(page, card, cell) {
    await card.scrollIntoViewIfNeeded();
    const a = await card.boundingBox();
    const b = await cell.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + 12);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 8, a.y + 20, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2, b.y + 14, { steps: 20 });
    await page.waitForTimeout(300);
    await page.mouse.up();
}

test.describe('work in the rows', () => {
    test.use(asRole('owner'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    const held = async (api, task) => {
        const now = await readTask(api, task._id);
        return { people: now.AssigneeUserId.map(String).sort(), status: now.statusKey };
    };
    const cellOf = (page, statusKey, id) => page.locator(`[data-cell="${statusKey}|assignee:${id}"]`);
    const cardIn = (cell, task) => cell.locator('.kanban-card', { hasText: task.TaskName });

    test('a drop swaps only the row\'s person, a drop on another row and column saves both, and both hold after a reload', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Neha' });
        const third = (await newMember({ state, loginAs, firstName: 'Amit' })).member;
        const { project, tasks, url } = await boardOf({ state, owner, people: [member.userId, third.userId], tasks: { Shared: [owner.uid, member.userId], Mine: [owner.uid] } });
        const todo = project.taskStatusData.find((row) => row.type === 'default_active').key;
        const doing = project.taskStatusData.find((row) => row.type === 'active').key;

        await page.goto(url);
        await expect(page.getByText(tasks.Shared.TaskName)).toBeVisible();
        await chooseRows(page, 'assignee');

        await dragTo(page, cardIn(cellOf(page, todo, owner.uid), tasks.Shared), cellOf(page, todo, third.userId));
        await expect.poll(() => held(owner.api, tasks.Shared)).toEqual({ people: [member.userId, third.userId].map(String).sort(), status: todo });
        await expect(cardIn(cellOf(page, todo, third.userId), tasks.Shared)).toBeVisible();
        await expect(cardIn(cellOf(page, todo, member.userId), tasks.Shared)).toBeVisible();

        await dragTo(page, cardIn(cellOf(page, todo, owner.uid), tasks.Mine), cellOf(page, doing, member.userId));
        await expect.poll(() => held(owner.api, tasks.Mine)).toEqual({ people: [String(member.userId)], status: doing });

        await dragTo(page, cardIn(cellOf(page, todo, member.userId), tasks.Shared), cellOf(page, doing, member.userId));
        await expect.poll(() => held(owner.api, tasks.Shared)).toEqual({ people: [member.userId, third.userId].map(String).sort(), status: doing });

        await page.reload();
        await expect(page.getByText(tasks.Mine.TaskName)).toBeVisible();
        await chooseRows(page, 'assignee');
        await expect(cardIn(cellOf(page, doing, member.userId), tasks.Mine)).toBeVisible();
        await expect(cardIn(cellOf(page, doing, member.userId), tasks.Shared)).toBeVisible();
    });

    test('rows work with columns by priority, whichever is chosen first, and a drop saves both', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Neha' });
        const { tasks, url } = await boardOf({ state, owner, people: [member.userId], tasks: { Mine: [owner.uid] } });
        const groupBy = async (name) => {
            await page.getByRole('button', { name: 'Group by', exact: true }).click();
            await page.getByRole('option', { name, exact: true }).click();
        };
        await page.goto(url);
        await expect(page.getByText(tasks.Mine.TaskName)).toBeVisible();

        await chooseRows(page, 'assignee');
        await groupBy('Priority');
        await expect(cardIn(cellOf(page, 'MEDIUM', owner.uid), tasks.Mine)).toBeVisible();
        await groupBy('Status');
        await chooseRows(page, 'none');
        await groupBy('Priority');
        await chooseRows(page, 'assignee');
        await expect(cardIn(cellOf(page, 'MEDIUM', owner.uid), tasks.Mine)).toBeVisible();

        await dragTo(page, cardIn(cellOf(page, 'MEDIUM', owner.uid), tasks.Mine), cellOf(page, 'HIGH', member.userId));
        await expect(cardIn(cellOf(page, 'HIGH', member.userId), tasks.Mine)).toBeVisible();
        await expect.poll(async () => {
            const now = await readTask(owner.api, tasks.Mine._id);
            return [now.Task_Priority, ...now.AssigneeUserId.map(String)];
        }).toEqual(['HIGH', String(member.userId)]);
    });

    test('a task added in a cell has its person and its status', async ({ page, state, loginAs }) => {
        const { owner, member } = await newMember({ state, loginAs, firstName: 'Neha' });
        const { project, tasks, url } = await boardOf({ state, owner, people: [member.userId], tasks: { First: [owner.uid] } });
        const doing = project.taskStatusData.find((row) => row.type === 'active').key;
        await page.goto(url);
        await expect(page.getByText(tasks.First.TaskName)).toBeVisible();
        await chooseRows(page, 'assignee');
        const cell = cellOf(page, doing, member.userId);
        await cell.hover();
        await cell.locator('.kanban-lane__add').click();
        const name = `Added ${uniqueSuffix()}`;
        await cell.locator('.input__type-taskname input, input.input__type-taskname').first().fill(name);
        await page.keyboard.press('Enter');
        await expect(cell.locator('.kanban-card', { hasText: name })).toBeVisible();
        await expect(count(person(page, member.userId))).toHaveText('1');
    });
});
