export const CASES = ['upper', 'lower', 'title', 'sentence', 'camel', 'pascal', 'snake', 'kebab', 'constant', 'dot', 'path', 'alternating', 'inverse'];

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'per', 'so', 'the', 'to', 'up', 'via', 'vs', 'yet']);

const capitalize = (word) => (word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word);

export function splitWords(text) {
    return String(text || '')
        .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
        .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean);
}

const joined = (text, separator, transform = (w) => w.toLowerCase()) => String(text || '')
    .split(/\r?\n/)
    .map((line) => splitWords(line).map(transform).join(separator))
    .join('\n');

function titleCase(text) {
    return String(text || '').toLowerCase().replace(/[\p{L}\p{N}'’]+/gu, (word, offset, whole) => {
        const first = offset === 0 || /[.!?:\n]\s*$/.test(whole.slice(0, offset));
        return !first && SMALL_WORDS.has(word) ? word : capitalize(word);
    });
}

function sentenceCase(text) {
    return String(text || '').toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (_, lead, letter) => lead + letter.toUpperCase());
}

export function convertCase(text, mode) {
    const input = String(text || '');
    switch (mode) {
        case 'upper': return input.toUpperCase();
        case 'lower': return input.toLowerCase();
        case 'title': return titleCase(input);
        case 'sentence': return sentenceCase(input);
        case 'camel': return joined(input, '', (w, i) => (i === 0 ? w.toLowerCase() : capitalize(w)));
        case 'pascal': return joined(input, '', capitalize);
        case 'snake': return joined(input, '_');
        case 'kebab': return joined(input, '-');
        case 'constant': return joined(input, '_', (w) => w.toUpperCase());
        case 'dot': return joined(input, '.');
        case 'path': return joined(input, '/');
        case 'alternating': {
            let i = 0;
            return [...input].map((ch) => (/\p{L}/u.test(ch) ? (i++ % 2 ? ch.toUpperCase() : ch.toLowerCase()) : ch)).join('');
        }
        case 'inverse': return [...input].map((ch) => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase())).join('');
        default: throw new Error(`Unknown case: ${mode}`);
    }
}
