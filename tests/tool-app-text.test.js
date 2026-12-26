jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const toolApps = require('../Modules/Mcp/toolApps');
const textApp = require('../Modules/Mcp/toolApps/text');
const registry = require('../Modules/Agents/registry');
const { scopeForTool } = require('../Modules/Mcp/scopes');
const transform = require('../Modules/Plugins/helpers/toolApps/text/transform');
const { compare, LIMITS } = require('../Modules/Plugins/helpers/toolApps/text/diff');
const { markdownToHtml } = require('../Modules/Plugins/helpers/toolApps/text/markdown');

const C = '6f0000000000000000000c02';
const ctx = { companyId: C };
const NAMES = ['text.stats', 'text.case', 'text.lines', 'text.diff', 'text.markdown_html', 'text.extract'];
const tool = (name) => toolApps.TOOLS.find((entry) => entry.name === name);
const on = () => MongoDbCrudOpration.mockResolvedValue({ pluginId: 'alianhub-text-tools', status: 'active', config: {} });

beforeEach(() => {
    jest.clearAllMocks();
    on();
});

describe('text agent tools: registration', () => {
    it('ships the six tools, each with a docs:read scope and an agent action', () => {
        expect(textApp.TOOLS.map((entry) => entry.name)).toEqual(NAMES);
        NAMES.forEach((name) => {
            expect(scopeForTool(name)).toBe('docs:read');
            expect(registry.has(name)).toBe(true);
            expect(tool(name)).toBeDefined();
        });
    });
});

describe('text agent tools: the gate', () => {
    it.each(NAMES)('%s is refused while Text Tools is not installed', async (name) => {
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        await expect(tool(name).run(ctx, { text: 'a', to: 'upper', operations: ['trim'], a: 'a', b: 'b', markdown: 'a' })).rejects.toMatchObject({ code: -32004 });
    });

    it('is refused while the app is inactive or its agent setting is off', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-text-tools', status: 'inactive', config: {} });
        await expect(tool('text.stats').run(ctx, { text: 'a' })).rejects.toMatchObject({ code: -32004 });
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-text-tools', status: 'active', config: { MCP_TOOLS_TEXT: false } });
        await expect(tool('text.stats').run(ctx, { text: 'a' })).rejects.toThrow(/turned off for agents/);
    });
});

describe('text agent tools: happy paths', () => {
    it('counts a text', async () => {
        await expect(tool('text.stats').run(ctx, { text: 'One two. Three four five!\n\nSix.' })).resolves.toMatchObject({
            words: 6, sentences: 3, paragraphs: 2, lines: 3, readingMinutes: 1,
        });
    });

    it('converts case', async () => {
        const run = (to, text = 'hello big World') => tool('text.case').run(ctx, { text, to }).then((out) => out.result);
        await expect(run('camel')).resolves.toBe('helloBigWorld');
        await expect(run('snake', 'someXMLValue here')).resolves.toBe('some_xml_value_here');
        await expect(run('title', 'the lord of the rings')).resolves.toBe('The Lord of the Rings');
        await expect(run('constant')).resolves.toBe('HELLO_BIG_WORLD');
    });

    it('runs line operations in order', async () => {
        await expect(tool('text.lines').run(ctx, { text: 'b\nA\na\n\n c ', operations: ['trim', 'remove_empty', 'dedupe', 'sort_asc', 'number'] }))
            .resolves.toEqual({ result: '1. A\n2. b\n3. c', lines: 3 });
        await expect(tool('text.lines').run(ctx, { text: 'item 10\nitem 2', operations: ['sort_natural'] })).resolves.toMatchObject({ result: 'item 2\nitem 10' });
        await expect(tool('text.lines').run(ctx, { text: 'a\nA', operations: ['dedupe'], caseSensitive: true })).resolves.toMatchObject({ lines: 2 });
    });

    it('compares two texts with context', async () => {
        const out = await tool('text.diff').run(ctx, { a: 'a\nb\nc\nd\ne\nf\ng', b: 'a\nb\nC\nd\ne\nf\ng\nh', context: 1 });
        expect(out).toMatchObject({ identical: false, added: 2, removed: 1, unchanged: 6, truncated: false });
        expect(out.diff).toBe('  b\n- c\n+ C\n  d\n@@\n  g\n+ h');
        await expect(tool('text.diff').run(ctx, { a: 'Same\r\n', b: 'same', ignoreCase: true })).resolves.toMatchObject({ identical: true, diff: '' });
    });

    it('renders Markdown to HTML without raw scripts or unsafe links', async () => {
        const { html } = await tool('text.markdown_html').run(ctx, {
            markdown: '# Title\n\n**bold** [ok](https://example.com) [bad](javascript:alert(1))\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>',
        });
        expect(html).toContain('<h1>Title</h1>');
        expect(html).toContain('<strong>bold</strong>');
        expect(html).toContain('<a href="https://example.com">ok</a>');
        expect(html).not.toMatch(/<script|<img|javascript:alert\(1\)"|onerror="/i);
    });

    it('extracts each kind', async () => {
        const out = await tool('text.extract').run(ctx, { text: 'Write to ana@example.org or ana@example.org. See https://example.com/a(b). #launch @sam +1 (555) 123-4567 on 2024-12-18, 3.5 and 1,000' });
        expect(out).toEqual({
            emails: ['ana@example.org'],
            urls: ['https://example.com/a(b)'],
            numbers: expect.arrayContaining(['3.5', '1,000']),
            hashtags: ['#launch'],
            mentions: ['@sam'],
            phones: ['+1 (555) 123-4567'],
        });
        await expect(tool('text.extract').run(ctx, { text: 'x@y.co x@y.co', kinds: ['emails'], unique: false })).resolves.toEqual({ emails: ['x@y.co', 'x@y.co'] });
    });
});

