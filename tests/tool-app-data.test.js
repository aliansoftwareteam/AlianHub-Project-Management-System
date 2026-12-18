jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const toolApps = require('../Modules/Mcp/toolApps');
const dataApp = require('../Modules/Mcp/toolApps/data');
const { scopeForTool } = require('../Modules/Mcp/scopes');
const registry = require('../Modules/Agents/registry');
const { parseCsv, detectDelimiter, escapeFormula, toCsv, headerOf } = require('../Modules/Plugins/helpers/toolApps/data/csv');
const { jsonToRows, cleanRows, columnStats, csvRowsToJson, toNumber } = require('../Modules/Plugins/helpers/toolApps/data/table');

const C = '6f0000000000000000000c01';
const ctx = { companyId: C };
const tool = (name) => toolApps.TOOLS.find((entry) => entry.name === name);
const active = (config = {}) => MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-data-tools', status: 'active', config });

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue(null);
});

describe('CSV parsing on the server', () => {
    it('reads quoted fields with separators, doubled quotes and line breaks inside', () => {
        const { rows } = parseCsv('name,note\r\n"Smith, Jo","said ""hi""\nthen left"\r\nAl,ok\r\n');
        expect(rows).toEqual([['name', 'note'], ['Smith, Jo', 'said "hi"\nthen left'], ['Al', 'ok']]);
    });

    it('drops a byte order mark and keeps a trailing empty cell', () => {
        expect(parseCsv('﻿a,b\n1,').rows).toEqual([['a', 'b'], ['1', '']]);
    });

    it('detects tab, semicolon and pipe separators, ignoring ones inside quotes', () => {
        expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
        expect(detectDelimiter('a;b\n"1,5";2\n"3,1";4')).toBe(';');
        expect(detectDelimiter('a|b\n1|2')).toBe('|');
        expect(detectDelimiter('single')).toBe(',');
    });

    it('caps rows and columns and says so', () => {
        const big = Array.from({ length: 10 }, (_, i) => `${i},x`).join('\n');
        expect(parseCsv(big, { maxRows: 3 })).toMatchObject({ rows: [['0', 'x'], ['1', 'x'], ['2', 'x']], truncated: true });
        expect(parseCsv('a,b,c', { maxCols: 2 })).toMatchObject({ rows: [['a', 'b']], truncated: true });
    });

    it('names blank and repeated header cells', () => {
        expect(headerOf([['id', '', 'id']], true)).toEqual(['id', 'column_2', 'id_2']);
        expect(headerOf([['1', '2']], false)).toEqual(['column_1', 'column_2']);
    });
});

describe('CSV writing on the server', () => {
    it('escapes cells a spreadsheet would run as a formula, but not plain numbers', () => {
        expect(['=SUM(A1)', '+1+1', '-2+3', '@cmd', '\tx'].map(escapeFormula)).toEqual(["'=SUM(A1)", "'+1+1", "'-2+3", "'@cmd", "'\tx"]);
        expect(['-5', '+3.2', '1e5', 'plain'].map(escapeFormula)).toEqual(['-5', '+3.2', '1e5', 'plain']);
    });

    it('quotes cells holding the separator, quotes or line breaks', () => {
        expect(toCsv([['a,b', 'say "x"', 'two\nlines', 'ok']])).toBe('"a,b","say ""x""","two\nlines",ok');
        expect(toCsv([['a;b', 'c']], { delimiter: ';' })).toBe('"a;b";c');
        expect(toCsv([['=1+1']], { escapeFormulas: false })).toBe('=1+1');
    });
});

describe('table helpers on the server', () => {
    it('flattens nested records into dotted columns', () => {
        const { rows } = jsonToRows([{ id: 1, user: { name: 'A' }, tags: ['x'] }, { id: 2, extra: true }]);
        expect(rows).toEqual([['id', 'user.name', 'tags', 'extra'], ['1', 'A', '["x"]', ''], ['2', '', '', 'true']]);
        expect(jsonToRows({ items: [{ a: 1 }] }).rows).toEqual([['a'], ['1']]);
        expect(() => jsonToRows('text')).toThrow(/array of records/);
    });

    it('removes empty and duplicate rows and empty columns', () => {
        const { rows, removed } = cleanRows([['a', 'b', 'c'], [' 1 ', '2', ''], ['', '', ''], ['1', '2', '']], { removeEmptyColumns: true });
        expect(rows).toEqual([['a', 'b'], ['1', '2']]);
        expect(removed).toEqual({ empty: 1, duplicates: 1, columns: 1 });
    });

    it('works out stats for number columns and counts for text ones', () => {
        const [n, t] = columnStats(['n', 't'], [['1', 'x'], ['2', 'y'], ['3', ''], ['4', 'x']]);
        expect(n).toMatchObject({ numeric: true, count: 4, sum: 10, mean: 2.5, median: 2.5, min: 1, max: 4, stdDev: 1.290994 });
        expect(t).toMatchObject({ numeric: false, count: 3, empty: 1, unique: 2, mean: null });
        expect(toNumber('1,234.5')).toBe(1234.5);
    });

    it('types values on request', () => {
        expect(csvRowsToJson([['a', 'b', 'c'], ['1', 'true', '']], { typed: true })).toEqual([{ a: 1, b: true, c: null }]);
    });
});

