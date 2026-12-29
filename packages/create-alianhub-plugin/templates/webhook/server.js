import { createServer } from 'node:http';
import { verifyWebhook } from './verifyWebhook.js';

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_REMEMBERED = 10000;

const handled = new Set();

/* Every company that installs the app has a secret of its own. Once a second company uses it, keep them by company id. */
const secretFor = (companyId) => process.env.ALIANHUB_WEBHOOK_SECRET;

/* What your app does with an event. AlianHub has its answer already, so this may take its time. */
async function handle({ event, companyId, data, previous }) {
    if (event === 'task.created') console.log(`${companyId}: ${data.TaskKey} is new`);
    else if (event === 'task.status_changed') console.log(`${companyId}: ${data.TaskKey} went from ${previous?.statusType} to ${data.statusType}`);
    else console.log(`${companyId}: ${event}`);
}

/* The signature is over the bytes that were sent, so the body is read as it is, before it is parsed. */
async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    }
    return size <= MAX_BODY_BYTES ? Buffer.concat(chunks) : null;
}

function parse(body) {
    try {
        return JSON.parse(body.toString('utf8'));
    } catch {
        return null;
    }
}

/* AlianHub sends an event again when it got no answer, always with the same deliveryId. */
function isRepeated(deliveryId) {
    if (handled.has(deliveryId)) return true;
    handled.add(deliveryId);
    if (handled.size > MAX_REMEMBERED) handled.delete(handled.values().next().value);
    return false;
}

async function answer(request) {
    if (request.method !== 'POST' || request.url !== '/webhook') return [404, 'Not found'];
    const body = await readBody(request);
    if (!body) return [413, 'Too large'];
    const message = parse(body);
    if (!message) return [400, 'Not JSON'];
    const secret = secretFor(message.companyId);
    if (!secret || !verifyWebhook({ secret, body, signature: request.headers['x-alianhub-signature'] })) return [401, 'The signature does not match'];
    if (!isRepeated(message.deliveryId)) handle(message).catch((error) => console.error(`${message.event} failed:`, error));
    return [200, 'OK'];
}

const server = createServer(async (request, response) => {
    const [status, text] = await answer(request).catch((error) => {
        console.error(error);
        return [500, 'Failed'];
    });
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text);
});

if (!process.env.ALIANHUB_WEBHOOK_SECRET) console.warn('Set ALIANHUB_WEBHOOK_SECRET to the signing secret of the app. Until then every request is refused.');
server.listen(PORT, HOST, () => console.log(`Waiting for webhooks at http://${HOST}:${PORT}/webhook`));
