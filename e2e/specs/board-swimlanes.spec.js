/* eslint-env browser */
const { test, expect, asRole } = require('../support/test');
const { createProject, createTask, uniqueSuffix } = require('../support/fixtures');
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
