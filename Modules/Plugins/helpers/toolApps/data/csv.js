/* Server twin of frontend/src/views/Marketplace/ToolApps/DataTools/lib/csv.js; keep the two in step. */
const DELIMITERS = [',', '\t', ';', '|'];
const MAX_ROWS = 50000;
const MAX_COLS = 200;

const stripBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

function countOutsideQuotes(line, candidate) {
    let count = 0;
    let quoted = false;
    for (const ch of line) {
        if (ch === '"') quoted = !quoted;
        else if (!quoted && ch === candidate) count++;
    }
    return count;
}

function sampleLines(text, max = 20) {
    const lines = [];
    let start = 0;
    let quoted = false;
    for (let i = 0; i < text.length && lines.length < max; i++) {
        const ch = text[i];
        if (ch === '"') quoted = !quoted;
        else if (!quoted && (ch === '\n' || ch === '\r')) {
            if (i > start) lines.push(text.slice(start, i));
            if (ch === '\r' && text[i + 1] === '\n') i++;
            start = i + 1;
        }
    }
    if (lines.length < max && start < text.length) lines.push(text.slice(start));
    return lines.filter((line) => line.trim());
}

function detectDelimiter(input) {
    const lines = sampleLines(stripBom(String(input || '')));
    let best = ',';
    let bestScore = 0;
    for (const candidate of DELIMITERS) {
        const counts = lines.map((line) => countOutsideQuotes(line, candidate));
        if (!counts[0]) continue;
        const score = counts.filter((count) => count === counts[0]).length * 1000 + counts[0];
        if (score > bestScore) { best = candidate; bestScore = score; }
    }
    return best;
}

function parseCsv(input, { delimiter = 'auto', maxRows = MAX_ROWS, maxCols = MAX_COLS } = {}) {
    const text = stripBom(String(input || ''));
    const sep = !delimiter || delimiter === 'auto' ? detectDelimiter(text) : delimiter;
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let atFieldStart = true;
    let truncated = false;

    const endField = () => {
        if (row.length < maxCols) row.push(field);
        else truncated = true;
        field = '';
        atFieldStart = true;
    };
    const endRow = () => {
        endField();
        rows.push(row);
        row = [];
    };

    let i = 0;
    for (; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
            } else field += ch;
            continue;
        }
        if (ch === '"' && atFieldStart) { quoted = true; atFieldStart = false; continue; }
        if (ch === sep) { endField(); continue; }
        if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            endRow();
            if (rows.length >= maxRows) { truncated = truncated || i + 1 < text.length; break; }
            continue;
        }
        field += ch;
        atFieldStart = false;
    }
    if (i >= text.length && (field !== '' || row.length || !atFieldStart)) endRow();
    return { rows, delimiter: sep, truncated };
}

const PLAIN_NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

/* A spreadsheet runs a cell that starts with = + - @ (or a tab or return) as a formula; numbers stay as they are. */
function escapeFormula(value) {
    const text = String(value);
    if (!/^[=+\-@\t\r]/.test(text) || PLAIN_NUMBER.test(text)) return text;
    return `'${text}`;
}

function toCsv(rows, { delimiter = ',', escapeFormulas = true, newline = '\r\n' } = {}) {
    return rows.map((row) => row.map((cell) => {
        let text = cell === null || cell === undefined ? '' : String(cell);
        if (escapeFormulas) text = escapeFormula(text);
        const needsQuotes = text.includes(delimiter) || /["\r\n]/.test(text) || /^\s|\s$/.test(text);
        return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
    }).join(delimiter)).join(newline);
}

function headerOf(rows, hasHeader) {
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    const first = hasHeader && rows.length ? rows[0] : [];
    const used = new Map();
    return Array.from({ length: width }, (_, index) => {
        const base = String(first[index] ?? '').trim() || `column_${index + 1}`;
        const seen = used.get(base) || 0;
        used.set(base, seen + 1);
        return seen ? `${base}_${seen + 1}` : base;
    });
}

module.exports = { DELIMITERS, MAX_ROWS, MAX_COLS, stripBom, detectDelimiter, parseCsv, escapeFormula, toCsv, headerOf };
