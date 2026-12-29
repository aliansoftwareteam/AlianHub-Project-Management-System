import { readFile } from 'node:fs/promises';
import { isLocalRequest, sendText } from './files.js';

const MAX_BODY_BYTES = 4 * 1024 * 1024;

const PAGE_FILES = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/host.css': ['host.css', 'text/css; charset=utf-8'],
    '/host.js': ['host.js', 'text/javascript; charset=utf-8'],
    '/bridge.js': ['bridge.js', 'text/javascript; charset=utf-8'],
};

const PAGE_POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; frame-src http: https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    }
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('The request is too large.'), { code: 'quota_exceeded' });
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function sendJson(response, body) {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    response.end(JSON.stringify(body));
}

const errorOf = (error) => ({ error: { code: error.code || 'failed', message: error.message } });

/** The mock AlianHub page, what it asks for, and a stream that tells it about changes. */
export function createHostServer({ port, describe, call, widgetData, sendWebhook }) {
    const streams = new Set();

    const reads = {
        '/api/app': () => describe(),
        '/api/widget': (query) => widgetData(query.get('key')),
    };
    const writes = {
        '/api/bridge': ({ method, args }) => call(method, args),
        '/api/webhook': ({ event }) => sendWebhook(event),
    };

    async function answer(response, work) {
        try {
            sendJson(response, { result: await work() });
        } catch (error) {
            sendJson(response, errorOf(error));
        }
    }

    function openStream(request, response) {
        response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        response.write('retry: 1000\n\n');
        streams.add(response);
        request.on('close', () => streams.delete(response));
    }

    async function handle(request, response) {
        if (!isLocalRequest(request, port())) return sendText(response, 403, 'Open this address on this computer only.');
        const { pathname, searchParams } = new URL(request.url, 'http://127.0.0.1');

        if (request.method === 'POST' && Object.hasOwn(writes, pathname)) {
            // The app runs on this computer too, and may reach AlianHub only through messages, as in a real one.
            const { origin } = request.headers;
            if (origin && origin !== `http://${request.headers.host}`) return sendText(response, 403, 'Only the mock page may call this.');
            return answer(response, async () => writes[pathname](await readBody(request)));
        }
        if (request.method !== 'GET') return sendText(response, 405, 'Not supported.');
        if (pathname === '/api/events') return openStream(request, response);
        if (Object.hasOwn(reads, pathname)) return answer(response, () => reads[pathname](searchParams));
        if (!Object.hasOwn(PAGE_FILES, pathname)) return sendText(response, 404, 'Not found.');

        const [file, type] = PAGE_FILES[pathname];
        response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': PAGE_POLICY });
        return response.end(await readFile(new URL(`./host/${file}`, import.meta.url)));
    }

    return {
        handle,
        tell: (message) => streams.forEach((stream) => stream.write(`data: ${JSON.stringify(message)}\n\n`)),
        close: () => streams.forEach((stream) => stream.end()),
    };
}
