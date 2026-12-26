/* Server twins of the browser logic in frontend/src/views/Marketplace/ToolApps/TextTools/lib, for the agent tools. */

const READ_WPM = 230;
const SPEAK_WPM = 140;
const WORD = /[\p{L}\p{N}]+(?:['’\-.][\p{L}\p{N}]+)*/gu;
const SENTENCE = /[^.!?…。！？]+(?:[.!?…。！？]+|$)/gu;

function textStats(input) {
    const text = String(input || '');
    const words = (text.match(WORD) || []).length;
    return {
        characters: [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length,
        charactersNoSpaces: [...text.replace(/\s/g, '')].length,
        words,
        sentences: (text.match(SENTENCE) || []).filter((part) => /[\p{L}\p{N}]/u.test(part)).length,
        paragraphs: text.split(/\n\s*\n/).filter((block) => block.trim()).length,
        lines: text ? text.split(/\r\n|\r|\n/).length : 0,
        readingMinutes: words ? Math.max(1, Math.ceil(words / READ_WPM)) : 0,
        speakingMinutes: words ? Math.max(1, Math.ceil(words / SPEAK_WPM)) : 0,
    };
}

const CASES = ['upper', 'lower', 'title', 'sentence', 'camel', 'pascal', 'snake', 'kebab', 'constant', 'dot', 'path'];
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'per', 'so', 'the', 'to', 'up', 'via', 'vs', 'yet']);
const capitalize = (word) => (word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word);

const splitWords = (text) => String(text || '')
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const joined = (text, separator, transform = (w) => w.toLowerCase()) => String(text || '')
    .split(/\r?\n/)
    .map((line) => splitWords(line).map(transform).join(separator))
    .join('\n');

/* Looks back over blank space by hand: a regex anchored to the end of the text so far, run per word, takes minutes on long input. */
function before(text, offset) {
    let i = offset;
    while (i > 0 && /\s/.test(text[i - 1])) {
        i -= 1;
        if (text[i] === '\n') return { newline: true, start: false, spaced: true, mark: '' };
    }
    return { newline: false, start: i === 0, spaced: i < offset, mark: i > 0 ? text[i - 1] : '' };
}

function convertCase(text, mode) {
    const input = String(text || '');
    switch (mode) {
        case 'upper': return input.toUpperCase();
        case 'lower': return input.toLowerCase();
        case 'title': return input.toLowerCase().replace(/[\p{L}\p{N}'’]+/gu, (word, offset, whole) => {
            const lead = before(whole, offset);
            const first = offset === 0 || lead.newline || '.!?:'.includes(lead.mark || ' ');
            return !first && SMALL_WORDS.has(word) ? word : capitalize(word);
        });
        case 'sentence': return input.toLowerCase().replace(/(?<![^\s])\p{L}/gu, (letter, offset, whole) => {
            const lead = before(whole, offset);
            return lead.start || lead.newline || (lead.spaced && '.!?'.includes(lead.mark)) ? letter.toUpperCase() : letter;
        });
        case 'camel': return joined(input, '', (w, i) => (i === 0 ? w.toLowerCase() : capitalize(w)));
        case 'pascal': return joined(input, '', capitalize);
        case 'snake': return joined(input, '_');
        case 'kebab': return joined(input, '-');
        case 'constant': return joined(input, '_', (w) => w.toUpperCase());
        case 'dot': return joined(input, '.');
        case 'path': return joined(input, '/');
        default: throw new Error(`Unknown case "${mode}". Use one of: ${CASES.join(', ')}.`);
    }
}

const LINE_OPS = ['trim', 'remove_empty', 'dedupe', 'sort_asc', 'sort_desc', 'sort_natural', 'sort_length', 'reverse', 'number'];
const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const OPS = {
    trim: (lines) => lines.map((line) => line.trim()),
    remove_empty: (lines) => lines.filter((line) => line.trim()),
    dedupe: (lines, caseSensitive) => {
        const seen = new Set();
        return lines.filter((line) => {
            const key = caseSensitive ? line : line.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    },
    sort_asc: (lines) => [...lines].sort(collator.compare),
    sort_desc: (lines) => [...lines].sort((a, b) => collator.compare(b, a)),
    sort_natural: (lines) => [...lines].sort(natural.compare),
    sort_length: (lines) => [...lines].sort((a, b) => a.length - b.length),
    reverse: (lines) => [...lines].reverse(),
    number: (lines) => {
        const width = String(lines.length).length;
        return lines.map((line, i) => `${String(i + 1).padStart(width, ' ')}. ${line}`);
    },
};

function applyLineOps(text, ops, { caseSensitive = false } = {}) {
    let lines = String(text || '').split(/\r\n|\r|\n/);
    for (const op of ops) {
        if (!OPS[op]) throw new Error(`Unknown line operation "${op}". Use any of: ${LINE_OPS.join(', ')}.`);
        lines = OPS[op](lines, caseSensitive);
    }
    return lines;
}

const EXTRACT_KINDS = ['emails', 'urls', 'numbers', 'hashtags', 'mentions', 'phones'];
const PATTERNS = {
    emails: /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu,
    urls: /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/giu,
    numbers: /(?<![\p{L}\p{N}.])[-+]?(?:\d{1,3}(?:,\d{3}){1,20}|\d+)(?:\.\d+)?(?![\p{L}\p{N}])/gu,
    hashtags: /(?<![\p{L}\p{N}_&#/])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*/gu,
    mentions: /(?<![\p{L}\p{N}_.@])@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?/gu,
    phones: /(?<![\p{L}\p{N}+])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d[\d .-]{4,}\d(?![\p{L}\p{N}])/gu,
};

function trimEnd(value, chars) {
    let end = value.length;
    while (end > 0 && chars.includes(value[end - 1])) end -= 1;
    return value.slice(0, end);
}

function trimUrl(url) {
    const out = trimEnd(url, '.,;:!?\'"');
    let extra = out.split(')').length - out.split('(').length;
    let end = out.length;
    while (extra > 0 && out[end - 1] === ')') { end -= 1; extra -= 1; }
    return trimEnd(out.slice(0, end), '.,;:!?');
}

const CLEAN = { urls: trimUrl };
const ISO_DATE = /^\d{4}[-.]\d{1,2}[-.]\d{1,2}$/;
const KEEP = { phones: (value) => value.replace(/\D/g, '').length >= 7 && !ISO_DATE.test(value) };

function extract(text, kinds = EXTRACT_KINDS, { unique = true, limit = 1000 } = {}) {
    const out = {};
    for (const kind of kinds) {
        if (!PATTERNS[kind]) throw new Error(`Unknown kind "${kind}". Use any of: ${EXTRACT_KINDS.join(', ')}.`);
        let found = (String(text || '').match(PATTERNS[kind]) || []).map(CLEAN[kind] || ((v) => v)).filter(KEEP[kind] || (() => true));
        if (unique) found = [...new Set(found)];
        out[kind] = found.slice(0, limit);
    }
    return out;
}

module.exports = { CASES, LINE_OPS, EXTRACT_KINDS, textStats, convertCase, splitWords, applyLineOps, extract };
