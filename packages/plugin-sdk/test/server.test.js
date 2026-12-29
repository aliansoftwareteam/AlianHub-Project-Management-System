import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyWebhook } from '../src/server.js';
import { alianHub } from './support/alianhub.js';

const { signPayload, generateSecret } = alianHub('Modules/Webhooks/helpers/webhookRules.js');
const secret = generateSecret();
const body = JSON.stringify({ event: 'task.created', data: { TaskName: 'Größe – 日本語 "quoted"' } });
const signature = signPayload(secret, body);

test('accepts what AlianHub signed, as text or as bytes', () => {
    assert.equal(verifyWebhook({ secret, body, signature }), true);
    assert.equal(verifyWebhook({ secret, body: Buffer.from(body), signature }), true);
    assert.equal(verifyWebhook({ secret, body: new Uint8Array(Buffer.from(body)), signature }), true);
});

test('refuses another body, another secret and a signature that is not one', () => {
    assert.equal(verifyWebhook({ secret, body: `${body} `, signature }), false);
    assert.equal(verifyWebhook({ secret: generateSecret(), body, signature }), false);
    [undefined, null, '', 'sha256=', signature.slice(0, -1), signature.replace('sha256=', ''), signature.toUpperCase(), [signature], `${signature}é`]
        .forEach((wrong) => assert.equal(verifyWebhook({ secret, body, signature: wrong }), false, String(wrong)));
});

test('a mistake in the server throws instead of looking like a forged request', () => {
    [undefined, '', null, 5].forEach((wrong) => assert.throws(() => verifyWebhook({ secret: wrong, body, signature }), /signing secret/));
    [undefined, JSON.parse(body)].forEach((wrong) => assert.throws(() => verifyWebhook({ secret, body: wrong, signature }), /raw request body/));
});
