/* Pure Base64 so the browser page and the server give the same answers without Buffer or btoa. */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = (() => {
    const map = new Int16Array(128).fill(-1);
    for (let i = 0; i < ALPHABET.length; i++) map[ALPHABET.charCodeAt(i)] = i;
    map['-'.charCodeAt(0)] = 62;
    map['_'.charCodeAt(0)] = 63;
    return map;
})();

function bytesToBase64(bytes, { urlSafe = false } = {}) {
    let out = '';
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
        out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63] + ALPHABET[(n >> 6) & 63] + ALPHABET[n & 63];
    }
    const rest = bytes.length - i;
    if (rest === 1) {
        const n = bytes[i] << 16;
        out += `${ALPHABET[(n >> 18) & 63]}${ALPHABET[(n >> 12) & 63]}==`;
    } else if (rest === 2) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
        out += `${ALPHABET[(n >> 18) & 63]}${ALPHABET[(n >> 12) & 63]}${ALPHABET[(n >> 6) & 63]}=`;
    }
    return urlSafe ? out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : out;
}

/* Accepts standard and URL-safe alphabets, missing padding, whitespace and a data: URL prefix. */
function base64ToBytes(input) {
    const clean = String(input).replace(/^data:[^,]*,/, '').replace(/\s+/g, '').replace(/=+$/, '');
    if (clean.length % 4 === 1) throw new Error('This is not valid Base64: its length is wrong.');
    const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
    let buffer = 0;
    let bits = 0;
    let o = 0;
    for (let i = 0; i < clean.length; i++) {
        const code = clean.charCodeAt(i);
        const value = code < 128 ? LOOKUP[code] : -1;
        if (value < 0) throw new Error(`This is not valid Base64: unexpected character "${clean[i]}" at position ${i + 1}.`);
        buffer = (buffer << 6) | value;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out[o++] = (buffer >> bits) & 255;
        }
    }
    return out.subarray(0, o);
}

const encodeText = (text, options) => bytesToBase64(new TextEncoder().encode(text), options);

function decodeText(input) {
    const bytes = base64ToBytes(input);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        throw new Error('The decoded bytes are not UTF-8 text. Decode it as a file instead.');
    }
}

module.exports = { bytesToBase64, base64ToBytes, encodeText, decodeText };
