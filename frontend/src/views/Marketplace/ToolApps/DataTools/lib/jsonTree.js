const SIMPLE_KEY = /^[A-Za-z_$][\w$]*$/;

export function childPath(parent, key, isIndex) {
    if (isIndex) return `${parent}[${key}]`;
    return SIMPLE_KEY.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}

export function kindOf(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
}

export function entriesOf(value) {
    if (Array.isArray(value)) return value.map((inner, index) => ({ key: String(index), value: inner, isIndex: true }));
    if (value && typeof value === 'object') return Object.entries(value).map(([key, inner]) => ({ key, value: inner, isIndex: false }));
    return [];
}

export function preview(value) {
    const kind = kindOf(value);
    if (kind === 'string') return JSON.stringify(value);
    if (kind === 'array' || kind === 'object') return '';
    return String(value);
}

/* Walks the whole document once; `open` holds every ancestor of a match so the tree can unfold to it. */
export function searchJson(root, query, { limit = 500 } = {}) {
    const needle = String(query || '').trim().toLowerCase();
    const matches = new Set();
    const open = new Set();
    if (!needle) return { matches, open, capped: false };
    let capped = false;
    const walk = (value, path, ancestors) => {
        if (capped) return;
        for (const entry of entriesOf(value)) {
            const path2 = childPath(path, entry.key, entry.isIndex);
            const leaf = kindOf(entry.value) !== 'object' && kindOf(entry.value) !== 'array';
            const hit = (!entry.isIndex && entry.key.toLowerCase().includes(needle)) || (leaf && String(entry.value).toLowerCase().includes(needle));
            if (hit) {
                matches.add(path2);
                ancestors.forEach((ancestor) => open.add(ancestor));
                open.add(path);
                if (matches.size >= limit) { capped = true; return; }
            }
            if (!leaf) walk(entry.value, path2, [...ancestors, path]);
        }
    };
    walk(root, '$', []);
    return { matches, open, capped };
}

export function jsonError(text) {
    try {
        JSON.parse(text);
        return null;
    } catch (error) {
        const at = /position (\d+)/.exec(error.message);
        if (!at) return { message: error.message, line: null, column: null };
        const before = text.slice(0, Number(at[1]));
        const lines = before.split('\n');
        return { message: error.message, line: lines.length, column: lines[lines.length - 1].length + 1 };
    }
}
