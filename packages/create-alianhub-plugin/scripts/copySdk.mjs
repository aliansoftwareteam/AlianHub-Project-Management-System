import { readFile, writeFile } from 'node:fs/promises';

const FILES = { 'client.js': 'alianhub.js', 'server.js': 'verifyWebhook.js' };

for (const [from, to] of Object.entries(FILES)) {
    const source = (await readFile(new URL(`../../plugin-sdk/src/${from}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
    const target = new URL(`../templates/shared/${to}`, import.meta.url);
    const copy = `/* A copy of src/${from} in @alianhub/plugin-sdk, so the app needs no build step. Replace it when you update the package. */\n${source}`;
    if (!process.argv.includes('--check')) {
        await writeFile(target, copy);
    } else if ((await readFile(target, 'utf8').catch(() => '')).replace(/\r\n/g, '\n') !== copy) {
        console.error(`templates/shared/${to} is out of date. Run "npm run build" in packages/create-alianhub-plugin.`);
        process.exitCode = 1;
    }
}
