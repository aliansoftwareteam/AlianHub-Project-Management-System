/* What finds a doc: its title, or words standing together anywhere in its stored body. */
const { matches } = require('./fixtures/fakeMongo');
const { MAX_QUERY_LENGTH: SEARCH_TEXT_MAX } = require('../Modules/GlobalSearch/helpers/searchRules');
const { pageTitleMatch, pageTextMatch, excerptOf } = require('../Modules/Pages/helpers/pageRules');

const reads = (html, query) => matches({ content: { html } }, pageTextMatch(query));

const CHIP = '{{task:6f0000000000000000000a01|WEB-4}}';
const PICTURE = `<img src="data:image/png;base64,${'aBcd'.repeat(5000)}">`;

const LIST = '<ul><li>Check the &lt;b&gt;pressure&lt;/b&gt; valve &amp;amp; R&amp;amp;D&amp;nbsp;notes, &lt;a href="https://example.test/?a=1&amp;amp;b=2" target="_blank"&gt;p &amp;lt; 5&lt;/a&gt; bar</li></ul>';

describe('a doc is found by its text', () => {
    it.each([
        ['any case', '<p>The Pressure valve</p>', 'pressure VALVE'],
        ['over formatting', '<p>the <b>pressure</b> valve</p>', 'the pressure valve'],
        ['over blocks and cells', '<table><tr><td>Pressure</td><td>valve</td></tr></table>', 'pressure valve'],
        ['over a non-breaking space', '<p>pressure&nbsp;valve</p>', 'pressure  valve'],
        ['over the wide space of Japanese', '<p>圧力\u3000弁</p>', '圧力 弁'],
        ['over the narrow space of French', '<p>attention\u202f! au\u00a0feu</p>', 'attention ! au feu'],
        ['characters html escapes', '<p>R&amp;D &lt; 5 &gt; 3</p>', 'R&D < 5 > 3'],
        ['characters a pattern would read', '<p>cost (net) $5.00 [a+b]*</p>', '(net) $5.00 [a+b]*'],
        ['over formatting beside punctuation', '<p>the <b>pressure</b>, then (<i>net</i>) R<b>&amp;</b>D</p>', 'pressure, then (net) R&D'],
        ['over formatting in a list', LIST, 'the pressure valve'],
        ['over a link and a space in a list', LIST, 'D notes, p < 5 bar'],
        ['over struck words in a list', '<ul><li>the &lt;del&gt;old&lt;/del&gt; &lt;strike&gt;red&lt;/strike&gt; valve</li></ul>', 'the old red valve'],
        ['characters html escapes, in a list', LIST, '& R&D'],
        ['a word spelled like an html code', '<p>a 10 amp fuse</p>', 'amp'],
        ['a word after an ampersand', '<p>R&amp;New ideas</p>', 'ew ideas'],
        ['before a greater-than sign', '<p>valve &gt; 5</p>', 'valve'],
        ['quotes, stored as typed or as a code', '<p>the "red" valve, the &quot;blue&quot; valve</p>', '"blue" valve'],
        ['the key of a linked task, over the words around it', `<p>see ${CHIP} first</p>`, 'see WEB-4 first'],
        ['a word that is also a tag', '<p>the <code>x</code> code</p>', 'code'],
        ['closing braces in code', '<pre><code>const a = {{ b }}; c}}d</code></pre>', '{{ b }}'],
        ['words typed between angle brackets', '<pre><code>cd &lt;valve folder&gt;</code></pre>', 'valve folder'],
        ['text after a pasted picture', `${PICTURE}<p>pressure valve</p>`, 'pressure valve'],
        ['past the excerpt that is stored for lists', `<p>${'x '.repeat(4000)}needle</p>`, 'needle'],
    ])('%s', (_name, html, query) => expect(reads(html, query)).toBe(true));

    it.each([
        ['a tag or its attributes', '<p class="callout"><a href="https://example.test/valve">x</a></p>', 'valve'],
        ['a tag name', '<strong>x</strong>', 'strong'],
        ['words that do not stand together', '<p>pressure on the valve</p>', 'pressure valve'],
        ['the html code of a character', '<p>Salt &amp; pepper&nbsp;mix &lt; 5</p>', 'amp'],
        ['the end of an html code', '<p>Salt &amp; pepper&nbsp;mix &lt; 5</p>', 'sp'],
        ['an html code in a list', LIST, 'nbsp'],
        ['the end of an html code in a list', LIST, 'bsp'],
        ['a tag in a list', LIST, 'href'],
        ['a link in a list', LIST, 'example.test'],
        ['a tag in a list, typed as one', LIST, '<b>'],
        ['a tag without attributes in a list', '<ul><li>&lt;strong&gt;x&lt;/strong&gt;</li></ul>', 'strong'],
        ['how a linked task is stored', `<p>${CHIP}</p>`, 'task'],
        ['the id of a linked task', `<p>${CHIP}</p>`, 'a01'],
        ['the letters of a pasted picture', PICTURE, 'abcd'],
        ['words with others in tags between them', '<p>pressure &lt;b&gt;on the&lt;/b&gt; valve</p>', 'pressure valve'],
        ['a pattern in the query', '<p>aaa</p>', 'a.a'],
    ])('not by %s', (_name, html, query) => expect(reads(html, query)).toBe(false));

    it.each([
        ['a long body without a match', '<p>valve <b>valve</b> &nbsp; '.repeat(20000), 'valve valve valve pressure'],
        ['one very long attribute', `<p title="${'a'.repeat(100000)}">x</p>`, 'aa'],
        ['a run of tags in a list', `<ul><li>${'&lt;b&gt;'.repeat(6000)}</li></ul>`, '<b> x'],
        ['a run of closing braces', `<p>${'}'.repeat(100000)}</p>`, '} x'],
        ['a run of open angle brackets', `<p>${'<'.repeat(100000)}`, 'a b'],
    ])('answers %s quickly', (_name, html, query) => {
        const started = Date.now();
        expect(reads(html, query)).toBe(false);
        expect(Date.now() - started).toBeLessThan(1000);
    });

    it.each([['letters and signs', 'a-'], ['words of one letter', 'a '], ['quotes', 'a"'], ['spaced signs', '" '], ['ampersands', '& ']])('sends MongoDB a pattern it takes, for the longest query of %s', (_name, pair) => {
        expect(() => reads('<p>x</p>', pair.repeat(SEARCH_TEXT_MAX / 2))).not.toThrow();
    });

    it('takes a title as typed', () => {
        expect(pageTitleMatch(' R&D (plan) ')).toEqual({ title: { $regex: 'R&D \\(plan\\)', $options: 'i' } });
    });
});

