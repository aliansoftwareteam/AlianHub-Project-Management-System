const LIMITS = Object.freeze({ pattern: 1000, text: 100000, replacement: 1000, matches: 1000, output: 5000000 });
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

const TOKEN = /\$(?:([$&`'])|(\d{1,2})|<([^>]*)>)/g;

/* Expands $&, $1, $<name> and the rest by hand, so the size can be checked as it grows: past V8's array limit
 * String.replace ends the whole process with a fatal error that no try/catch or vm timeout sees. */
function replaceWithin(input, regex, template) {
    let size = input.length;
    const grow = (piece) => {
        size += piece.length;
        if (size > LIMITS.output) throw new Error(`The replaced text would be over ${LIMITS.output} characters.`);
        return piece;
    };
    return input.replace(regex, (...args) => {
        const named = typeof args[args.length - 1] === 'object' ? args.pop() : null;
        args.pop();
        const offset = args.pop();
        const [match, ...groups] = args;
        const numbered = (digits) => {
            const two = Number(digits);
            if (two >= 1 && two <= groups.length) return groups[two - 1] || '';
            const one = Number(digits[0]);
            return digits.length === 2 && one >= 1 && one <= groups.length ? (groups[one - 1] || '') + digits[1] : null;
        };
        const expanded = template.replace(TOKEN, (token, symbol, digits, name) => {
            if (symbol === '$') return '$';
            if (symbol === '&') return grow(match);
            if (symbol === '`') return grow(input.slice(0, offset));
            if (symbol === "'") return grow(input.slice(offset + match.length));
            const value = digits ? numbered(digits) : named && (named[name] || '');
            return value === null ? token : grow(value);
        });
        return grow(expanded);
    });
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
    let captured = 0;
    let found = finder.exec(input);
    while (found) {
        captured += found.reduce((sum, part) => sum + (part ? part.length : 0), 0);
        if (matches.length >= cap || captured > LIMITS.output) { truncated = true; break; }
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
        result.replaced = replaceWithin(input, new RegExp(regex.source, regex.flags), replacementText);
    }
    return result;
}

module.exports = { runRegex, buildRegex, LIMITS };
