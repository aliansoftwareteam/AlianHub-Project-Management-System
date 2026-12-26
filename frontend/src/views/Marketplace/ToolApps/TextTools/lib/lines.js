export const LINE_OPS = ['trim', 'remove_empty', 'dedupe', 'sort_asc', 'sort_desc', 'sort_natural', 'sort_length', 'reverse', 'shuffle', 'number'];

const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let x = Math.imul(state ^ (state >>> 15), 1 | state);
        x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

export function shuffled(list, random = Math.random) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

function dedupe(lines, caseSensitive) {
    const seen = new Set();
    return lines.filter((line) => {
        const key = caseSensitive ? line : line.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

const OPS = {
    trim: (lines) => lines.map((line) => line.trim()),
    remove_empty: (lines) => lines.filter((line) => line.trim()),
    dedupe: (lines, opts) => dedupe(lines, opts.caseSensitive),
    sort_asc: (lines) => [...lines].sort(collator.compare),
    sort_desc: (lines) => [...lines].sort((a, b) => collator.compare(b, a)),
    sort_natural: (lines) => [...lines].sort(natural.compare),
    sort_length: (lines) => [...lines].sort((a, b) => a.length - b.length),
    reverse: (lines) => [...lines].reverse(),
    shuffle: (lines, opts) => shuffled(lines, opts.random),
    number: (lines, opts) => {
        const start = Number.isFinite(opts.start) ? opts.start : 1;
        const width = String(start + lines.length - 1).length;
        return lines.map((line, i) => `${String(start + i).padStart(width, ' ')}${opts.separator ?? '. '}${line}`);
    },
};

export function splitLines(text) {
    return String(text || '').split(/\r\n|\r|\n/);
}

/* Applies the operations in the order given. */
export function applyLineOps(text, ops = [], opts = {}) {
    let lines = splitLines(text);
    for (const op of ops) {
        if (!OPS[op]) throw new Error(`Unknown line operation: ${op}`);
        lines = OPS[op](lines, opts);
    }
    return lines.join('\n');
}
