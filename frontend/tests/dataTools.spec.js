import { describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { parseCsv, detectDelimiter, escapeFormula, toCsv, headerOf, splitTable } from '@/views/Marketplace/ToolApps/DataTools/lib/csv';
import { toNumber, csvRowsToJson, jsonToRows, cleanRows, pickColumns, splitColumn, mergeColumns, sortRows, filterRows, columnStats, toSql, quoteIdentifier, sqlString } from '@/views/Marketplace/ToolApps/DataTools/lib/table';
import { childPath, searchJson, jsonError, entriesOf } from '@/views/Marketplace/ToolApps/DataTools/lib/jsonTree';
import { aggregate, niceMax, barLayout, lineLayout, pieLayout, formatValue, MAX_GROUPS } from '@/views/Marketplace/ToolApps/DataTools/lib/chart';
import { mockRows, seededRandom, FIELD_TYPES, MAX_MOCK_ROWS } from '@/views/Marketplace/ToolApps/DataTools/lib/mock';
import { baseName, delimiterInfo } from '@/views/Marketplace/ToolApps/DataTools/lib/io';
import en from '@/locales/en';

vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal()), useI18n: () => ({ t: (key, args) => (args ? `${key} ${JSON.stringify(args)}` : key) }) }));

const global = { mocks: { $t: (key, args) => (args ? `${key} ${JSON.stringify(args)}` : key) } };

describe('CSV parsing', () => {
    it('reads quotes, doubled quotes and line breaks inside quoted fields', () => {
        const { rows, delimiter } = parseCsv('id,text\r\n1,"a, b"\r\n2,"say ""hi""\r\nagain"\r\n');
        expect(delimiter).toBe(',');
        expect(rows).toEqual([['id', 'text'], ['1', 'a, b'], ['2', 'say "hi"\r\nagain']]);
    });

    it('drops a byte order mark, keeps blank lines and a trailing empty cell', () => {
        expect(parseCsv('﻿a,b\n\n1,').rows).toEqual([['a', 'b'], [''], ['1', '']]);
        expect(parseCsv('').rows).toEqual([]);
        expect(parseCsv('""').rows).toEqual([['']]);
    });

    it('keeps a stray quote in the middle of a field as text', () => {
        expect(parseCsv('a,5" screen\n').rows).toEqual([['a', '5" screen']]);
    });

    it('detects the separator, skipping ones inside quotes', () => {
        expect(detectDelimiter('a\tb\n1\t2')).toBe('\t');
        expect(detectDelimiter('a;b\n"1,5";2\n"2,5";3')).toBe(';');
        expect(detectDelimiter('a|b|c\n1|2|3')).toBe('|');
        expect(detectDelimiter('"x, y"\n"z, w"')).toBe(',');
        expect(parseCsv('a;b\n1;2', { delimiter: ',' }).rows).toEqual([['a;b'], ['1;2']]);
    });

    it('caps rows and columns', () => {
        expect(parseCsv('1\n2\n3\n4', { maxRows: 2 })).toMatchObject({ rows: [['1'], ['2']], truncated: true });
        expect(parseCsv('1\n2\n', { maxRows: 2 })).toMatchObject({ truncated: false });
        expect(parseCsv('a,b,c', { maxCols: 2 })).toMatchObject({ rows: [['a', 'b']], truncated: true });
    });

    it('names blank and repeated header cells and splits header from body', () => {
        expect(headerOf([['id', ' ', 'id', 'id']], true)).toEqual(['id', 'column_2', 'id_2', 'id_3']);
        expect(splitTable([['a'], ['1']], false)).toEqual({ header: ['column_1'], body: [['a'], ['1']] });
    });
});

describe('CSV writing', () => {
    it('prefixes formula cells and leaves numbers alone', () => {
        expect(['=1+1', '+A1', '-A1', '@SUM(1)', '\r=x'].map(escapeFormula)).toEqual(["'=1+1", "'+A1", "'-A1", "'@SUM(1)", "'\r=x"]);
        expect(['-12', '+4.5', '-.5', '2e3', 'hello', ''].map(escapeFormula)).toEqual(['-12', '+4.5', '-.5', '2e3', 'hello', '']);
    });

    it('quotes cells that need it for each separator', () => {
        expect(toCsv([['a', 'b,c'], ['"q"', 'x\ny']])).toBe('a,"b,c"\r\n"""q""","x\ny"');
        expect(toCsv([['a\tb', 'c,d']], { delimiter: '\t' })).toBe('"a\tb"\tc,d');
        expect(toCsv([['a|b', ' pad']], { delimiter: '|' })).toBe('"a|b"|" pad"');
        expect(toCsv([['=cmd()', null]], { escapeFormulas: false })).toBe('=cmd(),');
        expect(toCsv([['=cmd()']])).toBe("'=cmd()");
    });

    it('round-trips through the parser', () => {
        const rows = [['name', 'note'], ['Ann', 'line 1\nline 2'], ['Bo', 'has "quotes", commas']];
        expect(parseCsv(toCsv(rows)).rows).toEqual(rows);
    });
});

