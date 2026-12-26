const { validateManifest, isCompatible, VALID_PERMISSIONS, VALID_CATEGORIES } = require('../Modules/Plugins/helpers/manifest');

const base = () => ({
    id: 'test-plugin',
    name: 'Test Plugin',
    version: '1.0.0',
});

describe('validateManifest', () => {
    it('accepts a minimal valid manifest', () => {
        const { valid, errors } = validateManifest(base());
        expect(valid).toBe(true);
        expect(errors).toHaveLength(0);
    });

    it('rejects null', () => {
        const { valid, errors } = validateManifest(null);
        expect(valid).toBe(false);
        expect(errors).toContain('Manifest must be a JSON object');
    });

    it('rejects a missing id', () => {
        const m = base();
        delete m.id;
        expect(validateManifest(m).valid).toBe(false);
    });

    it('rejects an id with uppercase letters', () => {
        expect(validateManifest({ ...base(), id: 'Bad-Name' }).valid).toBe(false);
    });

    it('rejects an invalid semver version', () => {
        expect(validateManifest({ ...base(), version: 'nope' }).valid).toBe(false);
    });

    it('rejects an invalid minAppVersion', () => {
        expect(validateManifest({ ...base(), minAppVersion: 'nope' }).valid).toBe(false);
    });

    it('rejects unknown permissions', () => {
        const { valid, errors } = validateManifest({ ...base(), permissions: ['fly:high'] });
        expect(valid).toBe(false);
        expect(errors[0]).toMatch(/Unknown permissions/);
    });

    it('accepts all known permissions', () => {
        expect(validateManifest({ ...base(), permissions: VALID_PERMISSIONS }).valid).toBe(true);
    });

    it('rejects an unknown category', () => {
        expect(validateManifest({ ...base(), category: 'magic' }).valid).toBe(false);
    });

    it('accepts all known categories', () => {
        VALID_CATEGORIES.forEach((c) => {
            expect(validateManifest({ ...base(), category: c }).valid).toBe(true);
        });
    });

    it('rejects pluginType "app" without a sidebar entry', () => {
        const { valid, errors } = validateManifest({ ...base(), pluginType: 'app' });
        expect(valid).toBe(false);
        expect(errors).toContain('Standalone apps must declare a sidebar entry');
    });

    it('accepts pluginType "app" with a valid sidebar', () => {
        const m = { ...base(), pluginType: 'app', sidebar: { label: 'Tools', icon: 'wrench' } };
        expect(validateManifest(m).valid).toBe(true);
    });

    it('rejects unknown hook events', () => {
        const { valid, errors } = validateManifest({ ...base(), hooks: ['user.deleted'] });
        expect(valid).toBe(false);
        expect(errors[0]).toMatch(/Unknown hook events/);
    });

    it('rejects sidebar missing label', () => {
        expect(validateManifest({ ...base(), sidebar: { icon: 'x' } }).valid).toBe(false);
    });

    it('rejects widgets missing key or label', () => {
        const { valid, errors } = validateManifest({ ...base(), widgets: [{ key: 'w1' }] });
        expect(valid).toBe(false);
        expect(errors[0]).toMatch(/widgets\[0\].label is required/);
    });

    it('accepts an https appUrl, and http only on localhost', () => {
        for (const appUrl of ['https://apps.example.test/board', 'http://localhost:5173/', 'http://127.0.0.1:4200/app.html']) {
            expect(validateManifest({ ...base(), appUrl }).valid).toBe(true);
        }
    });

    it('rejects an appUrl that would run as AlianHub or leave TLS off', () => {
        for (const appUrl of ['javascript:alert(1)', 'data:text/html,<script>1</script>', 'http://apps.example.test/', '/relative', 'https://user:pw@apps.example.test/', 42]) {
            const { valid, errors } = validateManifest({ ...base(), appUrl });
            expect(valid).toBe(false);
            expect(errors).toContain('appUrl must be an https URL (http only on localhost)');
        }
    });

    it('accepts a changelog of versioned entries and refuses anything else', () => {
        expect(validateManifest({ ...base(), changelog: [{ version: '1.0.0', date: '2026-12-01', changes: 'First release.' }] }).valid).toBe(true);
        for (const changelog of ['notes', [{ version: 'one', changes: 'x' }], [{ version: '1.0.0' }], [{ version: '1.0.0', changes: 'x', date: 5 }], [null]]) {
            expect(validateManifest({ ...base(), changelog }).valid).toBe(false);
        }
    });

    it('collects multiple errors at once', () => {
        const { errors } = validateManifest({ version: 'bad' });
        expect(errors.length).toBeGreaterThanOrEqual(2);
    });
});

describe('screenshots, release date and tags', () => {
    const errorsOf = (extra) => validateManifest({ ...base(), ...extra }).errors;

    it('accepts https screenshots and paths on this server, with optional captions', () => {
        expect(errorsOf({ screenshots: [{ url: 'https://cdn.example/a.png', caption: 'Board' }, { url: '/marketplace/screenshots/a.jpg' }, { url: 'http://localhost:3000/a.png' }] })).toEqual([]);
    });

    it('refuses other hosts over http, protocol-relative and script URLs, long captions and too many shots', () => {
        ['http://cdn.example/a.png', '//cdn.example/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA', '/\\evil', ''].forEach((url) => {
            expect(errorsOf({ screenshots: [{ url }] })).toEqual([expect.stringMatching(/^screenshots\[0\]\.url/)]);
        });
        expect(errorsOf({ screenshots: [{ url: '/a.png', caption: 'x'.repeat(201) }] })).toEqual([expect.stringMatching(/caption/)]);
        expect(errorsOf({ screenshots: Array.from({ length: 9 }, () => ({ url: '/a.png' })) })).toEqual([expect.stringMatching(/at most 8/)]);
        expect(errorsOf({ screenshots: 'a.png' })).toHaveLength(1);
    });

    it('takes a release date written YYYY-MM-DD, and tags as text', () => {
        expect(errorsOf({ releasedAt: '2026-12-18', tags: ['image', 'photo'] })).toEqual([]);
        expect(errorsOf({ releasedAt: '18/12/2026' })).toEqual(['releasedAt must be a date written YYYY-MM-DD']);
        expect(errorsOf({ releasedAt: '2026-02-31x' })).toHaveLength(1);
        expect(errorsOf({ tags: 'image' })).toEqual(['tags must be an array of strings']);
    });
});

describe('isCompatible', () => {
    it('returns true when no minAppVersion is set', () => {
        expect(isCompatible(undefined, '14.36.0')).toBe(true);
    });

    it('returns true when the app meets the minimum', () => {
        expect(isCompatible('14.0.0', '14.36.0')).toBe(true);
    });

    it('returns true for an exact match', () => {
        expect(isCompatible('14.36.0', '14.36.0')).toBe(true);
    });

    it('returns false when the app is below the minimum', () => {
        expect(isCompatible('15.0.0', '14.36.0')).toBe(false);
    });

    it('handles pre-release versions via coerce', () => {
        expect(isCompatible('14.0.0', '14.36.0-beta.59')).toBe(true);
    });
});
