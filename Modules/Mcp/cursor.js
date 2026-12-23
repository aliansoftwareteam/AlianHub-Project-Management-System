const crypto = require('crypto');
const v2 = require('./v2Flag');

const PAGE_DEFAULT = 25;
const PAGE_MAX = 100;
const TTL_MS = 60 * 60 * 1000;
const INVALID = 'Invalid cursor.';
const KEY_MIN_LENGTH = 32;

// Without a configured key, cursors fall back to one derived from JWT_SECRET, and
// failing that to a per-process key, so a restart only ends the cursors in flight.
const PROCESS_KEY = crypto.randomBytes(32);

/* Thrown at start (Modules/Mcp/init) and again before any signing, so a weak key never signs a cursor. */
const assertKey = () => {
    const configured = process.env.MCP_CURSOR_SECRET;
    if (!v2.enabled() || !configured) return;
    if (configured.length < KEY_MIN_LENGTH) throw new Error(`MCP_CURSOR_SECRET must be at least ${KEY_MIN_LENGTH} characters while MCP_TOOLS_V2 is on.`);
    if (configured === process.env.JWT_SECRET) throw new Error('MCP_CURSOR_SECRET must differ from JWT_SECRET.');
};

const key = () => {
    assertKey();
    if (process.env.MCP_CURSOR_SECRET) return process.env.MCP_CURSOR_SECRET;
    if (process.env.JWT_SECRET) return crypto.createHmac('sha256', process.env.JWT_SECRET).update('mcp-cursor').digest();
    return PROCESS_KEY;
};

const sign = (body) => crypto.createHmac('sha256', key()).update(body).digest('base64url');

const invalid = () => Object.assign(new Error(INVALID), { code: -32602 });

const pageSize = (limit) => Math.min(Math.max(parseInt(limit, 10) || PAGE_DEFAULT, 1), PAGE_MAX);

const stable = (value) => {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
    return JSON.stringify(value === undefined ? null : value);
};

const BEFORE = 'b';

/* The page size may change between pages; anything else in the arguments is the query. A previous
 * cursor's hash also covers its direction, so a server that knows only next cursors refuses it
 * instead of reading it forwards. */
const queryHash = (tool, args = {}, before = false) => {
    const query = Object.fromEntries(Object.entries(args || {}).filter(([k]) => k !== 'cursor' && k !== 'limit'));
    return crypto.createHash('sha256').update(`${tool}\n${stable(query)}${before ? '\nbefore' : ''}`).digest('base64url');
};

const binding = (ctx, tool, args, before = false) => ({
    c: String(ctx.companyId),
    u: String(ctx.userId),
    k: String((ctx.token && ctx.token._id) || ''),
    q: queryHash(tool, args, before),
});

const issue = (ctx, tool, args, offset, { before = false } = {}) => {
    const claims = { ...binding(ctx, tool, args, before), o: offset, ...(before ? { d: BEFORE } : {}), x: Date.now() + TTL_MS };
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `${body}.${sign(body)}`;
};

/* Where a cursor points, once it proves it was issued here for this company, caller, token and
 * query: the offset, and whether the page wanted ends there instead of starting there. */
const open = (ctx, tool, args, cursor) => {
    const [body, mac, extra] = String(cursor || '').split('.');
    if (!body || !mac || extra !== undefined) throw invalid();
    const expected = Buffer.from(sign(body));
    const given = Buffer.from(mac);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) throw invalid();
    let claims;
    try { claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch (e) { throw invalid(); }
    if (claims.d !== undefined && claims.d !== BEFORE) throw invalid();
    const before = claims.d === BEFORE;
    const want = binding(ctx, tool, args, before);
    if (Object.keys(want).some((k) => claims[k] !== want[k])) throw invalid();
    if (!Number.isInteger(claims.o) || claims.o < (before ? 1 : 0) || !(Number(claims.x) > Date.now())) throw invalid();
    return { offset: claims.o, before };
};

const START = Object.freeze({ offset: 0, before: false });

/* One page of a find: asks for one row more than it returns, so it knows whether another page exists.
 * A previous cursor reads the rows that end where its page started, so a page size that changed in
 * between never overlaps the page it came from; finding none, it answers with the first page. */
const page = async (ctx, tool, args, readRows) => {
    const size = pageSize(args.limit);
    const at = args.cursor === undefined || args.cursor === null || args.cursor === '' ? START : open(ctx, tool, args, args.cursor);
    if (at.before) {
        const start = Math.max(at.offset - size, 0);
        const rows = (await readRows({ skip: start, limit: at.offset - start })) || [];
        if (!rows.length) return page(ctx, tool, { ...args, cursor: undefined }, readRows);
        return {
            rows,
            nextCursor: issue(ctx, tool, args, at.offset),
            prevCursor: start > 0 ? issue(ctx, tool, args, start, { before: true }) : undefined,
        };
    }
    const rows = (await readRows({ skip: at.offset, limit: size + 1 })) || [];
    const more = rows.length > size;
    return {
        rows: rows.slice(0, size),
        nextCursor: more ? issue(ctx, tool, args, at.offset + size) : undefined,
        prevCursor: at.offset > 0 ? issue(ctx, tool, args, at.offset, { before: true }) : undefined,
    };
};

const links = ({ nextCursor, prevCursor }) => ({ ...(nextCursor ? { nextCursor } : {}), ...(prevCursor ? { prevCursor } : {}) });

module.exports = { PAGE_DEFAULT, PAGE_MAX, TTL_MS, KEY_MIN_LENGTH, assertKey, pageSize, issue, open, page, links };
