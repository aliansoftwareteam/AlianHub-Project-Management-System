import { codedError } from './shared';

export const BASES = [
    { base: 2, key: 'binary', prefix: '0b' },
    { base: 8, key: 'octal', prefix: '0o' },
    { base: 10, key: 'decimal', prefix: '' },
    { base: 16, key: 'hex', prefix: '0x' },
];
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const MAX_DIGITS = 1024;
const SMALL = [0n];
for (let i = 1; i < DIGITS.length; i++) SMALL.push(SMALL[i - 1] + 1n);

/* BigInt keeps any length exact; separators and the usual 0b/0o/0x prefixes are accepted. */
export function parseInBase(input, base) {
    let text = String(input || '').trim().toLowerCase().replace(/[\s_,]/g, '');
    if (!text) throw codedError('empty_input');
    const negative = text.startsWith('-');
    if (negative) text = text.slice(1);
    const prefix = BASES.find((entry) => entry.base === base)?.prefix;
    if (prefix && text.startsWith(prefix)) text = text.slice(2);
    if (!text) throw codedError('empty_input');
    if (text.length > MAX_DIGITS) throw codedError('number_too_long', { max: MAX_DIGITS });
    let value = 0n;
    for (const char of text) {
        const digit = DIGITS.indexOf(char);
        if (digit < 0 || digit >= base) throw codedError('number_bad_digit', { digit: char, base });
        value = value * SMALL[base] + SMALL[digit];
    }
    return negative ? -value : value;
}

export function convertBase(input, fromBase) {
    const value = parseInBase(input, fromBase);
    return BASES.map(({ base, key }) => ({ base, key, value: value.toString(base) }));
}
