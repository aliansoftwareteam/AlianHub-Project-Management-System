import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { startDev } from '../../../plugin-sdk/cli/dev/index.js';
import { openBrowser, SKIP } from '../../../plugin-sdk/test/support/browser.js';
import { makeFolder } from '../../../plugin-sdk/test/support/folder.js';
import { main } from '../../src/main.js';

const require = createRequire(import.meta.url);

async function open(t, template) {
    let dev = null;
    const parent = await makeFolder(t, {}, () => dev?.close());
    const folder = join(parent, 'my-app');
    await main([folder, '--template', template], { input: new PassThrough(), output: new PassThrough() });
    dev = await startDev({ folder, port: 0, env: {} });
    const { page, problems } = await openBrowser(t);
    await page.goto(dev.url);
    return { dev, page, problems, app: page.frameLocator('iframe') };
}

async function assertAccessible(page) {
    const { AxeBuilder } = require('@axe-core/playwright');
    for (const theme of ['light', 'dark']) {
        await page.getByLabel('Theme').selectOption(theme);
        await page.frameLocator('iframe').locator(`html[data-theme="${theme}"]`).waitFor();
        const { violations } = await new AxeBuilder({ page }).analyze();
        assert.deepEqual(violations.map(({ id, nodes }) => [theme, id, nodes.map(({ html }) => html)]), []);
    }
}

test('the app template lists the open tasks of the person and follows AlianHub', { skip: SKIP }, async (t) => {
    const { page, problems, app } = await open(t, 'app');
    const names = () => app.locator('tbody button').allTextContents();
    await app.getByText('4 open tasks').waitFor();
    assert.deepEqual(await names(), [
        'WEB-1 Write the text for the new home page', 'APP-6 Fix the crash on <older> phones & tablets', 'WEB-2 Move the old blog posts', 'APP-7 Collect feedback from the first testers',
    ]);
    assert.match(await app.locator('tbody tr').nth(0).textContent(), /Website relaunch.*Overdue: /);
    assert.doesNotMatch(await app.locator('tbody tr').nth(1).textContent(), /Overdue/, 'a task that is due today is not late yet');
    await assertAccessible(page);

    await app.getByRole('button', { name: /^WEB-2/ }).click();
    await page.getByRole('status').getByText(/^AlianHub would open \/c0+1\/project\/b0+1\/s\/d0+1\/e0+2$/).waitFor();

    await page.getByLabel('Project').selectOption({ label: 'Mobile app' });
    await app.getByText('2 open tasks').waitFor();
    await page.getByLabel('Project').selectOption({ label: 'Hiring' });
    await app.getByText('You have no open tasks in this project.').waitFor();
    assert.equal(await app.getByRole('table').isVisible(), false);

    await page.getByLabel('Project').selectOption({ label: 'No project' });
    await page.getByLabel('Language').selectOption('ge');
    await app.getByText(/^Overdue: \d{2}\.\d{2}\.\d{4}$/).waitFor();
    await app.getByRole('button', { name: 'Refresh' }).click();
    await app.getByText('4 open tasks').waitFor();
    assert.deepEqual(problems, []);
});

test('the task panel template keeps a note for each person and task', { skip: SKIP }, async (t) => {
    const { dev, page, problems, app } = await open(t, 'task-panel');
    const note = app.getByLabel('My note');
    const task = page.getByLabel('Task');
    await app.getByText('Nobody else has written one.').waitFor();
    await note.fill('Ask about the photos');
    await app.getByRole('button', { name: 'Save' }).click();
    await app.getByText('Saved.').waitFor();

    const key = 'notes.e00000000000000000000001.a00000000000000000000002';
    await fetch(new URL('/api/bridge', dev.url), { method: 'POST', body: JSON.stringify({ method: 'setData', args: { key, value: '<b>Done</b>\nby Friday' } }) });
    await app.getByText('<b>Done</b> by Friday').waitFor();
    await app.getByText('Sam Example').waitFor();
    await assertAccessible(page);

    await note.fill('Not saved yet');
    await task.selectOption({ index: 1 });
    await app.getByText('Nobody else has written one.').waitFor();
    assert.equal(await note.inputValue(), '');
    await task.selectOption({ index: 0 });
    await app.getByText('Sam Example').waitFor();
    assert.equal(await note.inputValue(), 'Not saved yet');

    await page.reload();
    await app.getByText('Sam Example').waitFor();
    assert.equal(await note.inputValue(), 'Ask about the photos');
    await note.fill('');
    await app.getByRole('button', { name: 'Save' }).click();
    await app.getByText('Your note is deleted.').waitFor();
    assert.ok(await page.locator('iframe').evaluate((frame) => frame.clientHeight) >= 320);
    assert.deepEqual(problems, []);
});
