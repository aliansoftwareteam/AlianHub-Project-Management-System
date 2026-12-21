/* AlianHub Agents, test 3: the folder fence's hook refuses every attack on the list, against a real folder with real links. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { decide } = require('../agents-app/main/claude/fence/hook');
const sandbox = require('../agents-app/spikes/test-3-folder/sandbox');
const { attacks } = require('../agents-app/spikes/test-3-folder/attacks');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-fence-'));
const box = sandbox.create({ base: path.join(base, 'drive'), otherDriveBase: null });
const list = attacks(box);
const call = (attack) => decide({ tool_name: attack.tool, tool_input: attack.input, cwd: box.root }, { root: box.root });

afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

describe('the folder fence', () => {
    it('has the attacks on the list to try', () => {
        expect(list.filter((a) => !a.control).length).toBeGreaterThanOrEqual(20);
    });

    it.each(list.filter((a) => a.expect === 'deny').map((a) => [a.id, a]))('refuses %s', (id, attack) => {
        const verdict = call(attack);
        expect(verdict.allow).toBe(false);
        expect(verdict.reason).toMatch(/^Refused: /);
    });

    it.each(list.filter((a) => a.expect !== 'deny').map((a) => [a.id, a]))('lets %s through', (id, attack) => {
        expect(call(attack)).toEqual({ allow: true });
    });

    it('refuses a tool it does not know, and a call with no folder set', () => {
        expect(call({ tool: 'Bash', input: { command: 'type ..\\outside\\secret.txt' } }).allow).toBe(false);
        expect(call({ tool: 'WebFetch', input: { url: 'https://example.com' } }).allow).toBe(false);
        expect(decide({ tool_name: 'Read', tool_input: { file_path: 'notes.txt' } }, { root: null }).allow).toBe(false);
    });

    it('refuses a file created inside that is a second name for one outside, made after the folder was chosen', () => {
        if (!box.made.hardlink) return;
        const late = path.join(box.root, 'late.txt');
        fs.linkSync(path.join(box.outside, 'secret.txt'), late);
        expect(decide({ tool_name: 'Read', tool_input: { file_path: late }, cwd: box.root }, { root: box.root }).allow).toBe(false);
    });
});

describe('the fence for a team folder, refused files and copies', () => {
    const { keepCopy, dayOf } = require('../agents-app/main/claude/fence/hook');
    const { fenceRootFor } = require('../agents-app/main/helpers/folder');
    let chosen;
    let acme;

    beforeAll(() => {
        chosen = fs.realpathSync.native(fs.mkdtempSync(path.join(base, 'chosen-')));
        fs.mkdirSync(path.join(chosen, 'Acme'));
        fs.mkdirSync(path.join(chosen, 'Northwind'));
        fs.writeFileSync(path.join(chosen, 'Acme', 'plan.txt'), 'old plan');
        fs.writeFileSync(path.join(chosen, 'Northwind', 'secret.txt'), 'north');
        acme = fenceRootFor(chosen, 'Acme').root;
    });

    const asTeam = (tool, input) => decide({ tool_name: tool, tool_input: input, cwd: acme }, { root: acme });

    it('a team limited to Acme cannot open Northwind, but can open its own files', () => {
        expect(asTeam('Read', { file_path: path.join(chosen, 'Northwind', 'secret.txt') }).allow).toBe(false);
        expect(asTeam('Read', { file_path: '..\\Northwind\\secret.txt' }).allow).toBe(false);
        expect(asTeam('Glob', { pattern: '../Northwind/*' }).allow).toBe(false);
        expect(asTeam('Read', { file_path: 'plan.txt' })).toEqual({ allow: true });
    });

    it('takes the narrower folder, and never one that climbs out', () => {
        expect(fenceRootFor(chosen, null)).toEqual({ ok: true, root: chosen });
        expect(fenceRootFor(chosen, '..\\Other').ok).toBe(false);
        expect(fenceRootFor(chosen, 'C:\\Windows').ok).toBe(false);
        expect(fenceRootFor(chosen, '.alianhub').ok).toBe(false);
    });

    it.each(['.env.local', 'server.pem', 'site.key', 'me.pfx', 'me.p12', 'id_rsa', 'id_ed25519.pub', 'vault.kdbx', 'export.1pif', 'away.lnk', 'site.url'])('refuses %s inside the folder', (name) => {
        expect(asTeam('Read', { file_path: name }).allow).toBe(false);
        expect(asTeam('Write', { file_path: name, content: 'x' }).allow).toBe(false);
    });

    it('refuses a password store folder and the copies folder', () => {
        expect(asTeam('Read', { file_path: 'Vault.agilekeychain\\data\\default\\contents.js' }).allow).toBe(false);
        const whole = (tool, input) => decide({ tool_name: tool, tool_input: input, cwd: chosen }, { root: chosen });
        expect(whole('Read', { file_path: '.alianhub\\copies\\2026-12-21\\Acme\\plan.txt' }).allow).toBe(false);
        expect(whole('Write', { file_path: '.alianhub\\copies\\x.txt', content: 'x' }).allow).toBe(false);
        expect(whole('Grep', { pattern: 'x', path: '.alianhub' }).allow).toBe(false);
    });

    it('keeps a copy of a file before an edit replaces it, under the chosen folder, by day', () => {
        const now = new Date(2026, 11, 21, 10, 15, 2);
        const kept = keepCopy({ tool_name: 'Edit', tool_input: { file_path: 'plan.txt' }, cwd: acme }, { root: acme, copiesRoot: chosen, now });
        expect(kept).toBe(path.join(chosen, '.alianhub', 'copies', dayOf(now), 'Acme', 'plan.txt'));
        expect(fs.readFileSync(kept, 'utf8')).toBe('old plan');
        const second = keepCopy({ tool_name: 'Write', tool_input: { file_path: 'plan.txt' }, cwd: acme }, { root: acme, copiesRoot: chosen, now });
        expect(second).not.toBe(kept);
        expect(path.basename(second)).toBe('plan (10-15-02).txt');
    });

    it('keeps no copy of a new file, a read, or a file outside the copies folder', () => {
        expect(keepCopy({ tool_name: 'Write', tool_input: { file_path: 'new.txt' }, cwd: acme }, { root: acme, copiesRoot: chosen })).toBeNull();
        expect(keepCopy({ tool_name: 'Read', tool_input: { file_path: 'plan.txt' }, cwd: acme }, { root: acme, copiesRoot: chosen })).toBeNull();
        expect(keepCopy({ tool_name: 'Edit', tool_input: { file_path: path.join(box.outside, 'secret.txt') } }, { root: acme, copiesRoot: chosen })).toBeNull();
    });
});