describe('table helpers', () => {
    it('reads numbers with thousands separators and rejects text', () => {
        expect([' 12 ', '-3.5', '1,234', '1e3', 'abc', '', '1,23'].map(toNumber)).toEqual([12, -3.5, 1234, 1000, null, null, null]);
    });

    it('turns CSV rows into objects or arrays, typed on request', () => {
        const rows = [['a', 'b', 'c'], ['1', 'TRUE', ''], ['007', 'x', '2.5']];
        expect(csvRowsToJson(rows)).toEqual([{ a: '1', b: 'TRUE', c: '' }, { a: '007', b: 'x', c: '2.5' }]);
        expect(csvRowsToJson(rows, { typed: true })).toEqual([{ a: 1, b: true, c: null }, { a: '007', b: 'x', c: 2.5 }]);
        expect(csvRowsToJson([['1', '2']], { hasHeader: false })).toEqual([{ column_1: '1', column_2: '2' }]);
        expect(csvRowsToJson(rows, { shape: 'arrays' })).toEqual(rows);
    });

    it('turns JSON into rows', () => {
        expect(jsonToRows([{ a: 1, b: { c: 2 } }, { a: 3, d: [1, 2], e: null }])).toEqual([['a', 'b.c', 'd', 'e'], ['1', '2', '', ''], ['3', '', '[1,2]', '']]);
        expect(jsonToRows([[1, 'x'], [2, 'y']])).toEqual([['1', 'x'], ['2', 'y']]);
        expect(jsonToRows([1, 'two'])).toEqual([['value'], ['1'], ['two']]);
        expect(jsonToRows({ data: [{ a: 1 }] })).toEqual([['a'], ['1']]);
        expect(jsonToRows({ a: 1, b: 2 })).toEqual([['a', 'b'], ['1', '2']]);
        expect(jsonToRows([])).toEqual([]);
        expect(() => jsonToRows(5)).toThrow('not_tabular');
    });

    it('cleans rows and counts what it removed', () => {
        const rows = [['h1', 'h2', 'h3'], [' a ', 'b', ''], ['', ' ', ''], ['a', 'b', ''], ['c', 'd', '']];
        expect(cleanRows(rows, { removeEmptyColumns: true })).toEqual({ rows: [['h1', 'h2'], ['a', 'b'], ['c', 'd']], removed: { empty: 1, duplicates: 1, columns: 1 } });
        expect(cleanRows([['a'], ['a']], { hasHeader: false }).rows).toEqual([['a']]);
        expect(cleanRows([[' a '], [' a ']], { trim: false, removeDuplicates: false, hasHeader: false }).rows).toEqual([[' a '], [' a ']]);
    });

    it('picks, splits and merges columns', () => {
        const rows = [['first', 'last', 'age'], ['Ana', 'Ruiz', '30'], ['Bo', '', '41']];
        expect(pickColumns(rows, [2, 0])).toEqual([['age', 'first'], ['30', 'Ana'], ['41', 'Bo']]);
        expect(mergeColumns(rows, [1, 0], ' ', { name: 'name' })).toEqual([['name', 'age'], ['Ana Ruiz', '30'], ['Bo', '41']]);
        expect(splitColumn([['full'], ['a-b'], ['c']], 0, '-')).toEqual([['full_1', 'full_2'], ['a', 'b'], ['c', '']]);
        expect(splitColumn([['a b', 'x']], 0, ' ', { hasHeader: false })).toEqual([['a', 'b', 'x']]);
        expect(splitColumn(rows, 0, '')).toBe(rows);
    });

    it('sorts by several columns with numbers as numbers and empty cells last', () => {
        const body = [['b', '10'], ['a', '9'], ['', '1'], ['a', '100'], ['b', '']];
        expect(sortRows(body, [{ column: 0, dir: 'asc' }, { column: 1, dir: 'desc' }])).toEqual([['a', '100'], ['a', '9'], ['b', '10'], ['b', ''], ['', '1']]);
        expect(sortRows(body, [{ column: 1, dir: 'desc' }]).map((row) => row[1])).toEqual(['100', '10', '9', '1', '']);
        expect(sortRows(body, [])).toEqual(body);
    });

    it('filters rows by all or any rule', () => {
        const body = [['Oslo', '5'], ['Pune', '12'], ['Paris', ''], ['Lima', '7']];
        expect(filterRows(body, [{ column: 0, op: 'starts', value: 'p' }])).toEqual([['Pune', '12'], ['Paris', '']]);
        expect(filterRows(body, [{ column: 1, op: 'gte', value: '7' }, { column: 0, op: 'contains', value: 'i' }])).toEqual([['Lima', '7']]);
        expect(filterRows(body, [{ column: 1, op: 'empty' }, { column: 1, op: 'gt', value: 10 }], 'any')).toEqual([['Pune', '12'], ['Paris', '']]);
        expect(filterRows(body, [{ column: 0, op: 'not_equals', value: 'OSLO' }]).length).toBe(3);
        expect(filterRows(body, [{ column: 1, op: 'lt', value: 'abc' }])).toEqual([]);
    });

    it('works out column stats', () => {
        const [num, text, mixed] = columnStats(['n', 't', 'm'], [['2', 'a', '1'], ['4', 'b', 'x'], ['9', 'a', '']]);
        expect(num).toMatchObject({ numeric: true, count: 3, sum: 15, mean: 5, median: 4, min: 2, max: 9, stdDev: 3.605551 });
        expect(text).toMatchObject({ numeric: false, unique: 2, mean: null });
        expect(mixed).toMatchObject({ numeric: false, count: 2, empty: 1 });
        expect(columnStats(['x'], [['5']])[0]).toMatchObject({ stdDev: 0, median: 5 });
    });

    it('writes SQL with quoting, types, batches and missing values', () => {
        const rows = [['id', 'name', 'price'], ['1', "O'Neil", '2.5'], ['2', '', '3']];
        expect(toSql(rows, { table: 'items' })).toBe(`INSERT INTO "items" ("id", "name", "price") VALUES\n  (1, 'O''Neil', 2.5),\n  (2, NULL, 3);`);
        expect(toSql(rows, { table: 'it`s', dialect: 'mysql', batch: 1, createTable: true, emptyAsNull: false })).toBe([
            'CREATE TABLE `it``s` (\n  `id` INTEGER,\n  `name` TEXT,\n  `price` NUMERIC\n);',
            "INSERT INTO `it``s` (`id`, `name`, `price`) VALUES\n  (1, 'O''Neil', 2.5);",
            "INSERT INTO `it``s` (`id`, `name`, `price`) VALUES\n  (2, '', 3);",
        ].join('\n\n'));
        expect(sqlString('a\\b', 'mysql')).toBe("'a\\\\b'");
        expect(sqlString('a\\b')).toBe("'a\\b'");
        expect(quoteIdentifier('x"y')).toBe('"x""y"');
        expect(toSql([['only header']])).toBe('');
    });
});

