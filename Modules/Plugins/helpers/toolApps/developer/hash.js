/* Web Crypto exists in browsers and in Node 24 as globalThis.crypto, so the page and the agent share this. */
const { bytesToBase64 } = require('./base64');

const ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];

const normalize = (algorithm) => {
    const upper = String(algorithm || 'SHA-256').toUpperCase().replace(/^SHA(\d)/, 'SHA-$1');
    if (!ALGORITHMS.includes(upper)) throw new Error(`Unknown algorithm "${algorithm}". Use ${ALGORITHMS.join(', ')}.`);
    return upper;
};

const toBytes = (input) => (typeof input === 'string' ? new TextEncoder().encode(input) : input);
const toHex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

async function hashBytes(input, { algorithm = 'SHA-256', hmacKey } = {}) {
    const name = normalize(algorithm);
    const data = toBytes(input);
    const subtle = globalThis.crypto.subtle;
    let buffer;
    if (hmacKey !== undefined && hmacKey !== null && hmacKey !== '') {
        const key = await subtle.importKey('raw', toBytes(hmacKey), { name: 'HMAC', hash: name }, false, ['sign']);
        buffer = await subtle.sign('HMAC', key, data);
    } else {
        buffer = await subtle.digest(name, data);
    }
    return { algorithm: name, hmac: Boolean(hmacKey), hex: toHex(buffer), base64: bytesToBase64(new Uint8Array(buffer)) };
}

const hashAll = (input, options = {}) => Promise.all(ALGORITHMS.map((algorithm) => hashBytes(input, { ...options, algorithm })));

module.exports = { ALGORITHMS, hashBytes, hashAll };
