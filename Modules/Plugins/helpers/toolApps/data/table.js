const { headerOf, MAX_ROWS, MAX_COLS } = require('./csv');

function toNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const text = String(value ?? '').trim().replace(/\s/g, '');
    if (!text) return null;
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) return Number(text);
    if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replace(/,/g, ''));
    return null;
}

const isEmptyCell = (cell) => String(cell ?? '').trim() === '';

function typedValue(cell) {
    const text = String(cell ?? '');
    if (text === '') return null;
    const lower = text.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(text.trim())) return Number(text);
    return text;
}

function csvRowsToJson(rows, { hasHeader = true, shape = 'objects', typed = false } = {}) {
    const convert = typed ? typedValue : (cell) => cell ?? '';
    if (shape === 'arrays') return rows.map((row) => row.map(convert));
    const header = headerOf(rows, hasHeader);
    const body = hasHeader ? rows.slice(1) : rows;
    return body.map((row) => Object.fromEntries(header.map((key, index) => [key, convert(row[index] ?? '')])));
}

function flatten(value, prefix, out) {
    if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) {
        for (const [key, inner] of Object.entries(value)) flatten(inner, prefix ? `${prefix}.${key}` : key, out);
    } else {
        out[prefix || 'value'] = value;
    }
    return out;
}

const cellText = (value) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
};

/* Nested objects become dotted columns; arrays inside a record stay as JSON text in one cell. */
function jsonToRows(input, { maxRows = MAX_ROWS, maxCols = MAX_COLS } = {}) {
    let data = input;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
        const arrays = Object.values(data).filter(Array.isArray);
        data = arrays.length === 1 && Object.keys(data).length === 1 ? arrays[0] : [data];
    }
    if (!Array.isArray(data)) throw new Error('The JSON must be an array of records (objects or arrays), or one object.');
    const truncated = data.length > maxRows;
    data = data.slice(0, maxRows);
    if (!data.length) return { rows: [], truncated };
    if (data.every(Array.isArray)) {
        const wide = data.some((row) => row.length > maxCols);
        return { rows: data.map((row) => row.slice(0, maxCols).map(cellText)), truncated: truncated || wide };
    }
    const records = data.map((item) => (item && typeof item === 'object' && !Array.isArray(item) ? flatten(item, '', {}) : { value: item }));
    const columns = [];
    const seen = new Set();
    records.forEach((record) => Object.keys(record).forEach((key) => {
        if (!seen.has(key)) { seen.add(key); columns.push(key); }
    }));
    const kept = columns.slice(0, maxCols);
    return { rows: [kept, ...records.map((record) => kept.map((key) => cellText(record[key])))], truncated: truncated || columns.length > maxCols };
}

function cleanRows(rows, { trim = true, removeEmpty = true, removeDuplicates = true, removeEmptyColumns = false, hasHeader = true } = {}) {
    let work = rows.map((row) => (trim ? row.map((cell) => String(cell ?? '').trim()) : row.slice()));
    const removed = { empty: 0, duplicates: 0, columns: 0 };
    const head = hasHeader && work.length ? [work[0]] : [];
    let body = hasHeader ? work.slice(1) : work;
    if (removeEmpty) {
        const before = body.length;
        body = body.filter((row) => !row.every(isEmptyCell));
        removed.empty = before - body.length;
    }
    if (removeDuplicates) {
        const seen = new Set();
        const before = body.length;
        body = body.filter((row) => {
            const key = JSON.stringify(row.map((cell) => String(cell ?? '')));
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
        removed.duplicates = before - body.length;
    }
    work = [...head, ...body];
    if (removeEmptyColumns && body.length) {
        const width = work.reduce((max, row) => Math.max(max, row.length), 0);
        const keep = Array.from({ length: width }, (_, index) => body.some((row) => !isEmptyCell(row[index])));
        removed.columns = keep.filter((flag) => !flag).length;
        work = work.map((row) => row.filter((_, index) => keep[index]));
    }
    return { rows: work, removed };
}

const round = (value) => (value === null ? null : Math.round(value * 1e6) / 1e6);

function columnStats(header, body) {
    return header.map((name, index) => {
        const cells = body.map((row) => String(row[index] ?? '').trim());
        const filled = cells.filter((cell) => cell !== '');
        const numbers = filled.map(toNumber).filter((n) => n !== null);
        const numeric = filled.length > 0 && numbers.length === filled.length;
        const base = { name, count: filled.length, empty: cells.length - filled.length, unique: new Set(filled).size, numeric };
        if (!numeric) return { ...base, sum: null, mean: null, median: null, min: null, max: null, stdDev: null };
        const sorted = numbers.slice().sort((a, b) => a - b);
        const sum = numbers.reduce((total, n) => total + n, 0);
        const mean = sum / numbers.length;
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        const variance = numbers.length > 1 ? numbers.reduce((total, n) => total + (n - mean) ** 2, 0) / (numbers.length - 1) : 0;
        return { ...base, sum: round(sum), mean: round(mean), median: round(median), min: sorted[0], max: sorted[sorted.length - 1], stdDev: round(Math.sqrt(variance)) };
    });
}

module.exports = { toNumber, typedValue, csvRowsToJson, jsonToRows, cleanRows, columnStats };
