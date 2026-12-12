const { searchPlugins, getPluginById, publishPlugin, getCatalog } = require('../registry/pluginCatalog');

beforeEach(() => {
    const catalog = getCatalog();
    catalog.length = 0;

    catalog.push(
        { pluginId: 'pdf-tools', name: 'PDF Tools', description: 'Work with PDFs', category: 'tools', tags: ['pdf'], featured: true },
        { pluginId: 'time-track', name: 'Time Tracking', description: 'Track hours', category: 'productivity', tags: ['time'], featured: false },
    );
});

describe('searchPlugins', () => {
    it('returns all plugins without filters', () => {
        expect(searchPlugins()).toHaveLength(2);
    });

    it('filters by name substring', () => {
        const results = searchPlugins({ search: 'pdf' });
        expect(results).toHaveLength(1);
        expect(results[0].pluginId).toBe('pdf-tools');
    });

    it('filters by description substring', () => {
        const results = searchPlugins({ search: 'hours' });
        expect(results).toHaveLength(1);
        expect(results[0].pluginId).toBe('time-track');
    });

    it('filters by tag', () => {
        const results = searchPlugins({ search: 'time' });
        expect(results).toHaveLength(1);
    });

    it('filters by category', () => {
        expect(searchPlugins({ category: 'tools' })).toHaveLength(1);
    });

    it('filters by featured', () => {
        expect(searchPlugins({ featured: true })).toHaveLength(1);
    });

    it('combines search + category', () => {
        expect(searchPlugins({ search: 'pdf', category: 'productivity' })).toHaveLength(0);
    });
});

describe('getPluginById', () => {
    it('returns a plugin by id', () => {
        expect(getPluginById('pdf-tools').name).toBe('PDF Tools');
    });

    it('returns null for unknown id', () => {
        expect(getPluginById('nope')).toBeNull();
    });
});

describe('publishPlugin', () => {
    it('adds a new plugin to the catalog', () => {
        const entry = publishPlugin({ id: 'new-one', name: 'New', version: '1.0.0' });
        expect(entry.pluginId).toBe('new-one');
        expect(getCatalog().find(p => p.pluginId === 'new-one')).toBeTruthy();
    });

    it('updates an existing plugin', () => {
        publishPlugin({ id: 'pdf-tools', name: 'PDF Tools v2', version: '2.0.0' });
        expect(getPluginById('pdf-tools').name).toBe('PDF Tools v2');
    });

    it('rejects an invalid manifest', () => {
        expect(() => publishPlugin({ id: 'BAD' })).toThrow(/Invalid manifest/);
    });
});
