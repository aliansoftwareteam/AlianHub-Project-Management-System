import { describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { textStats, countWords, topWords } from '@/views/Marketplace/ToolApps/TextTools/lib/stats';
import { convertCase, splitWords, CASES } from '@/views/Marketplace/ToolApps/TextTools/lib/caseConvert';
import { findReplace } from '@/views/Marketplace/ToolApps/TextTools/lib/replace';
import { applyLineOps, seededRandom, shuffled, LINE_OPS } from '@/views/Marketplace/ToolApps/TextTools/lib/lines';
import { compareText, unifiedText, MAX_DIFF_CHARS } from '@/views/Marketplace/ToolApps/TextTools/lib/diff';
import { markdownToHtml, htmlToMarkdown, htmlToText } from '@/views/Marketplace/ToolApps/TextTools/lib/markdown';
import { extractKind, extractAll } from '@/views/Marketplace/ToolApps/TextTools/lib/extract';
import { slugify } from '@/views/Marketplace/ToolApps/TextTools/lib/slug';
import { lorem, MAX_LOREM } from '@/views/Marketplace/ToolApps/TextTools/lib/lorem';
import { redact, parseWordList } from '@/views/Marketplace/ToolApps/TextTools/lib/redact';
import { fancyText, FANCY_STYLES } from '@/views/Marketplace/ToolApps/TextTools/lib/fancy';
import { readTextFile } from '@/views/Marketplace/ToolApps/TextTools/lib/files';
import TextToolsApp from '@/views/Marketplace/ToolApps/TextTools/TextToolsApp.vue';
import en from '@/locales/en';

vi.mock('vue-i18n', async (importOriginal) => ({
    ...(await importOriginal()),
    useI18n: () => ({ t: (key, args) => (args ? `${key} ${JSON.stringify(args)}` : key), locale: { value: 'en' } }),
}));

const global = { mocks: { $t: (key, args) => (args ? `${key} ${JSON.stringify(args)}` : key) } };

describe('counter', () => {
    it('counts words, sentences, paragraphs and reading time', () => {
        const stats = textStats('Hello world. It’s a well-known fact!\n\nSecond paragraph here?');
        expect(stats).toMatchObject({ words: 9, sentences: 3, paragraphs: 2, lines: 3, readingMinutes: 1, speakingMinutes: 1 });
        expect(stats.charactersNoSpaces).toBeLessThan(stats.characters);
        expect(textStats('')).toMatchObject({ words: 0, characters: 0, lines: 0, readingMinutes: 0 });
        expect(textStats('👍🏽 ok').characters).toBe(4);
        expect(countWords('naïve café 3.14 co-op')).toBe(4);
        expect(topWords('the cat and the hat and the bat', 2)).toEqual([{ word: 'the', count: 3 }, { word: 'and', count: 2 }]);
    });
});

describe('case converter', () => {
    it('converts to every case', () => {
        const input = 'hello big World';
        const expected = {
            upper: 'HELLO BIG WORLD', lower: 'hello big world', title: 'Hello Big World', sentence: 'Hello big world',
            camel: 'helloBigWorld', pascal: 'HelloBigWorld', snake: 'hello_big_world', kebab: 'hello-big-world',
            constant: 'HELLO_BIG_WORLD', dot: 'hello.big.world', path: 'hello/big/world', alternating: 'hElLo BiG wOrLd', inverse: 'HELLO BIG wORLD',
        };
        CASES.forEach((mode) => expect(convertCase(input, mode)).toBe(expected[mode]));
    });

    it('keeps small words lower in titles and splits code identifiers', () => {
        expect(convertCase('the lord of the rings: the return of the king', 'title')).toBe('The Lord of the Rings: The Return of the King');
        expect(convertCase('first one. second ONE', 'sentence')).toBe('First one. Second one');
        expect(convertCase('  one.two. three?\n\tfour "five', 'sentence')).toBe('  One.two. Three?\n\tFour "five');
        expect(splitWords('parseHTTPResponse_v2')).toEqual(['parse', 'HTTP', 'Response', 'v2']);
        expect(convertCase('line one\nLine Two', 'snake')).toBe('line_one\nline_two');
        expect(() => convertCase('x', 'nope')).toThrow(/Unknown case/);
    });
});

describe('find and replace', () => {
    it('replaces plain text literally, with case and whole-word options', () => {
        expect(findReplace('a.b A.B a.b', 'a.b', 'x')).toEqual({ result: 'x x x', count: 3 });
        expect(findReplace('a.b A.B', 'a.b', 'x', { caseSensitive: true })).toEqual({ result: 'x A.B', count: 1 });
        expect(findReplace('cat catalog cat', 'cat', 'dog', { wholeWord: true })).toEqual({ result: 'dog catalog dog', count: 2 });
        expect(findReplace('cost $5', '$5', '$1')).toEqual({ result: 'cost $1', count: 1 });
        expect(findReplace('abc', '', 'x')).toEqual({ result: 'abc', count: 0 });
    });

    it('supports regular expressions with groups and reports a bad pattern', () => {
        expect(findReplace('2024-12-18', '(\\d+)-(\\d+)-(\\d+)', '$3/$2/$1', { regex: true })).toEqual({ result: '18/12/2024', count: 1 });
        expect(findReplace('a\nb', '^', '> ', { regex: true })).toEqual({ result: '> a\n> b', count: 2 });
        expect(findReplace('abc', '(', 'x', { regex: true })).toMatchObject({ result: 'abc', count: 0, error: expect.any(String) });
    });
});

describe('line tools', () => {
    it('applies operations in order', () => {
        expect(applyLineOps(' b \nA\na\n\nc', ['trim', 'remove_empty', 'dedupe', 'sort_asc'])).toBe('A\nb\nc');
        expect(applyLineOps('a\nA', ['dedupe'], { caseSensitive: true })).toBe('a\nA');
        expect(applyLineOps('x10\nx2\nx1', ['sort_natural'])).toBe('x1\nx2\nx10');
        expect(applyLineOps('b\nc\na', ['sort_desc'])).toBe('c\nb\na');
        expect(applyLineOps('ccc\na\nbb', ['sort_length', 'reverse'])).toBe('ccc\nbb\na');
        expect(applyLineOps(Array(10).fill('x').join('\n'), ['number'])).toMatch(/^ 1\. x\n[\s\S]*\n10\. x$/);
        expect(() => applyLineOps('a', ['explode'])).toThrow(/Unknown line operation/);
        expect(LINE_OPS).toContain('shuffle');
    });

    it('shuffles deterministically for a seed and keeps every line', () => {
        const list = ['1', '2', '3', '4', '5', '6'];
        expect(shuffled(list, seededRandom(7))).toEqual(shuffled(list, seededRandom(7)));
        expect([...shuffled(list, seededRandom(7))].sort()).toEqual(list);
        expect(applyLineOps('a\nb\nc', ['shuffle'], { random: seededRandom(1) }).split('\n').sort()).toEqual(['a', 'b', 'c']);
    });
});

describe('text diff', () => {
    it('pairs changed lines for the side-by-side view and marks words inside them', () => {
        const out = compareText('one\ntwo\nthree', 'one\n2\nthree\nfour');
        expect(out).toMatchObject({ added: 2, removed: 1, unchanged: 2 });
        expect(out.pairs[1]).toMatchObject({ left: { no: 2, text: 'two', type: 'del' }, right: { no: 2, text: '2', type: 'add' } });
        expect(out.pairs[1].segments.left).toEqual([{ text: 'two', changed: true }]);
        expect(out.pairs[3]).toMatchObject({ left: null, right: { no: 4, text: 'four' } });
        expect(unifiedText(out.rows)).toBe('  one\n- two\n+ 2\n  three\n+ four');
    });

    it('treats line endings alike and honours the ignore options', () => {
        expect(compareText('a\r\nb', 'a\nb\n')).toMatchObject({ added: 0, removed: 0 });
        expect(compareText('Hello', 'hello', { ignoreCase: true })).toMatchObject({ added: 0, removed: 0 });
        expect(compareText('a  b', 'a b', { ignoreWhitespace: true })).toMatchObject({ added: 0, removed: 0 });
        expect(compareText('A b', 'ab', { ignoreWhitespace: true, ignoreCase: true })).toMatchObject({ added: 0, removed: 0 });
        expect(compareText('a  b', 'a b')).toMatchObject({ added: 1, removed: 1 });
    });

    it('stops instead of running unbounded', () => {
        expect(compareText('x'.repeat(MAX_DIFF_CHARS + 1), 'y')).toEqual({ tooLarge: true });
        const a = Array.from({ length: 30000 }, (_, i) => `left ${i}`).join('\n');
        const b = Array.from({ length: 30000 }, (_, i) => `right ${i}`).join('\n');
        expect(compareText(a, b)).toEqual({ tooDifferent: true });
    });
});

describe('markdown and HTML', () => {
    it('renders Markdown to sanitized HTML', () => {
        const html = markdownToHtml('# Hi\n\n**b** [x](javascript:alert(1)) <img src=x onerror=alert(1)>\n\n<script>alert(1)</script>');
        expect(html).toContain('<h1>Hi</h1>');
        expect(html).toContain('<strong>b</strong>');
        expect(html).not.toMatch(/<script|<img|href="javascript/i);
    });

    it('turns HTML into Markdown', () => {
        const md = htmlToMarkdown('<h2>Title</h2><p>Some <strong>bold</strong> and <em>em</em> with <a href="https://a.com/x">a link</a>.</p>'
            + '<ul><li>one</li><li>two<ul><li>nested</li></ul></li></ul><ol start="3"><li>three</li></ol>'
            + '<pre><code class="language-js">const a = 1;</code></pre><blockquote><p>quoted</p></blockquote>'
            + '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><a href="javascript:x()">bad</a><script>alert(1)</script>');
        expect(md).toBe([
            '## Title',
            '',
            'Some **bold** and *em* with [a link](https://a.com/x).',
            '',
            '- one',
            '- two',
            '  - nested',
            '',
            '3. three',
            '',
            '```js',
            'const a = 1;',
            '```',
            '',
            '> quoted',
            '',
            '| A | B |',
            '| --- | --- |',
            '| 1 | 2 |',
            '',
            'bad',
        ].join('\n'));
    });

    it('strips HTML to plain text without running anything', () => {
        expect(htmlToText('<style>p{}</style><h1>Title</h1><p>Hello&nbsp;<b>world</b><br>next</p><ul><li>a</li><li>b</li></ul><script>window.x=1</script>'))
            .toBe('Title\n\nHello world\nnext\n\n• a\n• b');
        expect(window.x).toBeUndefined();
    });
});

describe('extract', () => {
    const text = 'Mail ana@example.org, ana@example.org or bob@test.co.uk. Visit https://example.com/a(b). and www.site.org/path, '
        + '#launch #2024 @sam_k me@not.mention, call +1 (555) 123-4567 on 2024-12-18 for 3.5 or 1,000 units';

    it('finds each kind', () => {
        expect(extractKind(text, 'emails')).toEqual(['ana@example.org', 'bob@test.co.uk', 'me@not.mention']);
        expect(extractKind(text, 'urls')).toEqual(['https://example.com/a(b)', 'www.site.org/path']);
        expect(extractKind(text, 'hashtags')).toEqual(['#launch']);
        expect(extractKind(text, 'mentions')).toEqual(['@sam_k']);
        expect(extractKind(text, 'phones')).toEqual(['+1 (555) 123-4567']);
        expect(extractKind(text, 'numbers')).toEqual(expect.arrayContaining(['3.5', '1,000']));
    });

    it('keeps duplicates or sorts on request', () => {
        expect(extractKind(text, 'emails', { unique: false })).toHaveLength(4);
        expect(extractKind('9 10 2', 'numbers', { sort: true })).toEqual(['2', '9', '10']);
        expect(Object.keys(extractAll(text))).toEqual(['emails', 'urls', 'numbers', 'hashtags', 'mentions', 'phones']);
        expect(() => extractKind(text, 'secrets')).toThrow(/Unknown kind/);
    });
});

describe('slug', () => {
    it('makes URL slugs', () => {
        expect(slugify('  Héllo, Wörld & Straße!  ')).toBe('hello-world-and-strasse');
        expect(slugify("Don't stop", { separator: '_' })).toBe('dont_stop');
        expect(slugify('Keep Case', { lowercase: false })).toBe('Keep-Case');
        expect(slugify('a long title that keeps going', { maxLength: 15 })).toBe('a-long-title');
        expect(slugify('Привет мир', { keepUnicode: true })).toBe('привет-мир');
        expect(slugify('Привет мир')).toBe('');
    });
});

describe('lorem ipsum', () => {
    it('makes words, sentences and paragraphs', () => {
        const random = seededRandom(3);
        expect(lorem('words', 7, { random }).split(' ')).toHaveLength(7);
        expect(lorem('words', 3)).toBe('lorem ipsum dolor');
        expect(lorem('sentences', 2, { random }).startsWith('Lorem ipsum dolor sit amet')).toBe(true);
        expect(lorem('paragraphs', 3, { random, startWithLorem: false }).split('\n\n')).toHaveLength(3);
        expect(lorem('words', 99999).split(' ')).toHaveLength(MAX_LOREM.words);
        expect(() => lorem('pages', 1)).toThrow(/Unknown unit/);
    });
});

describe('redact', () => {
    it('masks emails, phones and chosen words', () => {
        const { result, counts } = redact('Ask Ana at ana@example.org or +44 20 7946 0958 about Project Falcon on 2024-12-18.', { words: ['falcon'] });
        expect(result).toBe('Ask Ana at ███@███████.███ or ███ ██ ████ ████ about Project ██████ on 2024-12-18.');
        expect(counts).toEqual({ emails: 1, phones: 1, words: 1 });
        expect(redact('a@b.co', { style: 'label', labels: { email: 'email' } }).result).toBe('[email]');
        expect(redact('secret', { words: ['secret'], style: 'stars' }).result).toBe('******');
        expect(redact('a@b.co 555 123 4567', { emails: false, phones: false }).counts).toEqual({ emails: 0, phones: 0, words: 0 });
        expect(parseWordList('a, b\nb\n  ')).toEqual(['a', 'b']);
    });
});

describe('fancy text', () => {
    it('maps letters and digits to Unicode styles', () => {
        expect(fancyText('Ab1', 'bold')).toBe('𝐀𝐛𝟏');
        expect(fancyText('h', 'italic')).toBe('ℎ');
        expect(fancyText('BEe', 'script')).toBe('ℬℰℯ');
        expect(fancyText('CR', 'double_struck')).toBe('ℂℝ');
        expect(fancyText('a 1', 'circled')).toBe('ⓐ ①');
        expect(fancyText('Hi!', 'fullwidth')).toBe('Ｈｉ！');
        expect(fancyText('Hello', 'small_caps')).toBe('ʜᴇʟʟᴏ');
        expect(fancyText('ab', 'strike')).toBe('a̶b̶');
        expect(fancyText('Hi?', 'upside_down')).toBe('¿ᴉH');
        expect(fancyText('é', 'bold')).toBe('é');
        FANCY_STYLES.forEach((style) => expect(typeof fancyText('Test 123', style)).toBe('string'));
        expect(() => fancyText('x', 'glitter')).toThrow(/Unknown style/);
    });
});

describe('text files', () => {
    it('reads small files and refuses big ones', async () => {
        await expect(readTextFile({ size: 2, text: async () => 'hi' })).resolves.toBe('hi');
        await expect(readTextFile({ size: 6 * 1024 * 1024 })).rejects.toMatchObject({ code: 'too_large', max: 5 });
    });
});

describe('Text Tools app', () => {
    it('lists twelve tools, each with words in en.js and a component that loads', async () => {
        const wrapper = mount(TextToolsApp, { global });
        const cards = wrapper.findAll('[data-test^="tool-card-"]');
        expect(cards).toHaveLength(12);
        const tools = wrapper.findComponent({ name: 'ToolAppShell' }).props('tools');
        for (const tool of tools) {
            const [, nameKey] = tool.name.split('.');
            const [, descKey] = tool.desc.split('.');
            expect(en.TextTools[nameKey]).toBeTruthy();
            expect(en.TextTools[descKey]).toBeTruthy();
            expect((await tool.component()).default).toBeTruthy();
        }
    });

    it('opens the word counter and counts as you type', async () => {
        const wrapper = mount(TextToolsApp, { global, attachTo: document.body });
        await wrapper.find('[data-test="tool-card-counter"]').trigger('click');
        await flushPromises();
        await vi.dynamicImportSettled?.();
        await flushPromises();
        await wrapper.find('[data-test="text-input"]').setValue('One two three. Four!');
        expect(wrapper.find('[data-test="stat-words"]').text()).toContain('4');
        expect(wrapper.find('[data-test="stat-sentences"]').text()).toContain('2');
        wrapper.unmount();
    });

    it('converts case and runs the diff in the opened tools', async () => {
        const wrapper = mount(TextToolsApp, { global });
        await wrapper.find('[data-test="tool-card-case"]').trigger('click');
        await flushPromises();
        await vi.dynamicImportSettled?.();
        await flushPromises();
        await wrapper.find('[data-test="text-input"]').setValue('make me loud');
        await wrapper.find('[data-test="case-upper"]').trigger('click');
        expect(wrapper.find('[data-test="tool-output"]').element.value).toBe('MAKE ME LOUD');

        await wrapper.find('[data-test="tool-back"]').trigger('click');
        await wrapper.find('[data-test="tool-card-diff"]').trigger('click');
        await flushPromises();
        await vi.dynamicImportSettled?.();
        await flushPromises();
        await wrapper.find('[data-test="diff-left"]').setValue('a\nb');
        await wrapper.find('[data-test="diff-right"]').setValue('a\nc');
        await wrapper.find('[data-test="diff-run"]').trigger('click');
        expect(wrapper.find('[data-test="diff-summary"]').text()).toContain('"added":1');
        expect(wrapper.findAll('.ttd-pair')).toHaveLength(2);
    });
});
