import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { startDev } from '../../cli/dev/index.js';
import { openBrowser, SKIP } from '../support/browser.js';
import { listen, makeFolder, writeFiles } from '../support/folder.js';
import { FULL_MANIFEST } from '../support/manifests.js';

const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>My app</title></head>
<body>
    <h1>My app</h1>
    <p id="tasks"></p>
    <p id="refused"></p>
    <p id="theme"></p>
    <p id="data"></p>
    <button id="save">Save</button>
    <button id="report">Report</button>
    <button id="stop">Stop</button>
    <script src="alianhub.js"></script>
    <script src="app.js"></script>
</body>
</html>`;

const SCRIPT = `(async () => {
    const show = (id, text) => { document.getElementById(id).textContent = text; };
    const app = await AlianHub.createApp({ reportErrors: true });
    const describe = ({ theme, locale, projectId, taskId, widgetKey }) => show('theme', [theme, locale, projectId, taskId, widgetKey].join(' '));
    describe(app.context);
    app.onContextChange(describe);
    show('tasks', (await app.getTasks()).length);
    await app.getUsers().catch(({ code }) => show('refused', code));
    const read = async () => show('data', JSON.stringify((await app.getData({ key: 'n' }))?.value ?? null));
    await read();
    app.onDataChange(read);
    document.getElementById('save').onclick = () => app.setData({ key: 'n', value: 7 });
    document.getElementById('report').onclick = () => app.reportError('Only a hiccup');
    document.getElementById('stop').onclick = () => app.reportError('No way on', { fatal: true });
})();`;

test('an app runs inside the mock AlianHub', { skip: SKIP }, async (t) => {
    const receiver = await listen(t, ({ url }) => (url === '/open' ? { json: { value: 1234, unit: 'tasks' } } : { status: 503 }));
    let dev = null;
    const folder = await makeFolder(t, {
        'manifest.json': FULL_MANIFEST,
        'alianhub.dev.json': { map: { 'https://my-app.dev/app/': './public/', 'https://api.my-app.dev/': `${receiver.origin}/` } },
        'public/index.html': PAGE,
        'public/task.html': PAGE,
        'public/board.html': PAGE,
        'public/app.js': SCRIPT,
        'public/alianhub.js': await readFile(new URL('../../dist/alianhub.js', import.meta.url), 'utf8'),
    }, () => dev?.close());
    dev = await startDev({ folder, port: 0, env: {} });
    const { page, problems } = await openBrowser(t);
    const app = page.frameLocator('iframe');
    const text = (id, expected) => app.locator(`#${id}`, { hasText: expected }).waitFor();

    await page.goto(dev.url);
    await text('tasks', '8');
    await text('refused', 'permission_denied');
    await text('theme', 'light en');
    assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-scripts allow-forms allow-same-origin allow-popups');

    await page.getByLabel('Theme').selectOption('dark');
    await page.getByLabel('Language').selectOption('ptBr');
    await page.getByLabel('Project').selectOption({ label: 'Mobile app' });
    await text('theme', 'dark ptBr b00000000000000000000002');

    await app.locator('#save').click();
    await text('data', '7');
    await app.locator('#report').click();
    await page.getByRole('status').getByText('Only a hiccup').waitFor();
    assert.equal(await page.locator('iframe').count(), 1);
    await app.locator('#stop').click();
    await page.getByRole('alert').getByText('My app stopped working').waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    await page.getByRole('button', { name: 'Reload' }).click();
    await text('data', '7');

    await writeFiles(folder, { 'public/index.html': PAGE.replace('<h1>My app</h1>', '<h1>My better app</h1>') });
    await app.getByRole('heading', { name: 'My better app' }).waitFor();

    await page.getByRole('link', { name: 'Task panel' }).click();
    await page.getByLabel('Task').selectOption({ index: 1 });
    await text('theme', 'dark ptBr b00000000000000000000001 e00000000000000000000002');

    await page.getByRole('link', { name: 'Widgets' }).click();
    await page.getByRole('region', { name: 'Open tasks' }).getByText('1,234 tasks').waitFor();
    await text('theme', 'board');

    await page.getByRole('link', { name: 'Webhooks' }).click();
    await page.getByLabel('Event').selectOption('task.created');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('status').getByText('Your server answered 503.').waitFor();
    assert.deepEqual(problems, []);
});