describe('Data Tools agent tools', () => {
    const names = ['data.csv_to_json', 'data.json_to_csv', 'data.csv_clean', 'data.csv_stats'];

    it('registers the four tools with a docs:read scope and a matching agent action', () => {
        expect(dataApp.TOOLS.map((entry) => entry.name)).toEqual(names);
        names.forEach((name) => {
            expect(scopeForTool(name)).toBe('docs:read');
            expect(registry.has(name)).toBe(true);
            expect(tool(name)).toMatchObject({ visibility: 'none' });
        });
    });

    it('refuses while the app is not installed, inactive or off for agents', async () => {
        await expect(tool('data.csv_stats').run(ctx, { csv: 'a\n1' })).rejects.toMatchObject({ code: -32004, message: expect.stringMatching(/Data Tools is not installed/) });
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-data-tools', status: 'inactive', config: {} });
        await expect(tool('data.csv_to_json').run(ctx, { csv: 'a\n1' })).rejects.toMatchObject({ code: -32004 });
        active({ MCP_TOOLS_DATA_FILES: false });
        await expect(tool('data.json_to_csv').run(ctx, { json: '[]' })).rejects.toThrow(/turned off for agents/);
    });

    it('converts CSV to JSON records', async () => {
        active();
        const out = await tool('data.csv_to_json').run(ctx, { csv: 'name;age\n"Lee; Jr";41\n', typed: true });
        expect(out).toEqual({ records: [{ name: 'Lee; Jr', age: 41 }], rowCount: 1, columns: ['name', 'age'], delimiter: 'semicolon', truncated: false });
        active();
        await expect(tool('data.csv_to_json').run(ctx, { csv: 'a,b\n1,2', header: false, shape: 'arrays' })).resolves.toMatchObject({ records: [['a', 'b'], ['1', '2']], rowCount: 2 });
    });

    it('converts JSON to CSV and escapes formula cells', async () => {
        active();
        const out = await tool('data.json_to_csv').run(ctx, { json: JSON.stringify([{ name: '=HYPERLINK("x")', n: -3 }, { name: '@evil', n: 4 }]) });
        expect(out.csv).toBe('name,n\r\n"\'=HYPERLINK(""x"")",-3\r\n\'@evil,4');
        expect(out).toMatchObject({ rowCount: 2, columns: ['name', 'n'] });
        active();
        await expect(tool('data.json_to_csv').run(ctx, { json: [{ a: '+1' }], protectFormulas: false, delimiter: 'tab' })).resolves.toMatchObject({ csv: 'a\r\n+1' });
    });

    it('cleans CSV and keeps its separator', async () => {
        active();
        const out = await tool('data.csv_clean').run(ctx, { csv: 'a\tb\n 1 \t2\n\t\n1\t2\n-1+2\tx' });
        expect(out).toEqual({ csv: "a\tb\r\n1\t2\r\n'-1+2\tx", rowCount: 2, removed: { empty: 1, duplicates: 1, columns: 0 }, delimiter: 'tab', truncated: false });
    });

    it('summarises CSV columns', async () => {
        active();
        const out = await tool('data.csv_stats').run(ctx, { csv: 'city,score\nOslo,3\nPune,5\n' });
        expect(out.rowCount).toBe(2);
        expect(out.columns[1]).toMatchObject({ name: 'score', numeric: true, mean: 4, min: 3, max: 5 });
    });

    it('rejects bad input with a plain message', async () => {
        active();
        await expect(tool('data.csv_stats').run(ctx, {})).rejects.toThrow(/No CSV provided/);
        active();
        await expect(tool('data.csv_stats').run(ctx, { csv: '   ' })).rejects.toThrow(/empty/);
        active();
        await expect(tool('data.csv_to_json').run(ctx, { csv: 'a', delimiter: 'colon' })).rejects.toThrow(/delimiter must be/);
        active();
        await expect(tool('data.json_to_csv').run(ctx, { json: '{oops' })).rejects.toThrow(/could not be read/);
        active();
        await expect(tool('data.json_to_csv').run(ctx, { json: '42' })).rejects.toThrow(/array of records/);
        active();
        await expect(tool('data.csv_clean').run(ctx, { csv: 'x'.repeat(2 * 1024 * 1024 + 1) })).rejects.toThrow(/over the/);
    });
});