describe('the words around a match', () => {
    it('are cut on both sides and hold no markup', () => {
        const html = `<p>${'a '.repeat(60)}<b>pressure</b> valve &amp; seal ${'b '.repeat(60)}</p>`;
        const found = excerptOf(html, 'Pressure  VALVE');
        expect(found).toMatch(/^….*a pressure valve & seal b.*…$/);
        expect(found.length).toBeLessThan(145);
    });

    it('hold no markup from a list, and are found beside formatting', () => {
        expect(excerptOf(LIST, 'pressure valve')).toBe('Check the pressure valve & R&D notes, p < 5 bar');
        expect(excerptOf(LIST, 'href')).toBe('');
        expect(excerptOf('<p>the <b>pressure</b>, then</p>', 'pressure, then')).toMatch(/^the pressure ?, then$/);
    });

    it('show a linked task as its key', () => {
        expect(excerptOf(`<p>${CHIP} Fix the pump</p>`, 'pump')).toBe('WEB-4 Fix the pump');
    });

    it('are found beside a linked task with no space around it', () => {
        expect(excerptOf(`<p>see${CHIP}first</p>`, 'see WEB-4 first')).toBe('see WEB-4 first');
    });

    it('keep words typed between angle brackets', () => {
        expect(excerptOf('<pre><code>cd &lt;valve folder&gt;</code></pre>', 'valve')).toBe('cd <valve folder>');
    });

    it('do not cut a character in half', () => {
        const found = excerptOf(`<p>${'😀'.repeat(50)} x valve ${'😀'.repeat(50)}</p>`, 'valve');
        expect(found.isWellFormed()).toBe(true);
    });

    it('are whole when the text is short, and empty when it is not there', () => {
        expect(excerptOf('<p>The valve</p>', 'valve')).toBe('The valve');
        expect(excerptOf('<p>The valve</p>', 'seal')).toBe('');
        expect(excerptOf(undefined, 'seal')).toBe('');
    });
});
