import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export async function writeFiles(folder, files) {
    for (const [name, content] of Object.entries(files)) {
        await mkdir(dirname(join(folder, name)), { recursive: true });
        await writeFile(join(folder, name), typeof content === 'string' ? content : JSON.stringify(content));
    }
}

/** A new folder with these files. `cleanUp` runs before it is deleted: Windows keeps a folder that is still watched. */
export async function makeFolder(t, files, cleanUp = async () => {}) {
    const folder = await realpath(await mkdtemp(join(tmpdir(), 'alianhub-kit-')));
    t.after(async () => {
        await cleanUp();
        await rm(folder, { recursive: true, force: true, maxRetries: 5 });
    });
    await writeFiles(folder, files);
    return folder;
}

/** A server on this computer that keeps what it was asked and answers with `answer(request)`. */
export async function listen(t, answer) {
    const requests = [];
    const server = createServer(async (request, response) => {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const { method, url, headers } = request;
        const body = Buffer.concat(chunks).toString('utf8');
        requests.push({ method, url, headers, body });
        const { status = 200, json, text = '', headers: more = {} } = answer({ method, url, headers, body }) || {};
        response.writeHead(status, more).end(json === undefined ? text : JSON.stringify(json));
    });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    t.after(() => new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
    }));
    return { requests, port: server.address().port, origin: `http://127.0.0.1:${server.address().port}` };
}
