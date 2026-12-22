/* eslint-env browser */
const { test, expect, asRole } = require('../support/test');
const { createProject, createTask, readTask, uniqueSuffix } = require('../support/fixtures');
const { listRow, signInThroughForm, skipFirstRun } = require('../support/pages');
const { newMember } = require('../support/twoPeople');

test.describe.configure({ timeout: 120000 });

const ok = (res, what) => {
    expect(res.status, `${what}: ${JSON.stringify(res.body).slice(0, 200)}`).toBeLessThan(400);
    expect(res.body.status, what).toBe(true);
    return res.body.data;
};

async function setInProgress({ state, owner, project, task }) {
    const status = project.taskStatusData.find((row) => row.type === 'active');
    ok(await owner.api.patch('/api/v2/tasks', {
        action: 'updateStatus',
        isUpdateTask: true,
        newStatus: { status: { text: status.name, key: status.key, value: status.value, type: status.type }, statusKey: status.key, statusType: status.type },
        prevStatus: { taskId: task._id, taskName: task.TaskName, statusName: 'To Do', name: 'To Do', updatedTaskName: status.name },
        projectData: { _id: project._id, CompanyId: state.companyId, ProjectName: project.ProjectName },
        task: { _id: task._id, sprintId: task.sprintId, ProjectID: project._id },
        userData: { id: owner.uid, Employee_Name: 'Owner' },
    }), 'status');
}

/* `inProgress` tasks more than `taskCount` stand in a second status, in the way of a drag to the panel. */
async function projectWithEpics({ state, owner, label, taskCount = 1, inProgress = 0, extraAssignees = [], epics = ['Checkout', 'Search'] }) {
    const suffix = uniqueSuffix();
    const project = await createProject(owner.api, { name: `${label} ${suffix}`, assigneeIds: [owner.uid, ...extraAssignees], createdBy: owner.uid });
    const tasks = [];
    for (let i = 1; i <= taskCount + inProgress; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        const name = `${label} ${i} ${suffix}`;
        // eslint-disable-next-line no-await-in-loop
        const task = await createTask(owner.api, { project, name, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds: [owner.uid, ...extraAssignees] });
        tasks.push({ ...task, TaskName: name });
        // eslint-disable-next-line no-await-in-loop
        if (i > taskCount) await setInProgress({ state, owner, project, task: tasks[i - 1] });
    }
    const made = [];
    for (const name of epics) {
        // eslint-disable-next-line no-await-in-loop
        made.push(ok(await owner.api.post('/api/v2/epics', { name: `${name} ${suffix}`, projectId: String(project._id), priority: 'medium', ownerUserId: owner.uid }), `epic ${name}`));
    }
    return { project, tasks, epics: made, suffix };
}

const panel = (page) => page.getByRole('complementary', { name: 'Epics' });
const panelEntry = (page, epic) => panel(page).locator(`[data-panel-epic="${epic._id}"]`);
const noEpicEntry = (page) => panel(page).locator('[data-panel-epic="none"]');
const epicOf = async (api, task) => {
    const id = (await readTask(api, task._id)).epicId;
    return id ? String(id) : null;
};

const statusOf = async (api, task) => (await readTask(api, task._id)).status.text;

/* A real pointer drag: the List and Board libraries start a native HTML5 drag, which is what the panel listens for.
 * `over` is something to cross on the way. */
async function dragTo(page, from, to, { over } = {}) {
    await from.hover();
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    const c = over && await over.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 4 });
    if (c) {
        await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 16 });
        // The library moves the row into the group it is over; let go before that and the way over it proves nothing.
        await page.waitForTimeout(300);
    }
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 16 });
    await page.mouse.up();
}