describe('JSON tree helpers', () => {
    it('builds paths for plain keys, odd keys and indexes', () => {
        expect(childPath('$', 'name', false)).toBe('$.name');
        expect(childPath('$', 'first name', false)).toBe('$["first name"]');
        expect(childPath('$.list', '3', true)).toBe('$.list[3]');
        expect(entriesOf([5])).toEqual([{ key: '0', value: 5, isIndex: true }]);
    });

    it('finds keys and values and the branches to open', () => {
        const doc = { users: [{ name: 'Ada' }, { name: 'Linus', role: 'admin' }], meta: { admin: true } };
        const { matches, open } = searchJson(doc, 'ADMIN');
        expect([...matches].sort()).toEqual(['$.meta.admin', '$.users[1].role']);
        expect(open.has('$.users[1]')).toBe(true);
        expect(open.has('$.users')).toBe(true);
        expect(searchJson(doc, '').matches.size).toBe(0);
        expect(searchJson({ a: 'x', b: 'x', c: 'x' }, 'x', { limit: 2 })).toMatchObject({ capped: true });
    });

    it('locates a syntax error', () => {
        expect(jsonError('{"a": 1}')).toBeNull();
        const problem = jsonError('{\n  "a": 1,\n  oops\n}');
        expect(problem.message).toBeTruthy();
        if (problem.line !== null) expect(problem.line).toBeGreaterThan(1);
    });
});

