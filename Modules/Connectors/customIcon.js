const fetcher = require('../Agents/engine/safeFetch');

const REQUEST_MS = 2500;
const BUDGET_MS = 6000;
// A site's home page can be large (notion.com is over 200 KB) while its icon link sits near the top.
const PAGE_BYTES = 1024 * 1024;
const ICON_BYTES = 48 * 1024;
const RETRY_MS = 7 * 24 * 60 * 60 * 1000;
// Raised when the finder learns a new place to look, so a server it found nothing for is asked again at once.
const FINDER = 2;
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac']);
const LINK = /<link\b[^>]*>/gi;
const SVG_ACTIVE = /<script|<foreignObject|\son[a-z]+\s*=|javascript:/i;

const startsWith = (buffer, bytes, at = 0) => bytes.every((byte, i) => buffer[at + i] === byte);

const typeOf = (buffer) => {
    if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47])) return 'image/png';
    if (startsWith(buffer, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
    if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';
    if (startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
    if (startsWith(buffer, [0x00, 0x00, 0x01, 0x00])) return 'image/x-icon';
    const text = buffer.toString('utf8');
    if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text) && !SVG_ACTIVE.test(text)) return 'image/svg+xml';
    return '';
};

/* A server's own host usually has no page of its own (mcp.example.com), so its parent (example.com) is tried after it. */
const parentOf = (host) => {
    const labels = String(host).toLowerCase().split('.');
    if (labels.length < 3 || /^\d+$/.test(labels[labels.length - 1])) return '';
    const rest = labels.slice(1);
    if (rest.length === 2 && SECOND_LEVEL.has(rest[0]) && rest[1].length === 2) return '';
    return rest.join('.');
};

const attributeOf = (tag, name) => {
    const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
    return found ? (found[1] ?? found[2] ?? found[3] ?? '') : '';
};

const linkedIcon = (html, base) => {
    for (const tag of String(html).match(LINK) || []) {
        if (!/(^|\s)(shortcut\s+)?icon(\s|$)/i.test(attributeOf(tag, 'rel'))) continue;
        try {
            const target = new URL(attributeOf(tag, 'href').replace(/&amp;/g, '&'), base);
            if (target.protocol === 'https:') return target.href;
        } catch (e) {
            // an unusable link: the next one is tried
        }
    }
    return '';
};

const get = (url, maxBytes) => fetcher.safeFetch(url, { method: 'get', timeoutMs: REQUEST_MS, maxBytes, maxRedirects: 3, buffer: true, headers: { Accept: 'image/*,text/html;q=0.8' } });

const asImage = (res) => {
    if (!res || res.status !== 200) return '';
    const bytes = res.buffer || Buffer.from(String(res.body || ''), 'latin1');
    if (!bytes.length || bytes.length > ICON_BYTES) return '';
    const type = typeOf(bytes);
    return type ? `data:${type};base64,${bytes.toString('base64')}` : '';
};

/* The icon an app's address shows the world, kept as a data address so no member's browser has to reach that site.
 * Only public addresses are asked (safeFetch refuses the rest), nothing is sent but a plain GET, and anything that is
 * not a small picture, or an SVG that could run something, is left out. */
const find = async (host) => {
    const deadline = Date.now() + BUDGET_MS;
    const ask = async (url, maxBytes) => {
        if (Date.now() > deadline) return null;
        try {
            return await get(url, maxBytes);
        } catch (e) {
            return null;
        }
    };
    for (const name of [host, parentOf(host)].filter(Boolean)) {
        const direct = asImage(await ask(`https://${name}/favicon.ico`, ICON_BYTES));
        if (direct) return direct;
        const page = await ask(`https://${name}/`, PAGE_BYTES);
        const href = page && page.status === 200 ? linkedIcon(page.body, `https://${name}/`) : '';
        const linked = href ? asImage(await ask(href, ICON_BYTES)) : '';
        if (linked) return linked;
    }
    return '';
};

const needsIcon = (row) => !row.icon && (row.iconFinder !== FINDER || !row.iconCheckedAt || Date.now() - new Date(row.iconCheckedAt).getTime() > RETRY_MS);

module.exports = { FINDER, find, needsIcon, parentOf, typeOf, linkedIcon };