test.describe('the Epics panel', () => {
    test.use(asRole('owner'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('stays open over a reload, counts "No epic", and five ticked rows dropped on an epic join it for everyone', async ({ page, browser, state, loginAs }) => {
        const { owner, member, email } = await newMember({ state, loginAs, firstName: 'Wren' });
        const { project, tasks, epics: [checkout] } = await projectWithEpics({ state, owner, label: 'Panel', taskCount: 6, extraAssignees: [member.userId] });
        const listUrl = `/#/${state.companyId}/project/${project._id}/s/${tasks[0].sprintId}`;

        await page.goto(listUrl);
        await expect(listRow(page, tasks[5].TaskName)).toBeVisible();
        await page.locator('[data-test="epics-panel-toggle"]').click();
        await expect(panel(page)).toBeVisible();
        await page.reload();
        await expect(panel(page)).toBeVisible();
        await expect(noEpicEntry(page).locator('[data-no-epic-count]')).toHaveText('6');

        const watcher = await browser.newContext({ storageState: { cookies: [], origins: [] } });
        const other = await watcher.newPage();
        await skipFirstRun(other);
        await signInThroughForm(other, { email, password: state.password, companyId: state.companyId });
        await other.goto(listUrl);
        await other.locator('[data-test="epics-panel-toggle"]').click();
        await expect(panelEntry(other, checkout)).toContainText('0/0');

        for (const task of tasks.slice(0, 5)) {
            // eslint-disable-next-line no-await-in-loop
            await listRow(page, task.TaskName).getByRole('checkbox', { name: `Select ${task.TaskName}` }).check();
        }
        const grip = listRow(page, tasks[2].TaskName).locator('.draggable_icon');
        await dragTo(page, grip, panelEntry(page, checkout));

        await expect.poll(async () => Promise.all(tasks.map((task) => epicOf(owner.api, task)))).toEqual([...Array(5).fill(String(checkout._id)), null]);
        await expect(panelEntry(other, checkout)).toContainText('0/5');
        await expect(noEpicEntry(other).locator('[data-no-epic-count]')).toHaveText('1');

        await page.keyboard.press('Escape');
        await dragTo(page, listRow(page, tasks[0].TaskName).locator('.draggable_icon'), noEpicEntry(page));
        await expect.poll(() => epicOf(owner.api, tasks[0])).toBeNull();
        await expect(noEpicEntry(page).locator('[data-no-epic-count]')).toHaveText('2');

        await panelEntry(page, checkout).getByRole('button', { name: `Actions for ${checkout.name}` }).click();
        await page.getByRole('menuitem', { name: 'Mark as done' }).click();
        await expect.poll(async () => (await owner.api.get(`/api/v2/epics/${checkout._id}`)).body.data.status).toBe('done');
        await expect(panelEntry(other, checkout)).toContainText('Done');
        await watcher.close();
    });

    test('a task keeps its status when it is dropped on an epic past another group, in List and Board', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const { project, tasks, epics: [checkout] } = await projectWithEpics({ state, owner, label: 'Past', taskCount: 4, inProgress: 3 });
        const [first, second, third, fourth, , doing] = tasks;
        const joined = (list) => Promise.all(list.map(async (task) => `${await statusOf(owner.api, task)}, ${await epicOf(owner.api, task) === String(checkout._id) ? 'in the epic' : 'in no epic'}`));

        await page.goto(`/#/${state.companyId}/project/${project._id}/s/${first.sprintId}`);
        await expect(listRow(page, doing.TaskName)).toBeVisible();
        await page.locator('[data-test="epics-panel-toggle"]').click();
        await expect(panelEntry(page, checkout)).toBeVisible();
        await dragTo(page, listRow(page, first.TaskName).locator('.draggable_icon'), panelEntry(page, checkout), { over: listRow(page, doing.TaskName) });
        await expect.poll(() => epicOf(owner.api, first)).toBe(String(checkout._id));

        await page.goto(`/#/${state.companyId}/project/${project._id}/p?tab=ProjectKanban`);
        const card = (task) => page.locator(`.kanban-card[data-task-nav="${task._id}"]`);
        await expect(card(doing)).toBeVisible();
        await expect(panelEntry(page, checkout)).toBeVisible();
        await dragTo(page, card(second), panelEntry(page, checkout), { over: card(doing) });
        await expect.poll(() => epicOf(owner.api, second)).toBe(String(checkout._id));

        for (const task of [third, fourth]) {
            // eslint-disable-next-line no-await-in-loop
            await card(task).hover();
            // eslint-disable-next-line no-await-in-loop
            await card(task).getByRole('checkbox', { name: `Select ${task.TaskName}` }).check();
        }
        await dragTo(page, card(third), panelEntry(page, checkout), { over: card(doing) });
        await expect.poll(() => Promise.all([third, fourth].map((task) => epicOf(owner.api, task)))).toEqual([String(checkout._id), String(checkout._id)]);

        await page.waitForTimeout(1000);
        expect(await joined([first, second, third, fourth])).toEqual(Array(4).fill('To Do, in the epic'));
    });

    test('a Board card dropped on an epic joins it; the card chip can be hidden and opens the epic', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const { project, tasks: [task], epics: [, search] } = await projectWithEpics({ state, owner, label: 'Cardchip' });

        await page.goto(`/#/${state.companyId}/project/${project._id}/p?tab=ProjectKanban`);
        const card = page.locator(`.kanban-card[data-task-nav="${task._id}"]`);
        await expect(card).toBeVisible();
        await page.locator('[data-test="epics-panel-toggle"]').click();
        await expect(panelEntry(page, search)).toBeVisible();
        await dragTo(page, card, panelEntry(page, search));
        await expect.poll(() => epicOf(owner.api, task)).toBe(String(search._id));

        const chip = card.locator('.card-epic');
        await expect(chip).toContainText(search.name);
        const chooser = page.getByRole('button', { name: 'Card fields' });
        await chooser.click();
        const epicField = page.getByRole('dialog', { name: 'Card fields' }).locator('[data-column="epic"] input[type="checkbox"]');
        await expect(epicField).toBeChecked();
        await epicField.uncheck();
        await expect(chip).toHaveCount(0);
        await epicField.check();
        await page.keyboard.press('Escape');
        await expect(chip).toBeVisible();

        await chip.click();
        await expect(page).toHaveURL(new RegExp(`tab=EpicsView.*epic=${search._id}`));
    });

    test('in manual order, an epic made from the "+" between two timeline rows stays between them after a reload', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const today = new Date().toISOString().slice(0, 10);
        const { project, epics, suffix } = await projectWithEpics({ state, owner, label: 'Insert', taskCount: 0, epics: ['Alpha', 'Gamma'] });
        for (const epic of epics) {
            // eslint-disable-next-line no-await-in-loop
            ok(await owner.api.put(`/api/v2/epics/${epic._id}`, { startDate: today, dueDate: today }), 'dates');
        }
        const [alpha, gamma] = epics;
        const middle = `Beta ${suffix}`;

        await page.goto(`/#/${state.companyId}/project/${project._id}/p?tab=EpicsView`);
        await page.getByRole('button', { name: 'Timeline', exact: true }).click();
        const rows = page.getByRole('list', { name: 'Timeline' }).getByRole('listitem');
        const names = () => rows.locator('.et__name-text').allInnerTexts();
        await expect.poll(names).toEqual([gamma.name, alpha.name]);

        const gap = page.getByRole('button', { name: `New epic above ${alpha.name}` });
        await rows.filter({ hasText: alpha.name }).hover();
        await gap.click();
        await page.keyboard.type(middle);
        await page.keyboard.press('Enter');
        await expect.poll(names).toEqual([gamma.name, middle, alpha.name]);

        await page.reload();
        await page.getByRole('button', { name: 'Timeline', exact: true }).click();
        await expect.poll(names).toEqual([gamma.name, middle, alpha.name]);
    });

    test('that "+" also holds between two epics with one place in the order', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const today = new Date().toISOString().slice(0, 10);
        const { project, epics: [alpha, gamma], suffix } = await projectWithEpics({ state, owner, label: 'Tie', taskCount: 0, epics: ['Alpha', 'Gamma'] });
        for (const epic of [alpha, gamma]) {
            // eslint-disable-next-line no-await-in-loop
            ok(await owner.api.put(`/api/v2/epics/${epic._id}`, { startDate: today, dueDate: today, sortIndex: 5 }), 'dates and place');
        }
        const middle = `Beta ${suffix}`;

        await page.goto(`/#/${state.companyId}/project/${project._id}/p?tab=EpicsView`);
        await page.getByRole('button', { name: 'Timeline', exact: true }).click();
        const rows = page.getByRole('list', { name: 'Timeline' }).getByRole('listitem');
        const names = () => rows.locator('.et__name-text').allInnerTexts();
        await expect.poll(names).toEqual([alpha.name, gamma.name]);
        await rows.filter({ hasText: gamma.name }).hover();
        await page.getByRole('button', { name: `New epic above ${gamma.name}` }).click();
        await page.keyboard.type(middle);
        await page.keyboard.press('Enter');
        await expect.poll(names).toEqual([alpha.name, middle, gamma.name]);
        await page.reload();
        await page.getByRole('button', { name: 'Timeline', exact: true }).click();
        await expect.poll(names).toEqual([alpha.name, middle, gamma.name]);
    });
});

