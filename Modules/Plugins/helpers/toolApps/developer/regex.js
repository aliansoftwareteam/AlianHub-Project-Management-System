const LIMITS = Object.freeze({ pattern: 1000, text: 100000, replacement: 1000, matches: 1000 });
const FLAGS = 'dgimsuy';

function buildRegex(pattern, flags = '') {
    const source = String(pattern === undefined || pattern === null ? '' : pattern);
    const given = String(flags || '');
    if (!source) throw new Error('Enter a pattern.');
    if (source.length > LIMITS.pattern) throw new Error(`The pattern is over ${LIMITS.pattern} characters.`);
    const bad = Array.from(given).find((flag) => !FLAGS.includes(flag));
    if (bad) throw new Error(`"${bad}" is not a flag. Use any of ${FLAGS}.`);
    if (new Set(given).size !== given.length) throw new Error('A flag is repeated.');
    try {
        return new RegExp(source, given);
    } catch (error) {
        throw new Error(`The pattern is not valid: ${error.message.replace(/^Invalid regular expression: /, '')}`);
    }
}

/* Pure and synchronous: the agent tool runs it under a vm timeout and the page in a worker, since one pattern can backtrack for ages. */
function runRegex({ pattern, flags = '', text = '', replacement, maxMatches = LIMITS.matches } = {}) {
    const input = String(text);
    if (input.length > LIMITS.text) throw new Error(`The text is over ${LIMITS.text} characters.`);
    const regex = buildRegex(pattern, flags);
    const finder = regex.global ? new RegExp(regex.source, regex.flags) : new RegExp(regex.source, `${regex.flags}g`);
    const cap = Math.max(1, Math.min(LIMITS.matches, Math.floor(Number(maxMatches)) || LIMITS.matches));
    const matches = [];
    let truncated = false;
    let found = finder.exec(input);
    while (found) {
        if (matches.length >= cap) { truncated = true; break; }
        matches.push({
            index: found.index,
            end: found.index + found[0].length,
            match: found[0],
            groups: found.slice(1).map((group) => (group === undefined ? null : group)),
            named: found.groups ? { ...found.groups } : null,
        });
        if (!regex.global) break;
        if (found[0] === '') finder.lastIndex += 1;
        found = finder.exec(input);
    }
    const result = { pattern: regex.source, flags: regex.flags, count: matches.length, truncated, matches };
    if (replacement !== undefined && replacement !== null) {
        const replacementText = String(replacement);
        if (replacementText.length > LIMITS.replacement) throw new Error(`The replacement is over ${LIMITS.replacement} characters.`);
        result.replaced = input.replace(new RegExp(regex.source, regex.flags), replacementText);
    }
    return result;
}

module.exports = { runRegex, buildRegex, LIMITS };
