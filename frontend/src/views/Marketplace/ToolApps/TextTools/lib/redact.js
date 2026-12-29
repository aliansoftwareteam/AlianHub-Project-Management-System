import { PATTERNS, isPhone } from './extract';
import { buildPattern } from './replace';

export const MASK_STYLES = ['block', 'label', 'stars'];

const masker = (style, label) => (match) => {
    if (style === 'label') return `[${label}]`;
    const glyph = style === 'stars' ? '*' : '█';
    return match.replace(/[^\s@.]/gu, glyph);
};

export function parseWordList(text) {
    return [...new Set(String(text || '').split(/[\n,]/).map((word) => word.trim()).filter(Boolean))];
}

/* `labels` names what each match becomes in label style, so the caller can pass translated words. */
export function redact(text, { emails = true, phones = true, words = [], style = 'block', caseSensitive = false, labels = {} } = {}) {
    let out = String(text || '');
    const counts = { emails: 0, phones: 0, words: 0 };
    const run = (key, pattern, label) => {
        out = out.replace(pattern, (match) => {
            counts[key]++;
            return masker(style, label)(match);
        });
    };
    if (emails) run('emails', new RegExp(PATTERNS.emails.source, 'gu'), labels.email || 'email');
    if (phones) {
        out = out.replace(new RegExp(PATTERNS.phones.source, 'gu'), (match) => {
            if (!isPhone(match)) return match;
            counts.phones++;
            return masker(style, labels.phone || 'phone')(match);
        });
    }
    for (const word of words) run('words', buildPattern(word, { wholeWord: true, caseSensitive }), labels.word || 'redacted');
    return { result: out, counts };
}
