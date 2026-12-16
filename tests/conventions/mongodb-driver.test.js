/* CVE-2026-126837 is fixed only from driver 7.8.0, and a package that bundles its own older
 * driver brings the vulnerable copy back into the image without touching package.json. */
const MIN = [7, 8, 0];

const driverCopies = (lockPackages) => Object.entries(lockPackages)
    .filter(([key]) => /(^|\/)node_modules\/mongodb$/.test(key))
    .map(([key, entry]) => ({ path: key, version: entry.version }));

const atLeast = (version, min) => {
    const parts = String(version).split('-')[0].split('.').map(Number);
    for (let i = 0; i < min.length; i += 1) {
        if ((parts[i] || 0) !== min[i]) return (parts[i] || 0) > min[i];
    }
    return true;
};

const problemsOf = (lockPackages) => {
    const copies = driverCopies(lockPackages);
    const problems = [];
    if (copies.length !== 1) problems.push(`${copies.length} copies: ${copies.map((c) => `${c.path}@${c.version}`).join(', ')}`);
    copies.filter((c) => !atLeast(c.version, MIN)).forEach((c) => problems.push(`${c.path}@${c.version} is below ${MIN.join('.')}`));
    return problems;
};

describe('MongoDB driver', () => {
    it('installs exactly one driver, 7.8.0 or later', () => {
        expect(problemsOf(require('../../package-lock.json').packages)).toEqual([]);
    });

    it('flags a bundled second copy and an old version', () => {
        expect(problemsOf({
            'node_modules/mongodb': { version: '7.9.1' },
            'node_modules/some-scheduler/node_modules/mongodb': { version: '4.17.2' },
        })).toEqual([
            '2 copies: node_modules/mongodb@7.9.1, node_modules/some-scheduler/node_modules/mongodb@4.17.2',
            'node_modules/some-scheduler/node_modules/mongodb@4.17.2 is below 7.8.0',
        ]);
        expect(problemsOf({ 'node_modules/mongodb': { version: '7.7.9' } })).toEqual(['node_modules/mongodb@7.7.9 is below 7.8.0']);
        expect(problemsOf({ 'node_modules/mongodb': { version: '7.10.0' } })).toEqual([]);
    });
});
