/* Shared with the web app through the @pluginCatalog alias, so the Marketplace screen and
 * GET /api/v2/registry/plugins agree on what a search matches and in which order. */

const PLUGIN_CATEGORIES = Object.freeze([
    { key: 'productivity', icon: 'checkSquare' },
    { key: 'reporting', icon: 'reports' },
    { key: 'integrations', icon: 'integrations' },
    { key: 'communication', icon: 'chat' },
    { key: 'design', icon: 'palette' },
    { key: 'development', icon: 'codeIcon' },
    { key: 'analytics', icon: 'barChart' },
    { key: 'automation', icon: 'automations' },
    { key: 'tools', icon: 'widgets' },
    { key: 'other', icon: 'extension' },
]);

const CATEGORY_KEYS = Object.freeze(PLUGIN_CATEGORIES.map((c) => c.key));
const SORTS = Object.freeze(['relevance', 'newest', 'installs', 'name']);
const NEW_FOR_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const wordsOf = (search) => lower(search).split(/\s+/).filter(Boolean);
const byName = (a, b) => lower(a.name).localeCompare(lower(b.name));

/* Every word must appear somewhere; where it appears decides the weight. 0 means no match. */
function matchScore(entry, search) {
    const words = wordsOf(search);
    if (!words.length) return 1;
    const name = lower(entry.name);
    const nameWords = name.split(/[^a-z0-9]+/).filter(Boolean);
    const tags = (Array.isArray(entry.tags) ? entry.tags : []).map(lower);
    const author = lower(entry.author);
    const description = lower(entry.description);
    let total = 0;
    for (const word of words) {
        let score = 0;
        if (name === word) score = 100;
        else if (name.startsWith(word)) score = 60;
        else if (nameWords.some((w) => w.startsWith(word))) score = 40;
        else if (name.includes(word)) score = 30;
        else if (tags.includes(word)) score = 25;
        else if (tags.some((t) => t.includes(word))) score = 15;
        else if (author.includes(word)) score = 10;
        else if (description.includes(word)) score = 5;
        if (!score) return 0;
        total += score;
    }
    return total;
}

function releasedAt(entry) {
    const time = Date.parse(entry.releasedAt || entry.createdAt || '');
    return Number.isNaN(time) ? 0 : time;
}

function isNew(entry, now = Date.now()) {
    const time = releasedAt(entry);
    return time > 0 && time <= now && now - time <= NEW_FOR_DAYS * DAY_MS;
}

const featuredFirst = (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured));

const COMPARE = {
    newest: (a, b) => releasedAt(b) - releasedAt(a) || byName(a, b),
    installs: (a, b) => (b.installCount || 0) - (a.installCount || 0) || byName(a, b),
    name: byName,
};

function queryCatalog(entries, { search = '', category = '', featured = false, sort = 'relevance' } = {}) {
    const scored = [];
    for (const entry of entries || []) {
        if (category && entry.category !== category) continue;
        if (featured && !entry.featured) continue;
        const score = matchScore(entry, search);
        if (score) scored.push({ entry, score });
    }
    const compare = COMPARE[sort]
        ? (a, b) => COMPARE[sort](a.entry, b.entry)
        : (a, b) => b.score - a.score || featuredFirst(a.entry, b.entry) || byName(a.entry, b.entry);
    return scored.sort(compare).map(({ entry }) => entry);
}

function categoryCounts(entries) {
    const counts = Object.fromEntries(CATEGORY_KEYS.map((key) => [key, 0]));
    for (const entry of entries || []) {
        counts[CATEGORY_KEYS.includes(entry.category) ? entry.category : 'other'] += 1;
    }
    return counts;
}

module.exports = { PLUGIN_CATEGORIES, CATEGORY_KEYS, SORTS, NEW_FOR_DAYS, matchScore, releasedAt, isNew, queryCatalog, categoryCounts };
