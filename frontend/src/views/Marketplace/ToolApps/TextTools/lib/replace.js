const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function buildPattern(find, { regex = false, caseSensitive = false, wholeWord = false } = {}) {
    if (!find) return null;
    let source = regex ? find : escapeRegex(find);
    if (wholeWord) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
    return new RegExp(source, `g${caseSensitive ? '' : 'i'}${regex ? 'm' : ''}u`);
}

/* Answers { result, count }, or { error } for a pattern that does not compile. Regex mode keeps $1-style references. */
export function findReplace(text, find, replacement = '', options = {}) {
    const input = String(text || '');
    let pattern;
    try {
        pattern = buildPattern(find, options);
    } catch (error) {
        return { error: error.message, result: input, count: 0 };
    }
    if (!pattern) return { result: input, count: 0 };
    const count = [...input.matchAll(pattern)].length;
    const result = options.regex
        ? input.replace(pattern, replacement)
        : input.replace(pattern, () => replacement);
    return { result, count };
}
