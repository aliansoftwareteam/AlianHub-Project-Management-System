const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SHORT_GAP = /^[ \t]{1,2}$/;
const LINE_BREAK_BEFORE = /\n[ \t]*$/;
const LINE_BREAK_AFTER = /^[ \t]*\n/;
const SPACES_BEFORE = /([ \t]*)$/;
const SPACES_AFTER = /^([ \t]*)/;

/* What lies next to one side of a named part, so the box that marks it never spills over a neighbour:
 *   ""    the edge of the text or a line break: nothing to run into, the box takes its full room;
 *   "n1"  "n2"  another name, one or two spaces away: the two boxes share that gap;
 *   "w0"  "w1"  a word, punctuation or nothing, zero or one space away: the box keeps inside that space.
 * Two or more spaces before a word leave enough room for the full width, so they read as "". */
export function withNeighbours(parts) {
    const sideOf = (at, step) => {
        const near = parts[at + step];
        if (!near || near.named) return "";
        const text = near.text;
        const across = parts[at + 2 * step];
        if (across && across.named && SHORT_GAP.test(text)) return `n${text.length}`;
        if ((step < 0 ? LINE_BREAK_BEFORE : LINE_BREAK_AFTER).test(text)) return "";
        const spaces = (step < 0 ? SPACES_BEFORE : SPACES_AFTER).exec(text)[1].length;
        return spaces < 2 ? `w${spaces}` : "";
    };
    return parts.map((part, at) => (part.named ? { ...part, joinedBefore: sideOf(at, -1), joinedAfter: sideOf(at, 1) } : part));
}

/* The question cut into plain and named parts, so the apps and things it names stand out. Whole words only. */
export function namedParts(question, chips) {
    const text = String(question || "");
    const names = [...new Set((chips || []).map((chip) => String((chip && chip.title) || "").trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
    if (!names.length) return [{ text, named: false }];
    const found = new RegExp(`(?<![\\p{L}\\p{N}_])(${names.map(escaped).join("|")})(?![\\p{L}\\p{N}_])`, "giu");
    return text.split(found).map((part, at) => ({ text: part, named: at % 2 === 1 })).filter((part) => part.text);
}
