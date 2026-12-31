/* A doc as an agent reads it over MCP. */
const { blocksToMarkdown } = require('../Modules/Pages/helpers/blocksToMarkdown');
const { cleanBlocks } = require('../Modules/Tasks/helpers/cleanRichText');

const one = (type, data) => blocksToMarkdown([{ type, data }]);
const paragraph = (text) => one('paragraph', { text });

describe('doc blocks to Markdown', () => {
    test('headings, paragraphs and dividers', () => {
        expect(blocksToMarkdown([
            { type: 'header', data: { text: 'Plan &amp; scope', level: 1 } },
            { type: 'paragraph', data: { text: 'One<br>two' } },
            { type: 'delimiter', data: {} },
            { type: 'header', data: { text: 'No level' } },
        ])).toBe('# Plan & scope\n\nOne\ntwo\n\n---\n\n## No level');
    });

    test('formatting keeps its marks, with the spaces outside them', () => {
        expect(paragraph('<b>Now </b>and <i>then</i>, <strong><em>both</em></strong>, <s>old</s>')).toBe('**Now** and *then*, ***both***, ~~old~~');
        expect(paragraph('<b> </b>x<b></b>')).toBe('x');
        expect(paragraph('a &lt; b &amp;&amp; c&nbsp;&#39;d&#39; &amp;lt;')).toBe('a < b && c \'d\' &lt;');
        expect(paragraph('10<sup class="x">3</sup> kg of H<sub>2</sub>O')).toBe('10<sup>3</sup> kg of H<sub>2</sub>O');
    });

    test('a long run of spaces in formatted text does not hold up the server', () => {
        const spaces = ' '.repeat(80000);
        const blocks = cleanBlocks([{ type: 'paragraph', data: { text: `<b> x${spaces}y </b>` } }], 'doc');
        const started = Date.now();
        expect(blocksToMarkdown(blocks)).toBe(`**x${spaces}y**`);
        expect(Date.now() - started).toBeLessThan(1000);
    });

    test('inline code that holds a backtick gets a longer fence', () => {
        expect(paragraph('<code class="inline-code">npm ci</code> <code>a`b</code>')).toBe('`npm ci` `` a`b ``');
        expect(one('code', { code: '` '.repeat(200000) })).toMatch(/^```\n` ` /);
    });

    test('inline code holds its words alone', () => {
        expect(paragraph('<code><b>npm</b> <a href="https://example.test">ci</a></code> <b><code>x</code></b>')).toBe('`npm ci` **`x`**');
    });

    test('links keep their address; a bare address stays bare', () => {
        expect(paragraph('<a href="https://example.test/?a=1&amp;b=2" target="_blank">the <b>spec</b></a>')).toBe('[the **spec**](https://example.test/?a=1&b=2)');
        expect(paragraph('<a href="https://example.test/a">https://example.test/a</a>')).toBe('https://example.test/a');
        expect(paragraph('<a href="https://example.test/a (b)">x</a> <a>y [1]</a>')).toBe('[x](<https://example.test/a (b)>) y [1]');
        expect(paragraph('<a href="https://example.test/?q=(&lt;b&gt;">x</a>')).toBe('[x](<https://example.test/?q=(%3Cb%3E>)');
        expect(paragraph('<a href="https://example.test">see [1] or <code>a[0]</code></a>')).toBe('[see \\[1\\] or `a[0]`](https://example.test)');
        expect(paragraph('<a href="https://example.test/?a[0]=1">https://example.test/?a[0]=1</a>')).toBe('https://example.test/?a[0]=1');
    });

    test('tags left open or closed twice lose no words', () => {
        expect(paragraph('<b>a <i>b</b> c</i> d</a> e')).toBe('**a *b*** c d e');
        expect(paragraph('<a href="https://example.test">open')).toBe('[open](https://example.test)');
    });

    test('mentions read as their name and a task token stays whole', () => {
        const token = '{{task:6f0000000000000000000a01|WEB-4}}';
        expect(paragraph(`<span class="mention" data-mention="user" data-id="u1">@Pat</span> see ${token}`)).toBe(`@Pat see ${token}`);
        expect(one('task', { taskId: '6f0000000000000000000a01', taskKey: 'WEB-4', title: 'Fix it' })).toBe(`${token} Fix it`);
    });

    test('lists keep their nesting, their numbers and their lines', () => {
        expect(one('list', { style: 'ordered', items: [{ content: 'one<br>more', items: [{ content: 'in', items: [{ content: 'deep', items: [] }] }] }, 'two'] }))
            .toBe('1. one\n   more\n   1. in\n      1. deep\n2. two');
        expect(one('list', { style: 'unordered', items: [{ content: 'a', items: [{ content: '<b>b</b>', items: [] }] }] })).toBe('- a\n  - **b**');
        expect(one('checklist', { items: [{ text: 'done', checked: true }, { text: 'left' }] })).toBe('- [x] done\n- [ ] left');
    });

    test('a table keeps its columns, whatever its cells hold', () => {
        expect(one('table', { withHeadings: true, content: [['Item', 'Count'], ['a | b<br>c'], ['<b>d</b>', '2']] }))
            .toBe('| Item | Count |\n| --- | --- |\n| a \\| b<br>c |\n| **d** | 2 |');
        expect(one('table', { withHeadings: true, content: [['Item'], ['a', 'b']] })).toBe('| Item |  |\n| --- | --- |\n| a | b |');
        expect(one('table', { content: [['x', 'y']] })).toBe('|  |  |\n| --- | --- |\n| x | y |');
        expect(one('table', { content: [] })).toBe('');
    });

    test('one wide row does not widen every row of a table', () => {
        const content = [Array(5000).fill('a'), ...Array.from({ length: 5000 }, () => ['b'])];
        expect(one('table', { content }).length).toBeLessThan(100000);
    });

    test('code, quotes and callouts', () => {
        expect(one('code', { code: 'let x = 1 < 2;\n```\n' })).toBe('````\nlet x = 1 < 2;\n```\n\n````');
        expect(one('quote', { text: 'a<br><br>b' })).toBe('> a\n>\n> b');
        expect(one('callout', { text: 'Mind <b>it</b>', tone: 'warn' })).toBe('> [!WARNING]\n> Mind **it**');
        expect(one('callout', { text: 'x', tone: 'odd' })).toBe('> [!NOTE]\n> x');
    });

    test('pictures, embeds and task lists say what they are', () => {
        expect(one('image', { key: 'pages/1/i.png', caption: 'Chart' })).toBe('[Image: Chart]');
        expect(one('image', { key: 'pages/1/i.png' })).toBe('[Image]');
        expect(one('embed', { source: 'https://example.test/v' })).toBe('[https://example.test/v](https://example.test/v)');
        expect(one('embed', { source: 'https://example.test/a b(c', caption: '<b>Demo</b> [2]' })).toBe('[**Demo** \\[2\\]](<https://example.test/a b(c>)');
        expect(one('taskList', { projectId: 'p1', projectName: 'Web', statusType: 'all' })).toBe('Task list: Web (all)');
    });

    test('a picture on the web is a link, so an app that draws the answer does not load it', () => {
        expect(one('image', { url: 'https://example.test/i.png', caption: 'Chart' })).toBe('[Image: Chart](https://example.test/i.png)');
        expect(one('image', { url: 'https://example.test/a b(c.png', caption: ' 5 <a and b> 3 [x] ' })).toBe('[Image: 5 <a and b> 3 \\[x\\]](<https://example.test/a b(c.png>)');
    });

    test('a picture kept inside the doc is named, not spelled out', () => {
        expect(one('image', { url: `data:image/png;base64,${'A'.repeat(60000)}`, caption: 'Shot' })).toBe('[Image: Shot]');
    });

    test('empty blocks leave nothing behind', () => {
        expect(blocksToMarkdown([
            { type: 'header', data: { text: '&nbsp;', level: 2 } },
            { type: 'quote', data: { text: '' } },
            { type: 'callout', data: { text: '<br>', tone: 'warn' } },
            { type: 'code', data: { code: ' \n' } },
            { type: 'list', data: { items: [{ content: '', items: [] }] } },
            { type: 'checklist', data: { items: [{ text: '', checked: false }] } },
            { type: 'table', data: { withHeadings: true, content: [['', ''], ['', '']] } },
            { type: 'image', data: { url: '', key: '', caption: '' } },
        ])).toBe('');
        expect(one('list', { style: 'ordered', items: ['a', '', { content: '', items: ['b'] }] })).toBe('1. a\n3. 1. b');
    });

    test('what is not a block is passed over', () => {
        expect(blocksToMarkdown([null, 'x', {}, { type: 'task' }, { type: 'embed', data: {} }, { type: 'odd', data: { text: 'kept' } }])).toBe('kept');
        expect(blocksToMarkdown(undefined)).toBe('');
    });
});
