/* A copy of src/server.js in @alianhub/plugin-sdk, so the app needs no build step. Replace it when you update the package. */
import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyWebhook({ secret, body, signature } = {}) {
    if (typeof secret !== 'string' || !secret) throw new TypeError('verifyWebhook needs the signing secret.');
    if (typeof body !== 'string' && !(body instanceof Uint8Array)) {
        throw new TypeError('verifyWebhook needs the raw request body, as text or bytes, not the parsed JSON.');
    }
    if (typeof signature !== 'string') return false;
    const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`);
    const given = Buffer.from(signature);
    return given.length === expected.length && timingSafeEqual(given, expected);
}