describe('text agent tools: bad input', () => {
    it('refuses missing or oversized text', async () => {
        await expect(tool('text.stats').run(ctx, {})).rejects.toThrow(/No text provided/);
        await expect(tool('text.stats').run(ctx, { text: 42 })).rejects.toThrow(/No text provided/);
        await expect(tool('text.stats').run(ctx, { text: 'x'.repeat(1024 * 1024 + 1) })).rejects.toThrow(/over the 1048576 limit/);
        await expect(tool('text.markdown_html').run(ctx, {})).rejects.toThrow(/No markdown provided/);
    });

    it('refuses unknown cases, operations and kinds', async () => {
        await expect(tool('text.case').run(ctx, { text: 'a', to: 'shouting' })).rejects.toThrow(/Unknown case/);
        await expect(tool('text.lines').run(ctx, { text: 'a', operations: ['explode'] })).rejects.toThrow(/Unknown operations: explode/);
        await expect(tool('text.lines').run(ctx, { text: 'a', operations: [] })).rejects.toThrow(/at least one operation/);
        await expect(tool('text.lines').run(ctx, { text: 'a', operations: Array(21).fill('trim') })).rejects.toThrow(/at most 20/);
        await expect(tool('text.extract').run(ctx, { text: 'a', kinds: ['secrets'] })).rejects.toThrow(/Unknown kinds: secrets/);
    });

    it('bounds the diff by size and by how different the texts are', async () => {
        await expect(tool('text.diff').run(ctx, { a: 'x', b: undefined })).rejects.toThrow(/No text "b" provided/);
        await expect(tool('text.diff').run(ctx, { a: 'x'.repeat(LIMITS.chars + 1), b: 'y' })).rejects.toThrow(/over the 200000 limit/);
        await expect(tool('text.diff').run(ctx, { a: 'x\n'.repeat(LIMITS.lines + 1), b: 'y' })).rejects.toThrow(/more than 20000 lines/);
        const started = Date.now();
        const a = Array.from({ length: 15000 }, (_, i) => `left ${i}`).join('\n');
        const b = Array.from({ length: 15000 }, (_, i) => `right ${i}`).join('\n');
        await expect(tool('text.diff').run(ctx, { a, b })).rejects.toThrow(/differ too much/);
        expect(Date.now() - started).toBeLessThan(LIMITS.timeoutMs + 3000);
    });
});

/* Each of these held the server for minutes when the cost grew with the square of the length. */
describe('text agent tools: a full megabyte that is hard to scan', () => {
    const MEGABYTE = 1000000;
    const fill = (piece) => piece.repeat(Math.floor(MEGABYTE / piece.length));

    it.each(['a', 'a.', 'http://)', '1,111,'])('extracts from a run of %j', async (piece) => {
        await expect(tool('text.extract').run(ctx, { text: fill(piece) })).resolves.toBeDefined();
    });

    it.each([['title', 'a.'], ['title', 'a\t'], ['sentence', '\n'], ['sentence', ' ']])('puts a text in %s case made of %j', async (to, piece) => {
        await expect(tool('text.case').run(ctx, { text: fill(piece), to })).resolves.toBeDefined();
    });

    it('renders Markdown made of one unbroken run of links', async () => {
        await expect(tool('text.markdown_html').run(ctx, { markdown: fill('https://a.') })).resolves.toBeDefined();
    });
});

describe('text helpers', () => {
    it('starts titles and sentences where a text, a line or a sentence starts', () => {
        expect(transform.convertCase('  the end. of it:\n  the rest', 'title')).toBe('  the End. Of It:\n  The Rest');
        expect(transform.convertCase('  one.two. three?\n\tfour "five', 'sentence')).toBe('  One.two. Three?\n\tFour "five');
    });

    it('keeps brackets that belong to an address and drops the ones around it', () => {
        expect(transform.extract('(see https://a.com/x(1)), then "https://b.com".', ['urls']).urls).toEqual(['https://a.com/x(1)', 'https://b.com']);
        expect(transform.extract('1,234,567 and 12,3', ['numbers']).numbers).toEqual(['1,234,567', '12', '3']);
    });

    it('caps the diff output and marks it truncated', () => {
        const a = Array.from({ length: 3000 }, (_, i) => `line ${i}`).join('\n');
        const b = Array.from({ length: 3000 }, (_, i) => (i % 2 ? `line ${i}` : `edit ${i}`)).join('\n');
        expect(() => compare(a, b)).toThrow(/differ too much/);
        const c = Array.from({ length: 3000 }, (_, i) => (i % 3 === 0 && i < 2400 ? `edit ${i}` : `line ${i}`)).join('\n');
        const out = compare(a, c, { context: 0 });
        expect(out.truncated).toBe(true);
        expect(out.diff.split('\n')).toHaveLength(LIMITS.outputLines);
    });

    it('splits words across camelCase, acronyms and punctuation', () => {
        expect(transform.splitWords('parseHTTPResponse_v2-final')).toEqual(['parse', 'HTTP', 'Response', 'v2', 'final']);
    });

    it('keeps sanitizing HTML that markdown-it would let through as a link', () => {
        expect(markdownToHtml('[x](data:text/html;base64,PHNjcmlwdD4=)')).not.toContain('href="data:');
        expect(markdownToHtml('```js\nconst a = 1;\n```')).toContain('<code class="language-js">');
    });
});
