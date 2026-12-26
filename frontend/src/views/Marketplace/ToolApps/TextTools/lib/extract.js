export const EXTRACT_KINDS = ['emails', 'urls', 'numbers', 'hashtags', 'mentions', 'phones'];

export const PATTERNS = {
    emails: /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu,
    urls: /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/giu,
    numbers: /(?<![\p{L}\p{N}.])[-+]?(?:\d{1,3}(?:,\d{3}){1,20}|\d+)(?:\.\d+)?(?![\p{L}\p{N}])/gu,
    hashtags: /(?<![\p{L}\p{N}_&#/])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*/gu,
    mentions: /(?<![\p{L}\p{N}_.@])@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?/gu,
    phones: /(?<![\p{L}\p{N}+])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d[\d .-]{4,}\d(?![\p{L}\p{N}])/gu,
};

const MIN_PHONE_DIGITS = 7;
const ISO_DATE = /^\d{4}[-.]\d{1,2}[-.]\d{1,2}$/;

export const isPhone = (value) => value.replace(/\D/g, '').length >= MIN_PHONE_DIGITS && !ISO_DATE.test(value);

function trimEnd(value, chars) {
    let end = value.length;
    while (end > 0 && chars.includes(value[end - 1])) end -= 1;
    return value.slice(0, end);
}

function trimUrl(url) {
    const out = trimEnd(url, '.,;:!?\'"');
    let extra = out.split(')').length - out.split('(').length;
    let end = out.length;
    while (extra > 0 && out[end - 1] === ')') { end -= 1; extra -= 1; }
    return trimEnd(out.slice(0, end), '.,;:!?');
}

const CLEAN = { urls: trimUrl };

const KEEP = { phones: isPhone };

export function extractKind(text, kind, { unique = true, sort = false, limit = 10000 } = {}) {
    const pattern = PATTERNS[kind];
    if (!pattern) throw new Error(`Unknown kind: ${kind}`);
    const clean = CLEAN[kind] || ((value) => value);
    const keep = KEEP[kind] || (() => true);
    let found = (String(text || '').match(pattern) || []).map(clean).filter(keep);
    if (unique) found = [...new Set(found)];
    if (sort) found.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return found.slice(0, limit);
}

export function extractAll(text, kinds = EXTRACT_KINDS, options = {}) {
    return Object.fromEntries(kinds.map((kind) => [kind, extractKind(text, kind, options)]));
}
