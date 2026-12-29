/* Agent versions of Data Tools. Each tool needs a matching action in Modules/Agents/registry/dataApp.js and a scope here. */
const { str, textFrom, MB } = require('./input');
const { parseCsv, toCsv, headerOf, MAX_ROWS, MAX_COLS } = require('../../Plugins/helpers/toolApps/data/csv');
const { csvRowsToJson, jsonToRows, cleanRows, columnStats } = require('../../Plugins/helpers/toolApps/data/table');

const MAX_CHARS = 2 * MB;
const VIS = { visibility: 'none', visibilityReason: 'Works only on the CSV or JSON text the caller passes in, never on workspace data.' };
const DELIMITER_NAMES = { auto: 'auto', ',': ',', comma: ',', '\t': '\t', tab: '\t', ';': ';', semicolon: ';', '|': '|', pipe: '|' };
const DELIMITER_ARG = { type: 'string', enum: ['auto', 'comma', 'tab', 'semicolon', 'pipe'], description: 'Column separator. "auto" detects it from the text.' };
const LIMITS = `Up to ${MAX_ROWS} rows, ${MAX_COLS} columns and ${MAX_CHARS / MB} MB of text.`;

function delimiterFrom(value, fallback = 'auto') {
    if (value === undefined || value === null || value === '') return fallback;
    const known = DELIMITER_NAMES[str(value, 20).toLowerCase()] ?? DELIMITER_NAMES[str(value, 20)];
    if (!known) throw new Error('delimiter must be one of auto, comma, tab, semicolon or pipe.');
    return known;
}

const flag = (value, fallback) => (value === undefined || value === null ? fallback : value === true || value === 'true');

function readCsv(args) {
    const csv = textFrom(args.csv, { label: 'CSV', maxChars: MAX_CHARS });
    if (!csv.trim()) throw new Error('The CSV is empty.');
    return parseCsv(csv, { delimiter: delimiterFrom(args.delimiter) });
}

function readJson(value) {
    if (typeof value !== 'string') {
        if (value === undefined || value === null) throw new Error('No JSON provided.');
        textFrom(JSON.stringify(value), { label: 'JSON', maxChars: MAX_CHARS });
        return value;
    }
    const text = textFrom(value, { label: 'JSON', maxChars: MAX_CHARS });
    try {
        return JSON.parse(text);
    } catch (error) {
        throw new Error(`The JSON could not be read: ${error.message}`);
    }
}

const nameOf = (delimiter) => Object.keys(DELIMITER_NAMES).find((key) => key.length > 1 && DELIMITER_NAMES[key] === delimiter);

