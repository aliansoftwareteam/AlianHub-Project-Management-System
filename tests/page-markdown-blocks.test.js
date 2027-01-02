/* What a doc keeps when it is written from Markdown: by an agent over MCP, by the doc AI, or as a drafted doc. */
const { markdownToBlocks } = require('../Modules/Pages/helpers/markdownBlocks');
const { blocksToHtml } = require('../Modules/Pages/helpers/pageContent');
const { cleanBlocks } = require('../Modules/Tasks/helpers/cleanRichText');

const only = (markdown) => {
    const blocks = markdownToBlocks(markdown);
    expect(blocks).toHaveLength(1);
    return blocks[0];
};

describe('Markdown to doc blocks', () => {
    test('formatting inside a line is written the way the editor writes it', () => {
        expect(only('Ship **it** _now_ with `npm ci`\nand wait').data.text)
            .toBe('Ship <b>it</b> <i>now</i> with <code class="inline-code">npm ci</code><br>and wait');
        expect(only('## The **big** plan')).toEqual({ type: 'header', data: { text: 'The <b>big</b> plan', level: 2 } });
    });

    test('struck words keep their marks, which the editor would otherwise drop', () => {
        expect(only('do ~~not~~ ship').data.text).toBe('do ~~not~~ ship');
    });

    test('a heading deeper than the editor offers becomes its deepest', () => {
        expect(markdownToBlocks('### a\n\n#### b\n\n###### c').map((block) => block.data.level)).toEqual([3, 3, 3]);
    });

    test('links and bare addresses are links, file names are not', () => {
        expect(only('See [the spec](https://example.test/a_b) or https://example.test/c.').data.text)
            .toBe('See <a href="https://example.test/a_b">the spec</a> or <a href="https://example.test/c">https://example.test/c</a>.');
        expect(only('Edit readme.md and node.js').data.text).toBe('Edit readme.md and node.js');
    });

    test('a link by reference is a link, and a line that only looks like its address stays', () => {
        expect(markdownToBlocks('See [the spec][1].\n\n[1]: https://example.test/spec').map((block) => block.data.text))
            .toEqual(['See <a href="https://example.test/spec">the spec</a>.']);
        expect(markdownToBlocks('Minutes\n\n[Owner]: Max\n[Status]: Done').map((block) => block.data.text))
            .toEqual(['Minutes', '[Owner]: Max<br>[Status]: Done']);
    });

    test('an address a saved doc cannot link to is kept as it was written', () => {
        expect(only('[Setup](docs/SETUP.md) and ![plan](img/plan.png)').data.text).toBe('[Setup](docs/SETUP.md) and ![plan](img/plan.png)');
    });

    test('a table keeps its heading row, its cells and their formatting', () => {
        expect(only('| Item | Count |\n| --- | ---: |\n| **One** | 1 |\n| a \\| b | |')).toEqual({
            type: 'table',
            data: { withHeadings: true, content: [['Item', 'Count'], ['<b>One</b>', '1'], ['a | b', '']] },
        });
    });

    test('nested lists stay nested', () => {
        expect(only('1. one\n   - inner **b**\n     - deepest\n2. two').data).toEqual({
            style: 'ordered',
            items: [
                { content: 'one', items: [{ content: 'inner <b>b</b>', items: [{ content: 'deepest', items: [] }] }] },
                { content: 'two', items: [] },
            ],
        });
    });

    test('a list of boxes becomes a checklist, and a list with only some keeps them as words', () => {
        expect(only('- [ ] write\n  - [x] review')).toEqual({ type: 'checklist', data: { items: [{ text: 'write', checked: false }, { text: 'review', checked: true }] } });
        expect(only('- [ ] write\n- rest').data.items.map((item) => item.content)).toEqual(['[ ] write', 'rest']);
    });

    test('code and tables inside a list stay with their step', () => {
        const steps = (...words) => ({ type: 'list', data: { style: 'ordered', items: words.map((content) => ({ content, items: [] })) } });
        expect(markdownToBlocks('1. install\n\n   ```sh\n   npm ci\n   ```\n2. look\n3. check\n   | A |\n   | - |\n   | 1 |\n4. done')).toEqual([
            steps('install'),
            { type: 'code', data: { code: 'npm ci' } },
            steps('look', 'check'),
            { type: 'table', data: { withHeadings: true, content: [['A'], ['1']] } },
            steps('done'),
        ]);
        expect(markdownToBlocks('- one\n  - inner\n    ```\n    x\n    ```\n- two')).toEqual([
            { type: 'list', data: { style: 'unordered', items: [{ content: 'one', items: [{ content: 'inner', items: [] }] }] } },
            { type: 'code', data: { code: 'x' } },
            { type: 'list', data: { style: 'unordered', items: [{ content: 'two', items: [] }] } },
        ]);
    });

    test('a quote keeps the lines of what is inside it', () => {
        expect(only('> First **line**\n>\n> - one\n>   1. two\n> - [x] three')).toEqual({
            type: 'quote', data: { text: 'First <b>line</b><br>• one<br>&nbsp;&nbsp;&nbsp;&nbsp;• two<br>• [x] three' },
        });
        expect(only('> ## Title\n> ```\n> a < b\n> ```\n>\n> | x | y |\n> | - | - |').data.text).toBe('<b>Title</b><br>a &lt; b<br>x | y');
    });

    test.each([['NOTE', 'info'], ['TIP', 'ok'], ['WARNING', 'warn'], ['CAUTION', 'danger']])('a %s alert becomes a callout', (name, tone) => {
        expect(only(`> [!${name}]\n> Mind the gap`)).toEqual({ type: 'callout', data: { text: 'Mind the gap', tone } });
    });

    test('a rule is a divider', () => {
        expect(markdownToBlocks('a\n\n---\n\nb').map((block) => block.type)).toEqual(['paragraph', 'delimiter', 'paragraph']);
    });

    test('a picture is written as a link, so opening the doc does not call its host', () => {
        expect(only('![the chart](https://example.test/c.png?q=1)').data.text).toBe('<a href="https://example.test/c.png?q=1">the chart</a>');
    });

    test('a picture inside a link leaves the link alone', () => {
        expect(only('[a](https://example.test/a) [**![build](https://example.test/b.svg)**](https://example.test/ci) ![c](https://example.test/c.png)').data.text)
            .toBe('<a href="https://example.test/a">a</a> <a href="https://example.test/ci"><b>build</b></a> <a href="https://example.test/c.png">c</a>');
    });

    test('markup and script addresses arrive as words', () => {
        const blocks = markdownToBlocks('<img src=x onerror=alert(1)>\n\n[go](javascript:alert(1))\n\n| <b>a</b> |\n| - |\n\n- <script>x</script>');
        expect(JSON.stringify(blocks)).not.toMatch(/<(img|script|a)\b/);
        expect(blocksToHtml(blocks)).toContain('&lt;script&gt;x&lt;/script&gt;');
    });

    test('a long unbroken run is not searched for links', () => {
        const run = 'http://a.b/'.repeat(5000);
        const started = Date.now();
        expect(only(run).data.text).toBe(run);
        expect(Date.now() - started).toBeLessThan(2000);
    });

    test('nothing gives no blocks', () => {
        expect([markdownToBlocks(''), markdownToBlocks(null), markdownToBlocks(' \n\n')]).toEqual([[], [], []]);
    });

    test('the cleaning a doc gets when it is saved changes only the links', () => {
        const blocks = markdownToBlocks('# T\n\n**b** `c`\n\n- a\n  - _b_\n\n- [x] c\n\n| A |\n| - |\n| ~~x~~ |\n\n> q\n\n> [!TIP]\n> t');
        expect(cleanBlocks(blocks, 'doc')).toEqual(blocks);
    });
});

describe('list items in the html of a doc', () => {
    test('keep their formatting and are escaped once', () => {
        expect(blocksToHtml(markdownToBlocks('- **R&D** team\n  - inner `x`')))
            .toBe('<ul><li><b>R&amp;D</b> team<ul><li>inner <code class="inline-code">x</code></li></ul></li></ul>');
        expect(blocksToHtml(markdownToBlocks('- [x] **R&D**'))).toBe('<ul><li>[x] <b>R&amp;D</b></li></ul>');
        expect(blocksToHtml([{ type: 'checklist', data: { items: [null, {}] } }])).toBe('<ul><li>[ ] </li><li>[ ] </li></ul>');
    });
});