test.describe('on a touch screen', () => {
    test.use({ ...asRole('owner'), hasTouch: true, viewport: { width: 1180, height: 820 } });

    test('a Board card carried to an epic by a finger joins it and keeps its status', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const { project, tasks: [first, second, doing], epics: [checkout] } = await projectWithEpics({ state, owner, label: 'Touch', taskCount: 2, inProgress: 1 });
        const card = (task) => page.locator(`.kanban-card[data-task-nav="${task._id}"]`);
        const cdp = await page.context().newCDPSession(page);
        const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
        // Off the exact middle of a card, where the library sees neither "above" nor "below" and leaves the card where it was.
        const pointOn = async (locator) => {
            const box = await locator.boundingBox();
            return { x: box.x + box.width / 2, y: box.y + box.height / 3 };
        };
        const carry = async (from, ...stops) => {
            let at = await pointOn(from);
            await touch('touchStart', at);
            for (const stop of stops) {
                // eslint-disable-next-line no-await-in-loop
                const to = await pointOn(stop);
                for (let i = 1; i <= 16; i += 1) {
                    // eslint-disable-next-line no-await-in-loop
                    await touch('touchMove', { x: at.x + ((to.x - at.x) * i) / 16, y: at.y + ((to.y - at.y) * i) / 16 });
                }
                at = to;
                // eslint-disable-next-line no-await-in-loop
                await page.waitForTimeout(300);
            }
            await touch('touchEnd');
        };

        await page.goto(`/#/${state.companyId}/project/${project._id}/p?tab=ProjectKanban`);
        await expect(card(doing)).toBeVisible();
        await page.locator('[data-test="epics-panel-toggle"]').click();
        await expect(panelEntry(page, checkout)).toBeVisible();

        await carry(card(first), card(doing), panelEntry(page, checkout));
        await expect.poll(() => epicOf(owner.api, first)).toBe(String(checkout._id));
        await carry(card(second), card(doing));
        await expect.poll(() => statusOf(owner.api, second)).toBe('In Progress');
        expect([await statusOf(owner.api, first), await epicOf(owner.api, second)]).toEqual(['To Do', null]);
    });
});

