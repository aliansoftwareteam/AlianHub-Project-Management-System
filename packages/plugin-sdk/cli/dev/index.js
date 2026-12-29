import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, relative } from 'node:path';
import { hookSpecOf } from '../../rules/manifest.cjs';
import { addressesOf, serverProblems } from '../../src/storeRules.js';
import { CliError, UsageError } from '../errors.js';
import { MANIFEST_FILE, readManifest } from '../manifestFile.js';
import { createAppServer } from './appServer.js';
import { DEV_FILE, isShown, locate, readDevSettings } from './devFile.js';
import { filesHandler } from './files.js';
import { createHostServer } from './hostServer.js';
import { createMockApi } from './mock/api.js';
import { createAppData } from './mock/appData.js';
import { refusal } from './mock/errors.js';
import { sendableEvents, sendWebhook } from './mock/webhooks.js';
import { widgetData } from './mock/widgets.js';
import { createWorkspace } from './mock/workspace.js';
import { watchFolder } from './watch.js';

export const SECRET_VARIABLE = 'ALIANHUB_WEBHOOK_SECRET';
const HOST = '127.0.0.1';
const FIRST_PORT = 4170;
const LAST_PORT = 4188;
const MOCK_APP_VERSION = '15.2.0';
const DEFAULT_WIDGET_SIZE = { w: 4, h: 8 };

async function listen(server, port) {
    server.listen(port, HOST);
    await once(server, 'listening');
}

const closeServer = (server) => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
});

/** The page takes one port and the app the next, so the two have different origins, as they have in AlianHub. */
async function listenBoth(page, files, wanted) {
    for (let port = wanted ?? FIRST_PORT; ; port += 2) {
        try {
            await listen(page, port);
            try {
                await listen(files, port && port + 1);
            } catch (error) {
                await closeServer(page);
                throw error;
            }
            return;
        } catch (error) {
            if (error.code !== 'EADDRINUSE' && error.code !== 'EACCES') throw error;
            if (wanted !== undefined) throw new CliError(`Port ${port} or ${port + 1} is in use. Choose another one with --port.`);
            if (port >= LAST_PORT) throw new CliError(`The ports ${FIRST_PORT} to ${LAST_PORT + 1} are all in use. Choose one with --port.`);
        }
    }
}

