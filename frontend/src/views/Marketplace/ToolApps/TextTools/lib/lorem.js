const WORDS = (
    'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua '
    + 'enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in '
    + 'reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa '
    + 'qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nunc pulvinar sapien ligula vitae '
    + 'faucibus orci luctus ultrices posuere cubilia integer porta mauris viverra accumsan donec gravida neque convallis'
).split(' ');

export const LOREM_UNITS = ['words', 'sentences', 'paragraphs'];
export const MAX_LOREM = { words: 5000, sentences: 500, paragraphs: 100 };
const OPENING = 'lorem ipsum dolor sit amet';

const between = (random, min, max) => min + Math.floor(random() * (max - min + 1));
const pick = (random) => WORDS[Math.floor(random() * WORDS.length)];
const words = (random, n) => Array.from({ length: n }, () => pick(random));

function sentence(random) {
    const list = words(random, between(random, 6, 14));
    if (list.length > 7 && random() < 0.5) list[between(random, 2, list.length - 3)] += ',';
    const text = list.join(' ');
    return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

const paragraph = (random) => Array.from({ length: between(random, 3, 7) }, () => sentence(random)).join(' ');

function withOpening(text) {
    const rest = text.split(' ').slice(5).join(' ');
    return `Lorem ipsum dolor sit amet${rest ? `, ${rest.charAt(0).toLowerCase()}${rest.slice(1)}` : '.'}`;
}

export function lorem(unit = 'paragraphs', count = 3, { startWithLorem = true, random = Math.random } = {}) {
    if (!LOREM_UNITS.includes(unit)) throw new Error(`Unknown unit: ${unit}`);
    const n = Math.min(Math.max(1, Math.floor(Number(count) || 1)), MAX_LOREM[unit]);
    if (unit === 'words') {
        const list = words(random, n);
        if (startWithLorem) OPENING.split(' ').slice(0, n).forEach((word, i) => { list[i] = word; });
        return list.join(' ');
    }
    const make = unit === 'sentences' ? sentence : paragraph;
    const parts = Array.from({ length: n }, () => make(random));
    if (startWithLorem) parts[0] = withOpening(parts[0]);
    return parts.join(unit === 'sentences' ? ' ' : '\n\n');
}
