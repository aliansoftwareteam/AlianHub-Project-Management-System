import { diffLines, diffWordsWithSpace } from 'diff';

export const MAX_DIFF_CHARS = 1_000_000;
const MAX_EDIT_LENGTH = 10_000;
const TIMEOUT_MS = 3000;
const MAX_WORD_DIFF_LINE = 2000;

const normalize = (text) => {
    const out = String(text || '').replace(/\r\n?/g, '\n');
    return out && !out.endsWith('\n') ? `${out}\n` : out;
};

const linesOf = (value) => value.replace(/\n$/, '').split('\n');

/* jsdiff's own ignoreWhitespace only trims the ends of a line; "ignore spaces" here means every run of spaces. */
export function lineComparator({ ignoreCase = false, ignoreWhitespace = false } = {}) {
    if (!ignoreCase && !ignoreWhitespace) return undefined;
    const key = (line) => {
        const spaced = ignoreWhitespace ? line.replace(/\s+/g, '') : line;
        return ignoreCase ? spaced.toLowerCase() : spaced;
    };
    return (left, right) => key(left) === key(right);
}

/* Word-level segments of a changed line pair, so the view can mark what changed inside it. */
export function wordSegments(before, after) {
    if (before.length > MAX_WORD_DIFF_LINE || after.length > MAX_WORD_DIFF_LINE) return null;
    const parts = diffWordsWithSpace(before, after);
    return {
        left: parts.filter((p) => !p.added).map((p) => ({ text: p.value, changed: Boolean(p.removed) })),
        right: parts.filter((p) => !p.removed).map((p) => ({ text: p.value, changed: Boolean(p.added) })),
    };
}

/* Answers { rows, pairs, added, removed, unchanged }, or { tooLarge } / { tooDifferent } instead of running unbounded. */
export function compareText(a, b, { ignoreCase = false, ignoreWhitespace = false } = {}) {
    if (String(a || '').length > MAX_DIFF_CHARS || String(b || '').length > MAX_DIFF_CHARS) return { tooLarge: true };
    const changes = diffLines(normalize(a), normalize(b), { comparator: lineComparator({ ignoreCase, ignoreWhitespace }), maxEditLength: MAX_EDIT_LENGTH, timeout: TIMEOUT_MS });
    if (!changes) return { tooDifferent: true };

    const rows = [];
    const pairs = [];
    let oldNo = 0;
    let newNo = 0;
    let added = 0;
    let removed = 0;
    let unchanged = 0;

    for (let i = 0; i < changes.length; i++) {
        const change = changes[i];
        if (!change.value) continue;
        if (!change.added && !change.removed) {
            for (const text of linesOf(change.value)) {
                oldNo++; newNo++; unchanged++;
                rows.push({ type: 'same', oldNo, newNo, text });
                pairs.push({ left: { no: oldNo, text, type: 'same' }, right: { no: newNo, text, type: 'same' } });
            }
            continue;
        }
        const next = changes[i + 1];
        const dels = change.removed ? linesOf(change.value) : [];
        const adds = change.added ? linesOf(change.value) : (next?.added ? linesOf(next.value) : []);
        if (change.removed && next?.added) i++;

        const leftRows = dels.map((text) => ({ no: ++oldNo, text, type: 'del' }));
        const rightRows = adds.map((text) => ({ no: ++newNo, text, type: 'add' }));
        removed += leftRows.length;
        added += rightRows.length;
        leftRows.forEach((row) => rows.push({ type: 'del', oldNo: row.no, newNo: null, text: row.text }));
        rightRows.forEach((row) => rows.push({ type: 'add', oldNo: null, newNo: row.no, text: row.text }));
        for (let k = 0; k < Math.max(leftRows.length, rightRows.length); k++) {
            const left = leftRows[k] || null;
            const right = rightRows[k] || null;
            const segments = left && right ? wordSegments(left.text, right.text) : null;
            pairs.push({ left, right, segments });
        }
    }
    return { rows, pairs, added, removed, unchanged };
}

export function unifiedText(rows) {
    const mark = { same: ' ', del: '-', add: '+' };
    return rows.map((row) => `${mark[row.type]} ${row.text}`).join('\n');
}