const TOOLS = [
    {
        name: 'data.csv_to_json',
        action: 'data.csv_to_json',
        description: `Converts CSV text to JSON records. Handles quoted fields, line breaks inside quotes, a byte order mark and comma, tab, semicolon or pipe separators. ${LIMITS} Changes nothing.`,
        input: {
            type: 'object',
            properties: {
                csv: { type: 'string', description: 'The CSV text' },
                delimiter: DELIMITER_ARG,
                header: { type: 'boolean', description: 'Whether the first row holds column names. Default true.' },
                shape: { type: 'string', enum: ['objects', 'arrays'], description: '"objects" gives one object per row keyed by column name; "arrays" gives each row as an array. Default objects.' },
                typed: { type: 'boolean', description: 'Turn numbers and true/false into JSON numbers and booleans, and empty cells into null. Default false.' },
            },
            required: ['csv'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const parsed = readCsv(args);
            const hasHeader = flag(args.header, true);
            const shape = args.shape === 'arrays' ? 'arrays' : 'objects';
            const records = csvRowsToJson(parsed.rows, { hasHeader, shape, typed: flag(args.typed, false) });
            return { records, rowCount: records.length, columns: headerOf(parsed.rows, hasHeader), delimiter: nameOf(parsed.delimiter), truncated: parsed.truncated };
        },
    },
    {
        name: 'data.json_to_csv',
        action: 'data.json_to_csv',
        description: `Converts a JSON array of records to CSV. Nested objects become dotted column names and inner arrays stay as JSON text. Cells that a spreadsheet would run as a formula are prefixed with an apostrophe unless protectFormulas is false. ${LIMITS} Changes nothing.`,
        input: {
            type: 'object',
            properties: {
                json: { type: 'string', description: 'JSON text holding an array of objects or arrays (the array itself is accepted too)' },
                delimiter: { ...DELIMITER_ARG, enum: ['comma', 'tab', 'semicolon', 'pipe'], description: 'Column separator for the output. Default comma.' },
                protectFormulas: { type: 'boolean', description: 'Prefix cells starting with = + - @ so spreadsheets show them as text. Default true.' },
            },
            required: ['json'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const data = readJson(args.json);
            const { rows, truncated } = jsonToRows(data);
            const delimiter = delimiterFrom(args.delimiter, ',');
            const csv = toCsv(rows, { delimiter: delimiter === 'auto' ? ',' : delimiter, escapeFormulas: flag(args.protectFormulas, true) });
            return { csv, rowCount: Math.max(0, rows.length - 1), columns: rows[0] || [], truncated };
        },
    },
    {
        name: 'data.csv_clean',
        action: 'data.csv_clean',
        description: `Cleans CSV text: trims spaces and removes empty rows, duplicate rows and (optionally) empty columns. Returns the cleaned CSV with the same separator and counts of what was removed. ${LIMITS} Changes nothing.`,
        input: {
            type: 'object',
            properties: {
                csv: { type: 'string', description: 'The CSV text' },
                delimiter: DELIMITER_ARG,
                header: { type: 'boolean', description: 'Whether the first row holds column names, kept in place. Default true.' },
                trim: { type: 'boolean', description: 'Trim spaces around every cell. Default true.' },
                removeEmptyRows: { type: 'boolean', description: 'Default true.' },
                removeDuplicates: { type: 'boolean', description: 'Remove repeated rows, keeping the first. Default true.' },
                removeEmptyColumns: { type: 'boolean', description: 'Default false.' },
                protectFormulas: { type: 'boolean', description: 'Prefix cells starting with = + - @ so spreadsheets show them as text. Default true.' },
            },
            required: ['csv'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const parsed = readCsv(args);
            const { rows, removed } = cleanRows(parsed.rows, {
                hasHeader: flag(args.header, true),
                trim: flag(args.trim, true),
                removeEmpty: flag(args.removeEmptyRows, true),
                removeDuplicates: flag(args.removeDuplicates, true),
                removeEmptyColumns: flag(args.removeEmptyColumns, false),
            });
            const csv = toCsv(rows, { delimiter: parsed.delimiter, escapeFormulas: flag(args.protectFormulas, true) });
            return { csv, rowCount: Math.max(0, rows.length - (flag(args.header, true) ? 1 : 0)), removed, delimiter: nameOf(parsed.delimiter), truncated: parsed.truncated };
        },
    },
    {
        name: 'data.csv_stats',
        action: 'data.csv_stats',
        description: `Summarises each column of CSV text: filled and empty cells, unique values and, for number columns, sum, mean, median, min, max and sample standard deviation. ${LIMITS} Changes nothing.`,
        input: {
            type: 'object',
            properties: {
                csv: { type: 'string', description: 'The CSV text' },
                delimiter: DELIMITER_ARG,
                header: { type: 'boolean', description: 'Whether the first row holds column names. Default true.' },
            },
            required: ['csv'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const parsed = readCsv(args);
            const hasHeader = flag(args.header, true);
            const body = hasHeader ? parsed.rows.slice(1) : parsed.rows;
            return { rowCount: body.length, columns: columnStats(headerOf(parsed.rows, hasHeader), body), truncated: parsed.truncated };
        },
    },
];

const SCOPES = Object.fromEntries(TOOLS.map((tool) => [tool.name, 'docs:read']));

module.exports = { PLUGIN: 'alianhub-data-tools', NAME: 'Data Tools', CONFIG_KEY: 'MCP_TOOLS_DATA_FILES', TOOLS, SCOPES };