export async function startDev({ folder, port, env = process.env, out = () => {} }) {
    const workspace = createWorkspace();
    const secret = String(env[SECRET_VARIABLE] || '').trim() || randomBytes(24).toString('hex');
    let app = null;
    let problems = [];

    async function load() {
        const manifest = await readManifest(folder);
        problems = serverProblems(manifest);
        if (!problems.length) app = { manifest, ...await readDevSettings(folder, manifest) };
    }
    await load();
    const root = await realpath(folder);
    const current = () => {
        if (!app) throw refusal('not_active', 'This plugin is not active.');
        return app;
    };

    const portOf = (server) => server.address()?.port;
    const originOf = (server) => `http://${HOST}:${portOf(server)}`;
    const serve = (handler) => createServer((request, response) => handler(request, response).catch((error) => {
        out(`${request.url} failed: ${error.message}`);
        response.destroy();
    }));

    const files = serve(filesHandler({ map: () => (app ? app.map : []), port: () => portOf(files) }));
    const place = (address) => locate(address, app.map, originOf(files));
    const appData = createAppData({ onCompanyChange: (key) => host.tell({ type: 'data-changed', key }) });

    function describeApp() {
        const { manifest } = app;
        const panel = manifest.entryPoints?.taskPanel;
        const { webhookUrl } = hookSpecOf(manifest);
        return {
            id: manifest.id,
            name: manifest.name,
            version: manifest.version,
            permissions: manifest.permissions || [],
            page: manifest.appUrl ? { address: manifest.appUrl, ...place(manifest.appUrl) } : null,
            taskPanel: panel?.url ? { label: panel.label, address: panel.url, ...place(panel.url) } : null,
            widgets: (manifest.widgets || []).map(({ key, label, description, type, url, size }) => ({
                key,
                label,
                description,
                type,
                size: { ...DEFAULT_WIDGET_SIZE, ...size },
                ...(type === 'iframe' ? { address: url, ...place(url) } : {}),
            })),
            webhooks: webhookUrl ? { address: webhookUrl, ...place(webhookUrl), events: sendableEvents(manifest), secret } : null,
        };
    }

    const host = createHostServer({
        port: () => portOf(page),
        describe: () => ({ problems, appVersion: MOCK_APP_VERSION, workspace, app: app && describeApp() }),
        call: createMockApi({ workspace, appData, current }),
        widgetData: (key) => widgetData({ key, manifest: current().manifest, workspace, secret, locate: place }),
        sendWebhook: (event) => sendWebhook({ event, manifest: current().manifest, workspace, secret, locate: place }),
    });
    const page = serve(host.handle);
    const appServer = createAppServer({ folder: root, env: { ...env, [SECRET_VARIABLE]: secret }, out });

    async function onChange(names) {
        const isSetup = names.some((name) => name === MANIFEST_FILE || name === DEV_FILE);
        if (isSetup) {
            await load().catch((error) => { problems = [error.message]; });
            out(problems.length ? `Problems in ${MANIFEST_FILE} or ${DEV_FILE}: ${problems.join('; ')}` : 'Read the manifest again.');
        }
        if (!app) return;
        const paths = names.map((name) => join(root, name));
        const served = app.map.flatMap((entry) => entry.folder || []);
        const isOnlyAPage = (path) => served.some((shown) => isShown(shown, path) && !isShown(shown, app.server));
        if (!app.server || paths.some((path) => !isOnlyAPage(path))) await appServer.run(app.server);
        if (isSetup) host.tell({ type: 'reload-app' });
        else if (paths.some((path) => served.some((shown) => isShown(shown, path)))) host.tell({ type: 'reload-frames' });
    }

    await listenBoth(page, files, port);
    await appServer.run(app?.server);
    const stopWatching = await watchFolder(root, { onChange, onError: (error) => out(`A change was not seen: ${error.message}`) });

    return {
        url: `${originOf(page)}/`,
        filesOrigin: originOf(files),
        secret,
        summary: () => ({ problems, app, root, place }),
        async close() {
            await stopWatching();
            await appServer.stop();
            host.close();
            await Promise.all([closeServer(page), closeServer(files)]);
        },
    };
}

function describeRun({ url, summary }) {
    const { problems, app, root, place } = summary();
    if (!app) return `The mock AlianHub runs at ${url}\n\nIt shows the app once these are fixed:\n${problems.map((text) => `  - ${text}`).join('\n')}`;
    const { manifest, map, server } = app;
    const live = addressesOf(manifest).filter(({ field, url: address }) => !field.startsWith('screenshots') && place(address).kind === 'remote');
    const lines = [
        `${manifest.name} ${manifest.version} runs in a mock AlianHub at ${url}`,
        '',
        ...map.map((entry) => `  ${entry.from} is ${entry.address || `the folder ./${relative(root, entry.folder).replace(/\\/g, '/')}`}`),
        ...(server ? [`  ${relative(root, server)} runs beside it`] : []),
        ...live.map(({ field, url: address }) => `  ${field} is the live address ${address}, because map in ${DEV_FILE} does not name it`),
        '',
        'Saving a file loads the app again. Ctrl+C stops everything, and app data saved in the mock is gone then.',
    ];
    return lines.join('\n');
}

function wantedPort(value) {
    if (value === undefined) return undefined;
    if (!/^\d{1,5}$/.test(value) || Number(value) > 65534) throw new UsageError('--port takes a number from 0 to 65534.');
    return Number(value);
}

export async function dev({ folder, values, env, out }) {
    const running = await startDev({ folder, port: wantedPort(values.port), env, out });
    out(describeRun(running));
    ['SIGINT', 'SIGTERM'].forEach((signal) => process.once(signal, () => running.close()));
    return 0;
}
