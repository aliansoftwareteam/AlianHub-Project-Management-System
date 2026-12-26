const { diffLines } = require('diff');

const LIMITS = Object.freeze({ chars: 200000, lines: 20000, maxEditLength: 2000, timeoutMs: 2000, outputLines: 2000, context: 3 });

const normalize = (text) => {
    const out = String(text || '').replace(/\r\n?/g, '\n');
    return out && !out.endsWith('\n') ? `${out}\n` : out;
};

const linesOf = (value) => value.replace(/\n$/, '').split('\n');

/* jsdiff's own ignoreWhitespace only trims the ends of a line; here it means every run of spaces. */
function lineComparator(ignoreCase, ignoreWhitespace) {
    if (!ignoreCase && !ignoreWhitespace) return undefined;
    const key = (line) => {
        const spaced = ignoreWhitespace ? line.replace(/\s+/g, '') : line;
        return ignoreCase ? spaced.toLowerCase() : spaced;
    };
    return (left, right) => key(left) === key(right);
}

/* Bounded twice over: inputs are capped, and jsdiff gives up past maxEditLength or the timeout, so a pair of large unrelated texts cannot pin the server. */
function compare(a, b, { ignoreCase = false, ignoreWhitespace = false, context = LIMITS.context } = {}) {
    const left = normalize(a);
    const right = normalize(b);
    for (const [name, text] of [['a', left], ['b', right]]) {
        if (text.length > LIMITS.chars) throw new Error(`Text "${name}" is ${text.length} characters, over the ${LIMITS.chars} limit for a diff.`);
        if (text.split('\n').length > LIMITS.lines) throw new Error(`Text "${name}" has more than ${LIMITS.lines} lines, over the limit for a diff.`);
    }
    const changes = diffLines(left, right, { comparator: lineComparator(ignoreCase, ignoreWhitespace), maxEditLength: LIMITS.maxEditLength, timeout: LIMITS.timeoutMs });
    if (!changes) throw new Error('The texts differ too much to compare. Send smaller or more similar parts.');

    const rows = [];
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (const change of changes) {
        if (!change.value) continue;
        const type = change.added ? '+' : change.removed ? '-' : ' ';
        for (const line of linesOf(change.value)) {
            rows.push({ type, line });
            if (type === '+') added++; else if (type === '-') removed++; else unchanged++;
        }
    }

    const keep = Math.max(0, Math.min(Number.isInteger(context) ? context : LIMITS.context, 20));
    const changed = rows.map((row, i) => (row.type !== ' ' ? i : -1)).filter((i) => i >= 0);
    const shown = new Set();
    changed.forEach((i) => { for (let k = Math.max(0, i - keep); k <= Math.min(rows.length - 1, i + keep); k++) shown.add(k); });

    const out = [];
    let last = -1;
    for (const i of [...shown].sort((x, y) => x - y)) {
        if (last >= 0 && i > last + 1) out.push('@@');
        out.push(`${rows[i].type} ${rows[i].line}`);
        last = i;
    }
    const truncated = out.length > LIMITS.outputLines;
    return {
        identical: added === 0 && removed === 0,
        added,
        removed,
        unchanged,
        diff: out.slice(0, LIMITS.outputLines).join('\n'),
        truncated,
    };
}

module.exports = { compare, LIMITS };
