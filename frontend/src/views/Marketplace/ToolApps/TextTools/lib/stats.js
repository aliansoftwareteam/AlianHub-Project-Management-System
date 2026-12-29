const READ_WPM = 230;
const SPEAK_WPM = 140;

const WORD = /[\p{L}\p{N}]+(?:['’\-.][\p{L}\p{N}]+)*/gu;
const SENTENCE_END = /[^.!?…。！？]+(?:[.!?…。！？]+|$)/gu;

const countMatches = (text, re) => (text.match(re) || []).length;

export function countWords(text) {
    return countMatches(String(text || ''), WORD);
}

export function countSentences(text) {
    const parts = String(text || '').match(SENTENCE_END) || [];
    return parts.filter((part) => /[\p{L}\p{N}]/u.test(part)).length;
}

export function textStats(input) {
    const text = String(input || '');
    const words = countWords(text);
    const graphemes = typeof Intl !== 'undefined' && Intl.Segmenter
        ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length
        : [...text].length;
    return {
        characters: graphemes,
        charactersNoSpaces: [...text.replace(/\s/g, '')].length,
        words,
        sentences: countSentences(text),
        paragraphs: text.split(/\n\s*\n/).filter((block) => block.trim()).length,
        lines: text ? text.split(/\r\n|\r|\n/).length : 0,
        readingMinutes: words ? Math.max(1, Math.ceil(words / READ_WPM)) : 0,
        speakingMinutes: words ? Math.max(1, Math.ceil(words / SPEAK_WPM)) : 0,
    };
}

export function topWords(input, limit = 10, minLength = 3) {
    const counts = new Map();
    for (const word of String(input || '').toLowerCase().match(WORD) || []) {
        if ([...word].length < minLength) continue;
        counts.set(word, (counts.get(word) || 0) + 1);
    }
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limit)
        .map(([word, count]) => ({ word, count }));
}
