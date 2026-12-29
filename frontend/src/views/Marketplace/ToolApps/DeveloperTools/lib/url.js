import { codedError } from './shared';

export function encodeUrl(text, { whole = false } = {}) {
    return whole ? encodeURI(text) : encodeURIComponent(text);
}

export function decodeUrl(text, { plusAsSpace = false } = {}) {
    const source = plusAsSpace ? text.replace(/\+/g, ' ') : text;
    try {
        return decodeURIComponent(source);
    } catch {
        throw codedError('url_malformed');
    }
}

const PARTS = ['protocol', 'username', 'password', 'hostname', 'port', 'pathname', 'search', 'hash', 'origin'];

export function parseUrl(text) {
    let url;
    try {
        url = new URL(String(text).trim());
    } catch {
        throw codedError('url_invalid');
    }
    return {
        parts: PARTS.map((name) => ({ name, value: url[name] })).filter((part) => part.value),
        params: Array.from(url.searchParams.entries()).map(([name, value]) => ({ name, value })),
    };
}
