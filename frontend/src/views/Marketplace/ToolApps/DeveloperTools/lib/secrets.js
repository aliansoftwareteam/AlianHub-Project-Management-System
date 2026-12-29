import { randomFromAlphabet, entropyBits, codedError } from './shared';

export const CHARSETS = {
    lower: 'abcdefghijklmnopqrstuvwxyz',
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digits: '0123456789',
    symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~',
};
const AMBIGUOUS = new Set('Il1O0o|`\'"');
export const MAX_LENGTH = 512;
export const MAX_SECRETS = 100;

export function buildAlphabet({ sets = ['lower', 'upper', 'digits'], extra = '', excludeAmbiguous = false } = {}) {
    const chars = new Set([...sets.flatMap((set) => Array.from(CHARSETS[set] || '')), ...Array.from(extra)]);
    if (excludeAmbiguous) AMBIGUOUS.forEach((char) => chars.delete(char));
    return Array.from(chars).join('');
}

export function generateSecrets({ length = 32, count = 1, random, ...alphabetOptions } = {}) {
    const alphabet = buildAlphabet(alphabetOptions);
    if (alphabet.length < 2) throw codedError('secret_no_chars');
    const size = Math.max(4, Math.min(MAX_LENGTH, Math.floor(Number(length)) || 32));
    const howMany = Math.max(1, Math.min(MAX_SECRETS, Math.floor(Number(count)) || 1));
    return {
        values: Array.from({ length: howMany }, () => randomFromAlphabet(size, alphabet, random)),
        alphabetSize: alphabet.length,
        bits: entropyBits(size, alphabet.length),
    };
}
