import { createHmac } from 'node:crypto';
import { DEV_FILE } from '../devFile.js';
import { refusal } from './errors.js';

const RESPONSE_CAP_BYTES = 64 * 1024;

async function readCapped(response) {
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
        size += chunk.length;
        if (size > RESPONSE_CAP_BYTES) throw new Error(`the answer is larger than ${RESPONSE_CAP_BYTES} bytes`);
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

/** The address on this computer that stands in for `address`. A mock request never leaves it. */
export function receiverOf(address, locate) {
    const { kind, url } = locate(address);
    if (kind === 'local') return url;
    const reason = kind === 'files' ? 'is mapped to a folder, and files cannot answer a POST' : 'is not on this computer';
    throw refusal('not_local', `${address} ${reason}. Give it the address of your own server in ${DEV_FILE}, for example "http://localhost:8787/".`);
}

/** Posts JSON signed the way AlianHub signs it, without following a redirect. */
export async function postSigned({ url, body, secret, timeoutMs, headers }) {
    const text = JSON.stringify(body);
    const sent = {
        'Content-Type': 'application/json',
        'User-Agent': 'AlianHub-Plugins/1.0',
        ...headers,
        'X-AlianHub-Signature': `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`,
    };
    const startedAt = Date.now();
    const outcome = { url, headers: sent, body };
    try {
        const response = await fetch(url, { method: 'POST', headers: sent, body: text, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
        return { ...outcome, status: response.status, answer: await readCapped(response), durationMs: Date.now() - startedAt };
    } catch (error) {
        const reason = error.name === 'TimeoutError' ? `no answer within ${timeoutMs / 1000} seconds` : (error.cause?.code || error.message);
        return { ...outcome, error: reason, durationMs: Date.now() - startedAt };
    }
}
