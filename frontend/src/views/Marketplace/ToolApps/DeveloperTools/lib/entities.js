const NAMED = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–',
    lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
    euro: '€', pound: '£', yen: '¥', cent: '¢', sect: '§', para: '¶', deg: '°',
    plusmn: '±', times: '×', divide: '÷', middot: '·', bull: '•', micro: 'µ',
    frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', iexcl: '¡', iquest: '¿',
    larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', hearts: '♥', check: '✓',
};

const BASIC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function encodeEntities(text, { nonAscii = false } = {}) {
    let out = '';
    for (const char of String(text)) {
        const code = char.codePointAt(0);
        if (BASIC[char]) out += BASIC[char];
        else if (nonAscii && code > 126) out += `&#x${code.toString(16).toUpperCase()};`;
        else out += char;
    }
    return out;
}

/* Unknown names stay as written, the way a browser shows them. */
export function decodeEntities(text) {
    return String(text).replace(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (whole, body) => {
        if (body[0] === '#') {
            const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
            return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
        }
        return Object.prototype.hasOwnProperty.call(NAMED, body) ? NAMED[body] : whole;
    });
}
