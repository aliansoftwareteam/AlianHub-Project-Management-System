const ID_KEY = /^id$|_ids?$|[a-z]Ids?$/;
const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
const NAME_KEYS = Object.freeze(['title', 'name', 'subject']);
const TITLE_MAX = 120;
const ID_MAX = 200;
const TARGETS_MAX = 10;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const bare = (value) => String(value).replace(/-/g, '').toLowerCase();

const idsIn = (value, key = '') => {
    if (typeof value === 'string' || typeof value === 'number') {
        const text = String(value).trim();
        return text && text.length <= ID_MAX && (UUID.test(text) || ID_KEY.test(key)) ? [text] : [];
    }
    if (Array.isArray(value)) return value.flatMap((item) => idsIn(item, key));
    return isPlainObject(value) ? Object.entries(value).flatMap(([name, item]) => idsIn(item, name)) : [];
};

const parsed = (text) => {
    try { return JSON.parse(text); } catch (e) { return null; }
};

const nameOf = (value) => NAME_KEYS.map((key) => value[key]).find((found) => typeof found === 'string' && found.trim()) || '';

/* The name on the object that carries the id, as its own value or inside its url. */
const nameNear = (value, id) => {
    if (Array.isArray(value)) return value.map((item) => nameNear(item, id)).find(Boolean) || '';
    if (!isPlainObject(value)) return '';
    const carries = Object.values(value).some((held) => (typeof held === 'string' || typeof held === 'number') && bare(held).includes(id));
    if (carries && nameOf(value)) return nameOf(value);
    return Object.values(value).map((held) => nameNear(held, id)).find(Boolean) || '';
};

/* What a change acts on, named as the reads of this question named it. A name is empty when no read showed it. */
const targetsOf = (args, reads = []) => [...new Set(idsIn(args))].slice(0, TARGETS_MAX).map((id) => {
    const wanted = bare(id);
    const title = reads.map((entry) => nameNear(parsed(entry.detail), wanted)).find(Boolean) || '';
    return { id, title: title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) };
});

module.exports = { targetsOf };
