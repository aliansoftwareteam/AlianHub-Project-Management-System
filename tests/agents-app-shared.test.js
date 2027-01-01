/* AlianHub Agents: the helpers both windows and the main process use. */
const fs = require('fs');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const Shared = require('../agents-app/renderer/shared');
const { within } = require('../agents-app/main/helpers/folder');

const RENDERER = path.join(__dirname, '..', 'agents-app', 'renderer');

describe('words', () => {
    it('finds a text by its key, and nothing for a key that is not there', () => {
        expect(Shared.lookup({ a: { b: 'Hi' } }, 'a.b')).toBe('Hi');
        expect(['a.c', 'a.b.c', '', null, undefined].map((key) => Shared.lookup({ a: { b: 'Hi' } }, key))).toEqual([undefined, undefined, undefined, undefined, undefined]);
    });

    it('fills in the values, and leaves a name without one in the text', () => {
        expect(Shared.fill('{who} has {count} jobs', { who: 'Planner', count: 0 })).toBe('Planner has 0 jobs');
        expect(Shared.fill('{who} has {count} jobs', { who: 'Planner' })).toBe('Planner has {count} jobs');
        expect(Shared.fill(undefined)).toBe('');
    });

    it('reads a window\'s words as they are at that moment', () => {
        let given = {};
        const { t } = Shared.wordsOf(() => given);
        expect(t('app.name')).toBe('');
        given = strings;
        expect(t('app.name')).toBe(strings.app.name);
        expect(t('app')).toBe('');
    });

    it('has a yes of its own for the kinds it knows, and a plain one for the rest', () => {
        const { yesKey } = Shared.wordsOf(() => strings);
        const [kind] = Object.keys(strings.needs.yesBy);
        expect(yesKey(kind)).toBe(`needs.yesBy.${kind}`);
        expect([undefined, 'something new', {}].map(yesKey)).toEqual(['needs.yes', 'needs.yes', 'needs.yes']);
    });

    it('says a shortcut in words', () => {
        const { keysWords } = Shared.wordsOf(() => strings);
        const { ctrl, alt, and } = strings.shortcut;
        expect(keysWords('CommandOrControl+Alt+K')).toBe(`${ctrl}, ${alt} ${and} K`);
        expect([keysWords('F9'), keysWords('')]).toEqual(['F9', '']);
    });
});

describe('texts, times and addresses', () => {
    it('cuts a long text to the length asked for, its dots included', () => {
        expect(Shared.clip('  short  ', 10)).toBe('short');
        expect(Shared.clip('0123456789', 10)).toBe('0123456789');
        expect(Shared.clip('0123456789a', 10)).toBe('012345678…');
        expect(Shared.clip(null, 10)).toBe('');
    });

    it('writes a time on the 24-hour clock', () => {
        expect(Shared.timeOf(new Date(2026, 11, 21, 7, 5).getTime())).toBe('07:05');
        expect(Shared.timeOf(new Date(2026, 11, 21, 20, 12).getTime())).toBe('20:12');
        expect(Shared.timeOf(null)).toBe('');
    });

    it('names the host of an address, and nothing for what is no address', () => {
        expect(Shared.hostOf('http://localhost:4000/app')).toBe('localhost:4000');
        expect([Shared.hostOf('Acme'), Shared.hostOf(undefined)]).toEqual(['', '']);
    });
});

describe('a call that may break', () => {
    it('answers what the call answers, and null when it breaks at once or later', async () => {
        expect(await Shared.tried(async () => 'given')).toBe('given');
        expect(await Shared.tried(() => { throw new Error('no bridge'); })).toBeNull();
        expect(await Shared.tried(() => Promise.reject(new Error('refused')))).toBeNull();
    });
});

describe('a question', () => {
    it('is over once answered here, elsewhere or gone, and stays open after anything else', () => {
        expect(['ok', 'taken', 'gone'].map(Shared.settled)).toEqual([true, true, true]);
        expect(['failed', 'refused', 'signedOut', undefined].map(Shared.settled)).toEqual([false, false, false, false]);
    });
});

describe('one of each', () => {
    it('is loaded by both windows before everything that needs it', () => {
        ['index.html', 'small.html'].forEach((page) => {
            const html = fs.readFileSync(path.join(RENDERER, page), 'utf8');
            expect(Array.from(html.matchAll(/<script src="([^"]+)">/g), ([, file]) => file)[0]).toBe('shared.js');
        });
    });

    it('judges what is inside a folder by the fence\'s own rule', () => {
        expect(within).toBe(require('../agents-app/main/claude/fence/hook').within);
    });
});