describe('chart helpers', () => {
    const body = [['north', '10'], ['south', '5'], ['north', '20'], ['east', 'n/a'], ['', '3']];

    it('combines rows by label', () => {
        expect(aggregate(body, 0, 1, 'sum').points).toEqual([{ label: 'north', value: 30 }, { label: 'south', value: 5 }]);
        expect(aggregate(body, 0, 1, 'avg').points[0]).toEqual({ label: 'north', value: 15 });
        expect(aggregate(body, 0, 1, 'count').points).toEqual([{ label: 'north', value: 2 }, { label: 'south', value: 1 }, { label: 'east', value: 1 }]);
        const many = Array.from({ length: MAX_GROUPS + 5 }, (_, i) => [`g${i}`, '1']);
        expect(aggregate(many, 0, 1)).toMatchObject({ capped: true });
        expect(aggregate(many, 0, 1).points).toHaveLength(MAX_GROUPS);
    });

    it('lays out bars, lines and pie slices inside the plot', () => {
        expect([0, 7, 12, 90, 0.3].map(niceMax)).toEqual([1, 10, 20, 100, 0.5]);
        const points = [{ label: 'a', value: 5 }, { label: 'b', value: -5 }];
        const bars = barLayout(points, { width: 400, height: 300, pad: 40 });
        expect(bars.bars[0].y + bars.bars[0].height).toBeCloseTo(bars.zero);
        expect(bars.bars[1].y).toBeCloseTo(bars.zero);
        const line = lineLayout(points, { width: 400, height: 300, pad: 40 });
        expect(line.path.startsWith('M40.00,')).toBe(true);
        const slices = pieLayout([{ label: 'a', value: 1 }, { label: 'b', value: 3 }, { label: 'c', value: -1 }], { cx: 100, cy: 100, r: 50 });
        expect(slices.map((slice) => slice.share)).toEqual([0.25, 0.75]);
        expect(slices[1].path).toContain(' 0 1 1 ');
        expect(pieLayout([{ label: 'a', value: 2 }], { cx: 0, cy: 0, r: 10 })[0].path.match(/A/g)).toHaveLength(2);
        expect(pieLayout([{ label: 'a', value: 0 }], { cx: 0, cy: 0, r: 10 })).toEqual([]);
        expect([12345, 2500000, 3.14159, -7].map(formatValue)).toEqual(['12.3K', '2.5M', '3.14', '-7']);
    });
});