test.describe('a guest', () => {
    test.use(asRole('guest'));
    test.beforeEach(async ({ page }) => skipFirstRun(page));

    test('sees no Task / Epic switch in Quick Create, and can filter but not drop in the panel', async ({ page, state, loginAs }) => {
        const owner = await loginAs('owner');
        const guest = await loginAs('guest');
        const { project, tasks: [task, doing], epics: [checkout] } = await projectWithEpics({ state, owner, label: 'Guest', inProgress: 1, extraAssignees: [guest.uid] });

        await page.goto(`/#/${state.companyId}/project/${project._id}/s/${task.sprintId}`);
        await expect(listRow(page, task.TaskName)).toBeVisible();
        await page.locator('[data-test="epics-panel-toggle"]').click();
        await expect(panelEntry(page, checkout)).toBeVisible();
        await expect(panel(page).locator('[data-panel-create]')).toHaveCount(0);

        const grip = listRow(page, task.TaskName).locator('.draggable_icon');
        await dragTo(page, grip, panelEntry(page, checkout), { over: listRow(page, doing.TaskName) });
        await page.waitForTimeout(1000);
        expect([await epicOf(owner.api, task), await statusOf(owner.api, task)]).toEqual([null, 'To Do']);

        await panelEntry(page, checkout).locator('.esp__entry').click();
        await expect(listRow(page, task.TaskName)).toHaveCount(0);

        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await page.keyboard.press('c');
        const dialog = page.getByRole('dialog', { name: 'New task' });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('group', { name: 'What to create' })).toHaveCount(0);
    });
});
