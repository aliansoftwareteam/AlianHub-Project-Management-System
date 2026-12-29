/* Shared by the Developer Tools page (imported by relative path) and its agent tools, so no npm or Node-only imports. */

const INDENTS = { 2: 2, 4: 4, tab: '\t' };

function sortKeysDeep(value) {
    if (Array.isArray(value)) return value.map(sortKeysDeep);
    if (value && typeof value === 'object') {
        return Object.keys(value).sort().reduce((out, key) => {
            out[key] = sortKeysDeep(value[key]);
            return out;
        }, {});
    }
    return value;
}

function lineAndColumn(text, position) {
    const before = text.slice(0, position);
    const lines = before.split('\n');
    return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

/* V8 says "at position N" or "(line L column C)"; other engines say less, so the position is optional. */
function describeParseError(text, error) {
    const message = String(error && error.message ? error.message : error);
    const lc = /line (\d+) column (\d+)/i.exec(message);
    if (lc) {
        const line = Number(lc[1]);
        const column = Number(lc[2]);
        const position = text.split('\n').slice(0, line - 1).reduce((sum, row) => sum + row.length + 1, 0) + column - 1;
        return { message, position, line, column };
    }
    const pos = /position (\d+)/i.exec(message);
    if (pos) return { message, position: Number(pos[1]), ...lineAndColumn(text, Number(pos[1])) };
    if (/unexpected end/i.test(message)) return { message, position: text.length, ...lineAndColumn(text, text.length) };
    return { message, position: null, line: null, column: null };
}

function parseJson(text) {
    try {
        return { ok: true, value: JSON.parse(text) };
    } catch (error) {
        return { ok: false, error: describeParseError(text, error) };
    }
}

function formatJson(text, { indent = 2, sortKeys = false, minify = false } = {}) {
    if (!String(text).trim()) return { ok: false, error: { message: 'The input is empty.', position: null, line: null, column: null } };
    const parsed = parseJson(text);
    if (!parsed.ok) return parsed;
    const value = sortKeys ? sortKeysDeep(parsed.value) : parsed.value;
    const space = minify ? undefined : (INDENTS[indent] ?? 2);
    return { ok: true, output: JSON.stringify(value, null, space) };
}

const kindOf = (value) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

const childPath = (path, key) => (typeof key === 'number' ? `${path}[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`);

function diffJson(left, right, { limit = 1000 } = {}) {
    const changes = [];
    const walk = (a, b, path) => {
        if (changes.length >= limit) return;
        const ka = kindOf(a);
        const kb = kindOf(b);
        if (ka !== kb) { changes.push({ path, type: 'changed', before: a, after: b }); return; }
        if (ka === 'array') {
            const max = Math.max(a.length, b.length);
            for (let i = 0; i < max; i++) {
                if (i >= a.length) changes.push({ path: childPath(path, i), type: 'added', after: b[i] });
                else if (i >= b.length) changes.push({ path: childPath(path, i), type: 'removed', before: a[i] });
                else walk(a[i], b[i], childPath(path, i));
            }
            return;
        }
        if (ka === 'object') {
            const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
            keys.forEach((key) => {
                const has = { a: Object.prototype.hasOwnProperty.call(a, key), b: Object.prototype.hasOwnProperty.call(b, key) };
                if (!has.b) changes.push({ path: childPath(path, key), type: 'removed', before: a[key] });
                else if (!has.a) changes.push({ path: childPath(path, key), type: 'added', after: b[key] });
                else walk(a[key], b[key], childPath(path, key));
            });
            return;
        }
        if (a !== b) changes.push({ path, type: 'changed', before: a, after: b });
    };
    walk(left, right, '$');
    return { changes: changes.slice(0, limit), truncated: changes.length >= limit };
}

module.exports = { sortKeysDeep, parseJson, formatJson, diffJson, describeParseError };