describe('mock data', () => {
    it('makes the same rows for the same seed, within the limits', () => {
        const fields = FIELD_TYPES.map((type) => ({ type, name: type, min: '1', max: '3' }));
        const a = mockRows(fields, 20, 42);
        expect(a).toEqual(mockRows(fields, 20, 42));
        expect(a.names).toEqual(FIELD_TYPES);
        expect(a.records).toHaveLength(20);
        const at = (type) => a.records.map((row) => row[FIELD_TYPES.indexOf(type)]);
        expect(at('id')[19]).toBe(20);
        at('email').forEach((value) => expect(value).toMatch(/^[a-z]+\.[a-z]+\d+@example\.(com|org|net)$/));
        at('date').forEach((value) => expect(value).toMatch(/^20(2[0-6])-\d\d-\d\d$/));
        at('integer').forEach((value) => expect([1, 2, 3]).toContain(value));
        at('decimal').forEach((value) => expect(value).toBeGreaterThanOrEqual(1));
        at('unique_id').forEach((value) => expect(value).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
        at('yes_no').forEach((value) => expect(typeof value).toBe('boolean'));
        expect(mockRows([{ type: 'word' }], MAX_MOCK_ROWS + 50, 1).records).toHaveLength(MAX_MOCK_ROWS);
        expect(mockRows([{ type: 'word' }, { type: 'nope' }], 2, 1).names).toEqual(['word_1']);
        const rand = seededRandom(7);
        expect(rand()).toBeGreaterThanOrEqual(0);
    });
});

describe('io helpers', () => {
    it('names files and delimiters', () => {
        expect(baseName('sales.2024.csv')).toBe('sales.2024');
        expect(baseName('')).toBe('data');
        expect(delimiterInfo('\t')).toMatchObject({ ext: 'tsv' });
        expect(delimiterInfo('?')).toMatchObject({ value: ',' });
    });
});

describe('Data Tools app', () => {
    it('lists the eleven tools, each with strings in en.js and a component that loads', async () => {
        const { default: App } = await import('@/views/Marketplace/ToolApps/DataTools/DataToolsApp.vue');
        const wrapper = mount(App, { global });
        const shell = wrapper.findComponent({ name: 'ToolAppShell' });
        const tools = shell.props('tools');
        expect(tools.map((tool) => tool.id)).toEqual(['csv-viewer', 'json-viewer', 'csv-json', 'delimiter', 'csv-sql', 'csv-cleaner', 'columns', 'sort-filter', 'stats', 'chart', 'mock-data']);
        const categories = shell.props('categories').map((cat) => cat.key);
        for (const tool of tools) {
            expect(categories).toContain(tool.category);
            expect(en.DataTools[tool.name.split('.')[1]]).toBeTruthy();
            expect(en.DataTools[tool.desc.split('.')[1]]).toBeTruthy();
            expect((await tool.component()).default).toBeTruthy();
        }
    }, 60000);
});

async function typeInput(wrapper, text) {
    await wrapper.find('[data-test="data-input"]').setValue(text);
    await flushPromises();
}

describe('Data Tools components', () => {
    it('CSV to JSON converts pasted CSV and hands the file over on download', async () => {
        const { default: Tool } = await import('@/views/Marketplace/ToolApps/DataTools/tools/CsvJsonTool.vue');
        const wrapper = mount(Tool, { global });
        await typeInput(wrapper, 'name,age\nAda,36\n');
        expect(JSON.parse(wrapper.find('[data-test="tool-output"]').element.value)).toEqual([{ name: 'Ada', age: '36' }]);
        await wrapper.find('[data-test="tool-download"]').trigger('click');
        expect(wrapper.emitted('done')[0][0]).toMatchObject({ filename: 'data.json', type: 'application/json' });
    });

    it('JSON to CSV escapes formulas by default and reports bad JSON', async () => {
        const { default: Tool } = await import('@/views/Marketplace/ToolApps/DataTools/tools/CsvJsonTool.vue');
        const wrapper = mount(Tool, { global });
        await wrapper.find('[data-test="csv-json-to-csv"]').trigger('click');
        await typeInput(wrapper, '[{"a":"=1+2"}]');
        expect(wrapper.find('[data-test="tool-output"]').element.value.replace(/\r/g, '')).toBe("a\n'=1+2");
        await typeInput(wrapper, '{"a":');
        expect(wrapper.find('[data-test="csv-json-error"]').exists()).toBe(true);
        await typeInput(wrapper, '"text"');
        expect(wrapper.find('[data-test="csv-json-error"]').text()).toContain('DataTools.json_not_tabular');
    });

    it('CSV viewer filters rows and sorts on a header click', async () => {
        const { default: Tool } = await import('@/views/Marketplace/ToolApps/DataTools/tools/CsvViewerTool.vue');
        const wrapper = mount(Tool, { global });
        await typeInput(wrapper, 'city,n\nOslo,3\nPune,12\nLima,7');
        const cells = () => wrapper.findAll('[data-test="data-table"] tbody tr').map((tr) => tr.find('td').text());
        expect(cells()).toEqual(['Oslo', 'Pune', 'Lima']);
        await wrapper.find('[data-test="data-sort-1"]').trigger('click');
        expect(cells()).toEqual(['Oslo', 'Lima', 'Pune']);
        await wrapper.find('[data-test="csv-viewer-filter"]').setValue('l');
        expect(cells()).toEqual(['Oslo', 'Lima']);
    });

    it('cleaner reports what it removed', async () => {
        const { default: Tool } = await import('@/views/Marketplace/ToolApps/DataTools/tools/CleanerTool.vue');
        const wrapper = mount(Tool, { global });
        await typeInput(wrapper, 'a,b\n1,2\n,\n1,2\n');
        expect(wrapper.find('[data-test="clean-summary"]').text()).toContain('"empty":1');
        expect(wrapper.find('[data-test="clean-summary"]').text()).toContain('"duplicates":1');
        await wrapper.find('[data-test="tool-download"]').trigger('click');
        expect(wrapper.emitted('done')[0][0]).toMatchObject({ data: 'a,b\r\n1,2', filename: 'data-clean.csv' });
    });

    it('JSON viewer shows a tree and an error for broken JSON', async () => {
        const { default: Tool } = await import('@/views/Marketplace/ToolApps/DataTools/tools/JsonViewerTool.vue');
        const wrapper = mount(Tool, { global });
        await typeInput(wrapper, '{"a":{"b":[1,2]}}');
        expect(wrapper.find('[data-test="json-tree"]').text()).toContain('a');
        await typeInput(wrapper, '{"a":');
        expect(wrapper.find('[data-test="json-error"]').exists()).toBe(true);
    });

    it('mock data downloads the rows it shows', async () => {
        const { default: Tool } = await import('@/views/Marketplace/ToolApps/DataTools/tools/MockDataTool.vue');
        const wrapper = mount(Tool, { global });
        await wrapper.find('[data-test="mock-count"]').setValue(3);
        await wrapper.find('[data-test="tool-download"]').trigger('click');
        const done = wrapper.emitted('done')[0][0];
        expect(done).toMatchObject({ filename: 'mock-data.csv', type: 'text/csv' });
        expect(done.data.split('\r\n')).toHaveLength(4);
    });
});

describe('Data Tools components on a sample file', () => {
    const SAMPLE = 'region;sales;rep\nNorth;10;Ann\nSouth;5;Bo\nNorth;20;Cy\n';
    const load = async (file) => mount((await import(`@/views/Marketplace/ToolApps/DataTools/tools/${file}.vue`)).default, { global });

    it('delimiter converter writes tab separated output', async () => {
        const wrapper = await load('DelimiterTool');
        await typeInput(wrapper, SAMPLE);
        await wrapper.find('[data-test="tool-download"]').trigger('click');
        expect(wrapper.emitted('done')[0][0]).toMatchObject({ data: 'region\tsales\trep\r\nNorth\t10\tAnn\r\nSouth\t5\tBo\r\nNorth\t20\tCy', filename: 'data.tsv' });
    });

    it('sort and filter keeps matching rows in order', async () => {
        const wrapper = await load('SortFilterTool');
        await typeInput(wrapper, SAMPLE);
        await wrapper.find('[data-test="filter-add"]').trigger('click');
        await wrapper.find('[data-test="filter-rule"] input').setValue('north');
        await wrapper.find('[data-test="sort-add"]').trigger('click');
        const [column, dir] = wrapper.findAll('[data-test="sort-rule"] select');
        await column.setValue(1);
        await dir.setValue('desc');
        await wrapper.find('[data-test="tool-download"]').trigger('click');
        expect(wrapper.emitted('done')[0][0].data).toBe('region,sales,rep\r\nNorth,20,Cy\r\nNorth,10,Ann');
    });

    it('quick stats summarises each column', async () => {
        const wrapper = await load('StatsTool');
        await typeInput(wrapper, SAMPLE);
        const rows = wrapper.findAll('[data-test="data-table"] tbody tr').map((tr) => tr.findAll('td').map((td) => td.text()));
        expect(rows[1].slice(0, 7)).toEqual(['sales', 'DataTools.type_number', '3', '0', '3', '35', '11.666667']);
    });

    it('quick chart draws a bar for each label', async () => {
        const wrapper = await load('ChartTool');
        await typeInput(wrapper, SAMPLE);
        expect(wrapper.findAll('[data-test="chart-svg"] rect').length).toBe(3);
        await wrapper.find('[data-test="chart-type"]').setValue('pie');
        expect(wrapper.findAll('[data-test="chart-svg"] path').length).toBe(2);
    });

    it('CSV to SQL writes INSERT statements', async () => {
        const wrapper = await load('CsvSqlTool');
        await typeInput(wrapper, SAMPLE);
        await wrapper.find('[data-test="sql-table"]').setValue('sales');
        expect(wrapper.find('[data-test="tool-output"]').element.value).toContain(`INSERT INTO "sales" ("region", "sales", "rep") VALUES`);
    });

    it('columns tool merges two columns', async () => {
        const wrapper = await load('ColumnsTool');
        await typeInput(wrapper, SAMPLE);
        const boxes = wrapper.findAll('.dtk-merge input');
        await boxes[0].setValue(true);
        await boxes[2].setValue(true);
        await wrapper.find('[data-test="columns-merge"]').trigger('click');
        await wrapper.find('[data-test="tool-download"]').trigger('click');
        expect(wrapper.emitted('done')[0][0].data.split('\r\n')[1]).toBe('North Ann,10');
    });
});
