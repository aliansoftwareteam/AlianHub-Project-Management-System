export const DELIMITERS = [',', '\t', ';', '|'];
export const MAX_ROWS = 200000;
export const MAX_COLS = 1000;
export const MAX_INPUT_BYTES = 50 * 1024 * 1024;

export const stripBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

function countOutsideQuotes(line, candidate) {
    let count = 0;
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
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

export function detectDelimiter(input) {
    const lines = sampleLines(stripBom(String(input || '')));
    if (!lines.length) return ',';
    let best = ',';
    let bestScore = 0;
    for (const candidate of DELIMITERS) {
        const counts = lines.map((line) => countOutsideQuotes(line, candidate));
        const first = counts[0];
        if (!first) continue;
        const score = counts.filter((count) => count === first).length * 1000 + first;
        if (score > bestScore) { best = candidate; bestScore = score; }
    }
    return best;
}

/* RFC 4180 with lenient recovery: a stray quote inside an unquoted field is kept as text. */
export function parseCsv(input, { delimiter = 'auto', maxRows = MAX_ROWS, maxCols = MAX_COLS } = {}) {
    const text = stripBom(String(input || ''));
    const sep = !delimiter || delimiter === 'auto' ? detectDelimiter(text) : delimiter;
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let atFieldStart = true;
    let truncated = false;
    let wideRow = false;

    const endField = () => {
        if (row.length < maxCols) row.push(field);
        else wideRow = true;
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
            if (rows.length >= maxRows) { truncated = i + 1 < text.length; break; }
            continue;
        }
        field += ch;
        atFieldStart = false;
    }
    if (i >= text.length && (field !== '' || row.length || !atFieldStart)) endRow();
    return { rows, delimiter: sep, truncated: truncated || wideRow };
}

const PLAIN_NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

/* A spreadsheet runs a cell that starts with = + - @ (or a tab or return) as a formula; numbers stay as they are. */
export function escapeFormula(value) {
    const text = String(value);
    if (!/^[=+\-@\t\r]/.test(text) || PLAIN_NUMBER.test(text)) return text;
    return `'${text}`;
}

export function toCsv(rows, { delimiter = ',', escapeFormulas = true, newline = '\r\n' } = {}) {
    const quoteWhen = new RegExp(`["\\r\\n${delimiter === '\t' ? '\\t' : delimiter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}]`);
    return rows.map((row) => row.map((cell) => {
        let text = cell === null || cell === undefined ? '' : String(cell);
        if (escapeFormulas) text = escapeFormula(text);
        return quoteWhen.test(text) || /^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }).join(delimiter)).join(newline);
}

export function columnCount(rows) {
    return rows.reduce((max, row) => Math.max(max, row.length), 0);
}

export function headerOf(rows, hasHeader) {
    const width = columnCount(rows);
    const first = hasHeader && rows.length ? rows[0] : [];
    const used = new Map();
    return Array.from({ length: width }, (_, index) => {
        const base = String(first[index] ?? '').trim() || `column_${index + 1}`;
        const seen = used.get(base) || 0;
        used.set(base, seen + 1);
        return seen ? `${base}_${seen + 1}` : base;
    });
}

export function splitTable(rows, hasHeader) {
    return { header: headerOf(rows, hasHeader), body: hasHeader ? rows.slice(1) : rows };
}

export function padRow(row, width) {
    return row.length >= width ? row : [...row, ...Array(width - row.length).fill('')];
}
