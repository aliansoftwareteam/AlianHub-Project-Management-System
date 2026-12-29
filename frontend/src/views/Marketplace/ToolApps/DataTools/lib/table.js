import { headerOf, padRow, columnCount } from './csv';

export function toNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const text = String(value ?? '').trim().replace(/\s/g, '');
    if (!text) return null;
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) return Number(text);
    if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replace(/,/g, ''));
    return null;
}

const isEmptyCell = (cell) => String(cell ?? '').trim() === '';

export function typedValue(cell) {
    const text = String(cell ?? '');
    if (text === '') return null;
    const lower = text.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(text.trim())) return Number(text);
    return text;
}

export function csvRowsToJson(rows, { hasHeader = true, shape = 'objects', typed = false } = {}) {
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
export function jsonToRows(input) {
    let data = input;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
        const arrays = Object.values(data).filter(Array.isArray);
        data = arrays.length === 1 && Object.keys(data).length === 1 ? arrays[0] : [data];
    }
    if (!Array.isArray(data)) throw new Error('not_tabular');
    if (!data.length) return [];
    if (data.every(Array.isArray)) return data.map((row) => row.map(cellText));
    const records = data.map((item) => (item && typeof item === 'object' && !Array.isArray(item) ? flatten(item, '', {}) : { value: item }));
    const columns = [];
    const seen = new Set();
    records.forEach((record) => Object.keys(record).forEach((key) => {
        if (!seen.has(key)) { seen.add(key); columns.push(key); }
    }));
    return [columns, ...records.map((record) => columns.map((key) => cellText(record[key])))];
}

export function cleanRows(rows, { trim = true, removeEmpty = true, removeDuplicates = true, removeEmptyColumns = false, hasHeader = true } = {}) {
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
        const width = columnCount(work);
        const keep = Array.from({ length: width }, (_, index) => body.some((row) => !isEmptyCell(row[index])));
        removed.columns = keep.filter((flag) => !flag).length;
        work = work.map((row) => row.filter((_, index) => keep[index]));
    }
    return { rows: work, removed };
}

export function pickColumns(rows, order) {
    return rows.map((row) => order.map((index) => row[index] ?? ''));
}

export function splitColumn(rows, index, separator, { hasHeader = true } = {}) {
    if (!separator) return rows;
    const body = hasHeader ? rows.slice(1) : rows;
    const parts = body.map((row) => String(row[index] ?? '').split(separator));
    const width = Math.max(1, ...parts.map((list) => list.length));
    const name = hasHeader ? String(rows[0]?.[index] ?? '') || `column_${index + 1}` : '';
    const out = body.map((row, at) => [...row.slice(0, index), ...padRow(parts[at], width), ...row.slice(index + 1)]);
    if (!hasHeader) return out;
    const head = rows[0] || [];
    return [[...head.slice(0, index), ...Array.from({ length: width }, (_, n) => `${name}_${n + 1}`), ...head.slice(index + 1)], ...out];
}

export function mergeColumns(rows, indexes, separator, { hasHeader = true, name = '' } = {}) {
    const chosen = [...new Set(indexes)].sort((a, b) => a - b);
    if (chosen.length < 2) return rows;
    const at = chosen[0];
    const drop = new Set(chosen.slice(1));
    return rows.map((row, line) => {
        const joined = line === 0 && hasHeader
            ? name || chosen.map((index) => row[index] ?? '').join(separator)
            : chosen.map((index) => row[index] ?? '').filter((cell) => cell !== '').join(separator);
        const width = Math.max(row.length, at + 1);
        return padRow(row, width).map((cell, index) => (index === at ? joined : cell)).filter((_, index) => !drop.has(index));
    });
}

