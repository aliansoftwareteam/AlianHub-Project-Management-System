/* AlianHub Agents task 143: a skill comes in from a Claude Code SKILL.md, read the way Claude Code reads it, without running or copying anything. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { MAX_BYTES, skillsFolder, parseSkillText, readSkillFile, listSkills, wordsOf } = require('../agents-app/main/helpers/claudeSkills');

const parse = (text, options) => parseSkillText(text, options).skill;
const codes = (skill) => skill.notes.map((note) => note.code);
const noteOf = (skill, code) => skill.notes.find((note) => note.code === code) || null;

let root;
const place = (...parts) => path.join(root, ...parts);
const write = (relative, content) => {
    const file = place(relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    return file;
};

beforeAll(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-claude-skills-')); });
afterAll(() => { fs.rmSync(root, { recursive: true, force: true }); });

describe('the header', () => {
    test('plain lines give the name, what it is for and when to use it', () => {
        const skill = parse('---\nname: release-notes\ndescription: Writes the notes for a release.\nwhen_to_use: When a sprint ends.\n---\nList the finished tasks.\n');
        expect(skill).toEqual({ name: 'Release notes', description: 'Writes the notes for a release.\nWhen a sprint ends.', instructions: 'List the finished tasks.', notes: [] });
    });

    test('quoted lines, single and double, keep what is inside the quotes', () => {
        const single = parse("---\nname: 'Team''s check'\ndescription: 'Use when: the board is busy' # a comment\n---\nDo it.");
        expect(single.name).toBe('Team\'s check');
        expect(single.description).toBe('Use when: the board is busy');
        const double = parse('---\nname: "Plan \\"the\\" week"\ndescription: "First line\\nSecond line, with a \\u00e9"\n---\nDo it.');
        expect(double.name).toBe('Plan "the" week');
        expect(double.description).toBe('First line\nSecond line, with a é');
    });

    test('a quoted line may go on over several lines', () => {
        expect(parse('---\ndescription: "Use after a meeting\n  to sort the notes."\n---\nDo it.').description).toBe('Use after a meeting to sort the notes.');
    });

    test('> folds its lines into one, and | keeps them as written', () => {
        const folded = parse('---\ndescription: >\n  Use after a meeting\n  to sort the notes.\n\n  Never for a stand-up.\nwhen_to_use: |-\n  After a meeting.\n  After a call.\n---\nDo it.');
        expect(folded.description).toBe('Use after a meeting to sort the notes.\nNever for a stand-up.\nAfter a meeting.\nAfter a call.');
    });

    test('a plain line may go on over indented lines, and a comment is left out', () => {
        expect(parse('---\ndescription: Use after a meeting\n  to sort the notes # not this\nname: notes # nor this\n---\nDo it.')).toMatchObject({ name: 'Notes', description: 'Use after a meeting to sort the notes' });
    });

    test('a description that is a list, not words, counts as missing', () => {
        const skill = parse('---\ndescription:\n  - one\n  - two\n---\nSort the notes.\nThen send them.');
        expect(skill.description).toBe('Sort the notes.');
        expect(codes(skill)).toEqual(['no_description']);
    });

    test('a header with no closing line is refused, and so is an empty file', () => {
        expect(parseSkillText('---\nname: notes\ndescription: Sorts notes.\n\nSort the notes.')).toEqual({ outcome: 'refused', reason: 'header_open' });
        expect(parseSkillText('')).toEqual({ outcome: 'refused', reason: 'empty' });
        expect(parseSkillText(' \n\t\n')).toEqual({ outcome: 'refused', reason: 'empty' });
    });

    test('only a --- on the very first line starts a header, and Windows line ends and a byte-order mark are fine', () => {
        const later = parse('\n---\nname: x\n---\nDo it.', { fallback: 'later' });
        expect(later.name).toBe('Later');
        expect(codes(later)).toContain('no_header');
        expect(parse('\uFEFF---\r\nname: notes\r\ndescription: Sorts notes.\r\n---\r\nStep one.\r\nStep two.\r\n')).toEqual({ name: 'Notes', description: 'Sorts notes.', instructions: 'Step one.\nStep two.', notes: [] });
    });
});

describe('the three parts', () => {
    test('a first heading is the name, and the instructions are the rest as written', () => {
        const skill = parse('---\nname: pdf\ndescription: Reads PDFs.\n---\n\n# PDF processing guide\n\n## Read a PDF\n- Keep the page numbers.\n');
        expect(skill.name).toBe('PDF processing guide');
        expect(skill.instructions).toBe('## Read a PDF\n- Keep the page numbers.');
    });

    test('without a heading the name comes from `name`, in words, and else from the folder', () => {
        expect(parse('---\nname: daily-check\ndescription: x\n---\nDo it.').name).toBe('Daily check');
        expect(parse('---\ndescription: x\n---\nDo it.', { fallback: 'plan_the_week' }).name).toBe('Plan the week');
    });

    test('without a header the name comes from the folder and what it is for from the first line, as Claude Code does', () => {
        const skill = parse('Look over the board each morning.\n\nOpen the board.\nFlag what is stuck.', { fallback: 'daily-check' });
        expect(skill).toMatchObject({ name: 'Daily check', description: 'Look over the board each morning.', instructions: 'Open the board.\nFlag what is stuck.' });
        expect(skill.notes).toEqual([{ code: 'no_header', name: 'folder' }]);
    });

    test('a file that is not a SKILL.md takes its name from the file name instead', () => {
        expect(parse('Sort the notes.\nThen send them.', { fallback: 'notes', fallbackFrom: 'file' }).notes).toEqual([{ code: 'no_header', name: 'file' }]);
    });

    test('with a heading but no header only what it is for is noted', () => {
        const skill = parse('# Daily check\n\nLook over the board.\nOpen it.', { fallback: 'x' });
        expect(skill).toMatchObject({ name: 'Daily check', description: 'Look over the board.', instructions: 'Open it.' });
        expect(codes(skill)).toEqual(['no_description']);
    });

    test('a long part comes back whole: the form flags it, nothing is cut', () => {
        const long = 'Check every row. '.repeat(400).trim();
        expect(long.length).toBeGreaterThan(4000);
        expect(parse(`---\nname: ${'n'.repeat(120)}\ndescription: x\n---\n${long}`).instructions).toBe(long);
    });

    test('names in words', () => {
        expect(wordsOf('release-notes')).toBe('Release notes');
        expect(wordsOf('API-docs')).toBe('API docs');
        expect(wordsOf('ReleaseNotes')).toBe('ReleaseNotes');
        expect(wordsOf('  Release   notes ')).toBe('Release notes');
    });
});

describe('the notes', () => {
    test('header settings only Claude Code acts on are named as left out, in the file’s order', () => {
        const skill = parse('---\nname: pdf\ndescription: x\nmodel: opus\nlicense: MIT\nallowed-tools:\n- Read\n- Bash(python:*)\nmetadata:\n  owner: sam\n---\nDo it.');
        expect(noteOf(skill, 'settings')).toEqual({ code: 'settings', keys: ['model', 'allowed-tools'] });
    });

    test('only you could start it in Claude Code', () => {
        expect(codes(parse('---\ndescription: x\ndisable-model-invocation: true\n---\nDo it.'))).toEqual(['manual']);
        expect(codes(parse('---\ndescription: x\ndisable-model-invocation: false\n---\nDo it.'))).toEqual([]);
    });

    test('what Claude Code fills in is named, in the order it is used', () => {
        const skill = parse('---\ndescription: x\n---\nRun ${CLAUDE_SKILL_DIR}/fill.py on $ARGUMENTS, then $ARGUMENTS[0] again. It costs $5.');
        expect(noteOf(skill, 'fill_ins')).toEqual({ code: 'fill_ins', words: ['${CLAUDE_SKILL_DIR}', '$ARGUMENTS', '$ARGUMENTS[0]'], more: 0 });
    });

    test('$1 and named arguments count only when the header declares arguments', () => {
        const named = parse('---\ndescription: x\narguments: [issue, branch]\n---\nFix $issue on $branch, see $1. Not $other.');
        expect(noteOf(named, 'fill_ins').words).toEqual(['$issue', '$branch', '$1']);
        expect(noteOf(parse('---\ndescription: x\narguments:\n  - issue\n---\nFix $issue.'), 'fill_ins').words).toEqual(['$issue']);
        expect(noteOf(parse('---\ndescription: x\narguments: issue branch\n---\nFix $issue.'), 'fill_ins').words).toEqual(['$issue']);
        expect(noteOf(parse('---\ndescription: x\n---\nFix $issue for $1.'), 'fill_ins')).toBe(null);
    });

    test('more than three fill-ins are counted, not all named', () => {
        expect(noteOf(parse('Use ${CLAUDE_A} ${CLAUDE_B} ${CLAUDE_C} ${CLAUDE_D} ${CLAUDE_E}.', { fallback: 'x' }), 'fill_ins')).toEqual({ code: 'fill_ins', words: ['${CLAUDE_A}', '${CLAUDE_B}', '${CLAUDE_C}'], more: 2 });
    });

    test('a ! line is named, and nothing runs', () => {
        expect(noteOf(parse('---\ndescription: x\n---\nThe changes: !`git log --oneline -5`\nNever `rm` anything.'), 'commands')).toEqual({ code: 'commands', words: ['!`git log --oneline -5`'], more: 0 });
    });

    test('several notes come in one order', () => {
        const skill = parse('---\nname: pdf\nmodel: opus\ndisable-model-invocation: true\n---\nRead the file.\nUse $ARGUMENTS and !`date`.');
        expect(codes(skill)).toEqual(['no_description', 'settings', 'fill_ins', 'commands', 'manual']);
    });
});

describe('reading a file', () => {
    test('a SKILL.md names its folder and the other files kept beside it', () => {
        const file = write('one/pdf/SKILL.md', '---\nname: pdf\ndescription: Reads PDFs.\nallowed-tools: Read\n---\nUse $ARGUMENTS.\n');
        write('one/pdf/forms.md', 'x');
        write('one/pdf/reference.md', 'x');
        write('one/pdf/scripts/fill_form.py', 'x');
        write('one/pdf/scripts/deep/too-deep.py', 'x');
        write('one/pdf/.hidden', 'x');
        const read = readSkillFile({ file });
        expect(read.outcome).toBe('ok');
        expect(read.skill).toMatchObject({ name: 'Pdf', description: 'Reads PDFs.', instructions: 'Use $ARGUMENTS.', file: path.join('pdf', 'SKILL.md') });
        expect(read.skill.notes).toEqual([
            { code: 'settings', keys: ['allowed-tools'] },
            { code: 'files', count: 3, names: ['forms.md', 'reference.md', path.join('scripts', 'fill_form.py')] },
            { code: 'fill_ins', words: ['$ARGUMENTS'], more: 0 },
        ]);
    });

    test('more than three other files are counted', () => {
        const file = write('two/big/SKILL.md', 'Does big things.\nStep one.');
        ['a.md', 'b.md', 'c.md', 'd.md', 'e.md'].forEach((name) => write(`two/big/${name}`, 'x'));
        expect(readSkillFile({ file }).skill.notes).toContainEqual({ code: 'files', count: 5, names: ['a.md', 'b.md', 'c.md'] });
        expect(readSkillFile({ file, others: false }).skill.notes.map((note) => note.code)).toEqual(['no_header']);
    });

    test('a file picked elsewhere is named by itself, and its folder is not looked through', () => {
        const file = write('three/notes.md', 'Sort the notes.\nThen send them.');
        write('three/other.md', 'x');
        const read = readSkillFile({ file });
        expect(read.skill).toMatchObject({ name: 'Notes', file: 'notes.md', notes: [{ code: 'no_header', name: 'file' }] });
    });

    test('a file it cannot use is refused with the reason and its name', () => {
        expect(readSkillFile({ file: write('four/open/SKILL.md', '---\nname: x\nDo it.') })).toEqual({ outcome: 'refused', reason: 'header_open', file: path.join('open', 'SKILL.md') });
        expect(readSkillFile({ file: write('four/empty.md', '') })).toMatchObject({ reason: 'empty', file: 'empty.md' });
        expect(readSkillFile({ file: write('four/big.md', 'x'.repeat(MAX_BYTES + 1)) })).toMatchObject({ reason: 'too_big' });
        expect(readSkillFile({ file: write('four/just-fits.md', `Fits.\n${'x'.repeat(MAX_BYTES - 6)}`) }).outcome).toBe('ok');
        expect(readSkillFile({ file: write('four/picture.md', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01])) })).toMatchObject({ reason: 'not_text' });
        expect(readSkillFile({ file: write('four/latin.md', Buffer.from([0x63, 0x61, 0x66, 0xe9])) })).toMatchObject({ reason: 'not_text' });
        expect(readSkillFile({ file: place('four', 'missing.md') })).toMatchObject({ reason: 'unreadable', file: 'missing.md' });
        expect(readSkillFile({ file: place('four') })).toMatchObject({ reason: 'unreadable' });
    });
});

describe('Claude Code’s folder', () => {
    test('is in the person’s own .claude folder, or the one Claude Code is told to use', () => {
        expect(skillsFolder({ env: {}, home: path.join('C:', 'Users', 'sam') })).toBe(path.join('C:', 'Users', 'sam', '.claude', 'skills'));
        expect(skillsFolder({ env: { CLAUDE_CONFIG_DIR: path.join('D:', 'cc') }, home: 'x' })).toBe(path.join('D:', 'cc', 'skills'));
    });

    test('lists each skill by name, and names the folders it leaves out', () => {
        const folder = place('skills');
        write('skills/release-notes/SKILL.md', '---\nname: release-notes\ndescription: Notes for a release.\n---\nList them.');
        write('skills/bug-report/SKILL.md', '# Bug report\n\nUse when someone reports a defect.\nWrite it up.');
        write('skills/old-notes/notes.txt', 'x');
        write('skills/broken/SKILL.md', '---\nname: broken\n');
        write('skills/.cache/SKILL.md', 'x');
        write('skills/stray.md', 'x');
        expect(listSkills({ folder })).toEqual({
            outcome: 'ok',
            folder,
            skills: [
                { key: 'bug-report', name: 'Bug report', description: 'Use when someone reports a defect.', path: path.join(folder, 'bug-report', 'SKILL.md') },
                { key: 'release-notes', name: 'Release notes', description: 'Notes for a release.', path: path.join(folder, 'release-notes', 'SKILL.md') },
            ],
            leftOut: ['old-notes'],
            cantUse: ['broken'],
        });
    });

    test('a folder that is not there has no skills', () => {
        expect(listSkills({ folder: place('nowhere') })).toEqual({ outcome: 'ok', folder: place('nowhere'), skills: [], leftOut: [], cantUse: [] });
    });
});
