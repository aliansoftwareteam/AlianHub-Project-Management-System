const MAX_COUNT = 1000;
const NANO_ALPHABET = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';

const cryptoRandom = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const dashed = (h) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

function uuidV4(random = cryptoRandom) {
    const bytes = random(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return dashed(hex(bytes));
}

/* RFC 9562: a 48-bit Unix millisecond timestamp first, so v7 IDs sort by creation time. */
function uuidV7(random = cryptoRandom, now = Date.now()) {
    const bytes = random(16);
    let ms = Math.floor(now);
    for (let i = 5; i >= 0; i--) {
        bytes[i] = ms % 256;
        ms = Math.floor(ms / 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x70;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return dashed(hex(bytes));
}

/* Rejection sampling keeps every character equally likely whatever the alphabet's length. */
function randomFromAlphabet(length, alphabet, random = cryptoRandom) {
    const chars = Array.from(new Set(Array.from(alphabet)));
    if (chars.length < 2) throw new Error('Pick at least two different characters.');
    if (chars.length > 256) throw new Error('Use at most 256 different characters.');
    const mask = (2 << Math.floor(Math.log2(chars.length - 1))) - 1;
    let out = '';
    while (out.length < length) {
        const bytes = random(Math.ceil((1.6 * mask * (length - out.length)) / chars.length) + 1);
        for (let i = 0; i < bytes.length && out.length < length; i++) {
            const index = bytes[i] & mask;
            if (index < chars.length) out += chars[index];
        }
    }
    return out;
}

const nanoId = (size = 21, alphabet = NANO_ALPHABET, random = cryptoRandom) => randomFromAlphabet(size, alphabet, random);

const clampCount = (count) => Math.max(1, Math.min(MAX_COUNT, Math.floor(Number(count)) || 1));

function generateIds({ kind = 'uuid4', count = 1, size = 21, alphabet, uppercase = false, random = cryptoRandom, now = Date.now } = {}) {
    const n = clampCount(count);
    const make = {
        uuid4: () => uuidV4(random),
        uuid7: () => uuidV7(random, now()),
        nanoid: () => nanoId(Math.max(2, Math.min(256, Math.floor(Number(size)) || 21)), alphabet || NANO_ALPHABET, random),
    }[kind];
    if (!make) throw new Error(`Unknown ID kind "${kind}". Use uuid4, uuid7 or nanoid.`);
    const ids = Array.from({ length: n }, make);
    return uppercase && kind !== 'nanoid' ? ids.map((id) => id.toUpperCase()) : ids;
}

const entropyBits = (length, alphabetSize) => Math.round(length * Math.log2(Math.max(1, alphabetSize)));

module.exports = { uuidV4, uuidV7, nanoId, randomFromAlphabet, generateIds, entropyBits, MAX_COUNT, NANO_ALPHABET };
