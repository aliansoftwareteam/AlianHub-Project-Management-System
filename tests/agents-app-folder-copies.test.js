/* AlianHub Agents: the chosen folder is checked, earlier versions are listed and put back, and old copies go after 30 days. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkFolder, cloudOf, shortName } = require('../agents-app/main/helpers/folder');
const { listCopies, restoreCopy, pruneCopies, originalName, resolveCopy } = require('../agents-app/main/helpers/copies');
const { keepCopy } = require('../agents-app/main/claude/fence/hook');

let dir;
beforeEach(() => { dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ah-copies-'))); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('the chosen folder', () => {
    it('must exist and be a folder', () => {
        expect(checkFolder(dir)).toEqual({ ok: true, reason: null, cloud: null });
        expect(checkFolder(path.join(dir, 'moved')).reason).toBe('missing');
        expect(checkFolder(null).reason).toBe('missing');
        fs.writeFileSync(path.join(dir, 'a.txt'), 'x');
        expect(checkFolder(path.join(dir, 'a.txt')).reason).toBe('notFolder');
    });

    it('must take a new file', () => {
        const fakeFs = { statSync: () => ({ isDirectory: () => true }), writeFileSync: () => { throw new Error('EPERM'); }, unlinkSync: () => {} };
        expect(checkFolder(dir, { fs: fakeFs }).reason).toBe('notWritable');
    });

    it('says when it is in OneDrive or Google Drive', () => {
        expect(cloudOf('C:\\Users\\anna\\OneDrive - Acme\\Clients', {})).toBe('onedrive');
        const synced = path.resolve('/Users/anna/Sync');
        expect(cloudOf(path.join(synced, 'Clients'), { OneDrive: synced })).toBe('onedrive');
        expect(cloudOf('G:\\My Drive\\Clients', {})).toBe('googledrive');
        expect(cloudOf('D:\\Work\\Clients', {})).toBeNull();
        expect(shortName('C:\\Users\\anna\\Documents\\Clients')).toBe('Documents, Clients');
    });
});

describe('earlier versions', () => {
    const write = (rel, text) => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    };

    it('lists the copies kept before a change and puts one back with one call, keeping what was there', () => {
        write(path.join('Acme', 'offer.txt'), 'first');
        keepCopy({ tool_name: 'Edit', tool_input: { file_path: path.join(dir, 'Acme', 'offer.txt') } }, { root: dir, copiesRoot: dir, now: new Date(2026, 11, 20, 9, 0, 0) });
        write(path.join('Acme', 'offer.txt'), 'changed by an agent');
        const list = listCopies(dir);
        expect(list).toHaveLength(1);
        expect(list[0]).toEqual(expect.objectContaining({ day: '2026-12-20', file: path.join('Acme', 'offer.txt') }));
        expect(restoreCopy(dir, list[0].id, { now: new Date(2026, 11, 21, 11, 0, 0) })).toEqual({ ok: true, file: path.join('Acme', 'offer.txt') });
        expect(fs.readFileSync(path.join(dir, 'Acme', 'offer.txt'), 'utf8')).toBe('first');
        const after = listCopies(dir);
        expect(after).toHaveLength(2);
        const undo = after.find((c) => c.day === '2026-12-21');
        expect(fs.readFileSync(path.join(dir, '.alianhub', 'copies', '2026-12-21', 'Acme', 'offer.txt'), 'utf8')).toBe('changed by an agent');
        expect(undo.file).toBe(path.join('Acme', 'offer.txt'));
    });

    it('puts a later copy of the same day back under the file\'s own name', () => {
        expect(originalName('offer (10-15-02).txt')).toBe('offer.txt');
        expect(originalName('offer (10-15-02-1).txt')).toBe('offer.txt');
        expect(resolveCopy(dir, '2026-12-21/Acme/offer (10-15-02).txt').target).toBe(path.join(dir, 'Acme', 'offer.txt'));
    });

    it('refuses an id that climbs out or names no copy', () => {
        expect(resolveCopy(dir, '2026-12-21/../../outside.txt')).toBeNull();
        expect(resolveCopy(dir, '../x/y')).toBeNull();
        expect(resolveCopy(dir, 'nope')).toBeNull();
        expect(restoreCopy(dir, '2026-12-21/none.txt')).toEqual({ ok: false, reason: 'unknown' });
    });

    it('deletes whole days of copies older than 30 days', () => {
        write(path.join('.alianhub', 'copies', '2026-11-01', 'a.txt'), 'old');
        write(path.join('.alianhub', 'copies', '2026-12-01', 'b.txt'), 'new');
        expect(pruneCopies(dir, { now: new Date(2026, 11, 21).getTime() })).toBe(1);
        expect(fs.existsSync(path.join(dir, '.alianhub', 'copies', '2026-11-01'))).toBe(false);
        expect(fs.existsSync(path.join(dir, '.alianhub', 'copies', '2026-12-01', 'b.txt'))).toBe(true);
    });
});
