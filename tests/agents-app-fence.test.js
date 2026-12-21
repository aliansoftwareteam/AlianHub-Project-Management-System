/* AlianHub Agents, test 3: the folder fence's hook refuses every attack on the list, against a real folder with real links. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { decide } = require('../agents-app/spikes/test-3-folder/fence-hook');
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