export function compareCells(a, b) {
    const emptyA = isEmptyCell(a);
    const emptyB = isEmptyCell(b);
    if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
    const numA = toNumber(a);
    const numB = toNumber(b);
    if (numA !== null && numB !== null) return numA - numB;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/* Empty cells go last whichever way a column is sorted. */
export function sortRows(rows, rules) {
    const active = rules.filter((rule) => Number.isInteger(rule.column) && rule.column >= 0);
    if (!active.length) return rows.slice();
    return rows
        .map((row, index) => ({ row, index }))
        .sort((x, y) => {
            for (const { column, dir } of active) {
                const a = x.row[column];
                const b = y.row[column];
                if (isEmptyCell(a) !== isEmptyCell(b)) return isEmptyCell(a) ? 1 : -1;
                const order = compareCells(a, b);
                if (order) return dir === 'desc' ? -order : order;
            }
            return x.index - y.index;
        })
        .map(({ row }) => row);
}

export const FILTER_OPS = ['contains', 'not_contains', 'equals', 'not_equals', 'starts', 'ends', 'gt', 'lt', 'gte', 'lte', 'empty', 'not_empty'];
export const VALUELESS_OPS = new Set(['empty', 'not_empty']);

export function matchesRule(row, { column, op, value }) {
    const cell = String(row[column] ?? '');
    const left = cell.trim().toLowerCase();
    const right = String(value ?? '').trim().toLowerCase();
    switch (op) {
        case 'contains': return left.includes(right);
        case 'not_contains': return !left.includes(right);
        case 'equals': return left === right;
        case 'not_equals': return left !== right;
        case 'starts': return left.startsWith(right);
        case 'ends': return left.endsWith(right);
        case 'empty': return left === '';
        case 'not_empty': return left !== '';
        case 'gt': case 'lt': case 'gte': case 'lte': {
            const a = toNumber(cell);
            const b = toNumber(value);
            if (a === null || b === null) return false;
            return op === 'gt' ? a > b : op === 'lt' ? a < b : op === 'gte' ? a >= b : a <= b;
        }
        default: return true;
    }
}

export function filterRows(rows, rules, mode = 'all') {
    const active = rules.filter((rule) => Number.isInteger(rule.column) && rule.column >= 0 && FILTER_OPS.includes(rule.op));
    if (!active.length) return rows.slice();
    return rows.filter((row) => (mode === 'any' ? active.some((rule) => matchesRule(row, rule)) : active.every((rule) => matchesRule(row, rule))));
}

function median(sorted) {
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const round = (value) => (value === null ? null : Math.round(value * 1e6) / 1e6);

export function columnStats(header, body) {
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
        const variance = numbers.length > 1 ? numbers.reduce((total, n) => total + (n - mean) ** 2, 0) / (numbers.length - 1) : 0;
        return { ...base, sum: round(sum), mean: round(mean), median: round(median(sorted)), min: sorted[0], max: sorted[sorted.length - 1], stdDev: round(Math.sqrt(variance)) };
    });
}

const SQL_QUOTES = { ansi: '"', mysql: '`' };

export function quoteIdentifier(name, dialect = 'ansi') {
    const q = SQL_QUOTES[dialect] || '"';
    return `${q}${String(name).split(q).join(q + q)}${q}`;
}

export function sqlString(value, dialect = 'ansi') {
    let text = String(value).replace(/'/g, "''");
    if (dialect === 'mysql') text = text.replace(/\\/g, '\\\\');
    return `'${text}'`;
}

function sqlType(cells) {
    const filled = cells.filter((cell) => String(cell ?? '').trim() !== '');
    if (!filled.length) return 'TEXT';
    const numbers = filled.map(toNumber);
    if (numbers.some((n) => n === null)) return 'TEXT';
    return numbers.every(Number.isInteger) ? 'INTEGER' : 'NUMERIC';
}

export function toSql(rows, { table = 'data', hasHeader = true, dialect = 'ansi', createTable = false, batch = 100, emptyAsNull = true } = {}) {
    const header = headerOf(rows, hasHeader);
    const body = hasHeader ? rows.slice(1) : rows;
    if (!header.length || !body.length) return '';
    const types = header.map((_, index) => sqlType(body.map((row) => row[index])));
    const tableName = quoteIdentifier(table || 'data', dialect);
    const columns = header.map((name) => quoteIdentifier(name, dialect)).join(', ');
    const value = (cell, index) => {
        const text = String(cell ?? '');
        if (text.trim() === '' && emptyAsNull) return 'NULL';
        if (types[index] !== 'TEXT' && text.trim() !== '') return String(toNumber(text));
        return sqlString(text, dialect);
    };
    const out = [];
    if (createTable) out.push(`CREATE TABLE ${tableName} (\n${header.map((name, index) => `  ${quoteIdentifier(name, dialect)} ${types[index]}`).join(',\n')}\n);`);
    const size = Math.max(1, Math.min(1000, Math.floor(batch) || 1));
    for (let start = 0; start < body.length; start += size) {
        const values = body.slice(start, start + size).map((row) => `  (${header.map((_, index) => value(row[index], index)).join(', ')})`);
        out.push(`INSERT INTO ${tableName} (${columns}) VALUES\n${values.join(',\n')};`);
    }
    return out.join('\n\n');
}
