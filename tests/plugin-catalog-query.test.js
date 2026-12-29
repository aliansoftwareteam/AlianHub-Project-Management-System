const { PLUGIN_CATEGORIES, CATEGORY_KEYS, SORTS, matchScore, isNew, queryCatalog, categoryCounts, installsOf } = require('../Modules/Plugins/helpers/catalogQuery');
const fs = require('fs');
const path = require('path');
const { VALID_CATEGORIES, validateManifest } = require('../Modules/Plugins/helpers/manifest');
const { SEED_PLUGINS } = require('../Modules/Plugins/registry/seed');

const NOW = Date.parse('2026-12-23T12:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const entries = [
    { pluginId: 'pdf', name: 'PDF Tools', description: 'Merge and split documents', author: 'Alian Software', tags: ['pdf', 'merge'], category: 'tools', featured: true, installCount: 3, releasedAt: daysAgo(90) },
    { pluginId: 'img', name: 'Image Tools', description: 'Resize photos', author: 'Alian Software', tags: ['image', 'photo'], category: 'tools', featured: false, installCount: 9, releasedAt: daysAgo(5) },
    { pluginId: 'git', name: 'Git Sync', description: 'Link commits to tasks, merge requests too', author: 'Octo Labs', tags: ['git', 'developer'], category: 'development', featured: false, installCount: 1, createdAt: daysAgo(20) },
    { pluginId: 'old', name: 'Archive', description: 'Old reports', author: 'Someone', tags: [], category: 'mystery', featured: false, installCount: 0 },
];
const ids = (list) => list.map((p) => p.pluginId);

describe('categories', () => {
    it('are the only categories a manifest may name', () => {
        expect(VALID_CATEGORIES).toEqual(CATEGORY_KEYS);
        expect(PLUGIN_CATEGORIES.every((c) => typeof c.icon === 'string' && c.icon)).toBe(true);
    });

    it('count every entry, an unknown category under Other', () => {
        expect(categoryCounts(entries)).toMatchObject({ tools: 2, development: 1, other: 1, design: 0 });
    });
});

describe('matchScore', () => {
    it('needs every word to appear in the name, a tag, the author or the description', () => {
        expect(matchScore(entries[0], 'pdf merge')).toBeGreaterThan(0);
        expect(matchScore(entries[0], 'pdf photo')).toBe(0);
        expect(matchScore(entries[2], 'octo')).toBeGreaterThan(0);
        expect(matchScore(entries[1], 'PHOTO')).toBeGreaterThan(0);
    });

    it('weighs a name above a tag, a tag above the author, the author above the description', () => {
        const only = (field) => ({ name: 'zz', tags: [], author: '', description: '', ...field });
        const scores = [{ name: 'merge' }, { tags: ['merge'] }, { author: 'merge' }, { description: 'merge' }].map((f) => matchScore(only(f), 'merge'));
        expect([...scores].sort((a, b) => b - a)).toEqual(scores);
        expect(new Set(scores).size).toBe(4);
    });
});

describe('isNew', () => {
    it('is true for 60 days after the release date, or after the entry first appeared', () => {
        expect(isNew(entries[1], NOW)).toBe(true);
        expect(isNew(entries[2], NOW)).toBe(true);
        expect(isNew(entries[0], NOW)).toBe(false);
        expect(isNew(entries[3], NOW)).toBe(false);
        expect(isNew({ releasedAt: daysAgo(-3) }, NOW)).toBe(false);
    });
});

describe('queryCatalog', () => {
    it('keeps featured first, then A to Z, when nothing is searched', () => {
        expect(ids(queryCatalog(entries))).toEqual(['pdf', 'old', 'git', 'img']);
    });

    it('ranks a search by where it matches, and an equal match featured first', () => {
        expect(ids(queryCatalog(entries, { search: 'merge' }))).toEqual(['pdf', 'git']);
        expect(ids(queryCatalog(entries, { search: 'tools' }))).toEqual(['pdf', 'img']);
    });

    it('sorts by newest, most installed or name', () => {
        expect(ids(queryCatalog(entries, { sort: 'newest' }))).toEqual(['img', 'git', 'pdf', 'old']);
        expect(ids(queryCatalog(entries, { sort: 'installs' }))).toEqual(['img', 'pdf', 'git', 'old']);
        expect(ids(queryCatalog(entries, { sort: 'name' }))).toEqual(['old', 'git', 'img', 'pdf']);
        expect(SORTS).toEqual(['relevance', 'newest', 'installs', 'rating', 'name']);
    });

    it('sorts by rating, a few top votes behind many good ones and unrated apps last', () => {
        const rated = [
            { pluginId: 'one-five', name: 'A', rating: { average: 5, count: 1 } },
            { pluginId: 'many-good', name: 'B', rating: { average: 4.8, count: 100 } },
            { pluginId: 'unrated', name: 'C' },
            { pluginId: 'poor', name: 'D', rating: { average: 1, count: 3 } },
        ];
        expect(ids(queryCatalog(rated, { sort: 'rating' }))).toEqual(['many-good', 'one-five', 'poor', 'unrated']);
    });

    it('counts installs here or everywhere, whichever is more', () => {
        expect(installsOf({ installCount: 3, storeInstalls: 40 })).toBe(40);
        expect(installsOf({ installCount: 3 })).toBe(3);
        expect(installsOf({})).toBe(0);
    });

    it('filters by category and featured before sorting', () => {
        expect(ids(queryCatalog(entries, { category: 'tools', sort: 'installs' }))).toEqual(['img', 'pdf']);
        expect(ids(queryCatalog(entries, { featured: true }))).toEqual(['pdf']);
        expect(queryCatalog(entries, { search: 'pdf', category: 'development' })).toEqual([]);
    });
});

describe('the built-in apps in the catalogue', () => {
    it.each(SEED_PLUGINS.map((seed) => [seed.pluginId, seed]))('%s ships screenshots that exist, and a release date', (_, seed) => {
        expect(validateManifest({ ...seed, id: seed.pluginId, version: seed.latestVersion }).errors).toEqual([]);
        expect(seed.releasedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(seed.screenshots.length).toBeGreaterThan(0);
        seed.screenshots.forEach(({ url, caption }) => {
            expect(caption).toBeTruthy();
            expect(fs.existsSync(path.join(__dirname, '../frontend/public', url))).toBe(true);
        });
    });
});
