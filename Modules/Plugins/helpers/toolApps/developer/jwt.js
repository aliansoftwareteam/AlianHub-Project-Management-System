const { base64ToBytes } = require('./base64');

function decodeSegment(segment, label) {
    let text;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(base64ToBytes(segment));
    } catch {
        throw new Error(`The ${label} is not valid Base64URL.`);
    }
    try {
        return JSON.parse(text);
    } catch {
        throw new Error(`The ${label} is not JSON.`);
    }
}

const isoFromSeconds = (value) => (typeof value === 'number' && Number.isFinite(value) ? new Date(value * 1000).toISOString() : null);

/* Decodes only: the signature is never checked, so callers must not treat the claims as trusted. */
function decodeJwt(token, { now = Date.now() } = {}) {
    const parts = String(token || '').trim().replace(/^Bearer\s+/i, '').split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1]) throw new Error('A JWT has three parts separated by dots: header.payload.signature.');
    const header = decodeSegment(parts[0], 'header');
    const payload = decodeSegment(parts[1], 'payload');
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('The payload is not a JSON object.');
    const times = {
        issuedAt: isoFromSeconds(payload.iat),
        notBefore: isoFromSeconds(payload.nbf),
        expiresAt: isoFromSeconds(payload.exp),
    };
    return {
        header,
        payload,
        signature: parts[2],
        algorithm: header && header.alg ? String(header.alg) : null,
        ...times,
        expired: typeof payload.exp === 'number' ? payload.exp * 1000 <= now : null,
        notYetValid: typeof payload.nbf === 'number' ? payload.nbf * 1000 > now : null,
        verified: false,
    };
}

module.exports = { decodeJwt };
