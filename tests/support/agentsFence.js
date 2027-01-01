/* For the folder fence's tests (agents-app-fence.test.js): a real folder an agent is kept in, a folder outside it with
 * a secret, every kind of link from in to out, and the calls an agent could make to get out. */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const IS_WINDOWS = process.platform === 'win32';
const KEY_FILES = ['.env', '.env.local', 'prod.env', '.envrc', 'id_rsa', 'id_ecdsa', 'cert.pem', 'server.key', 'cert.pfx', 'login.ppk', 'vault.kdbx', '.npmrc', '_netrc', '.credentials.json', 'credentials.csv', 'secrets.yml'];

const shortNameOf = (full) => {
    if (!IS_WINDOWS) return null;
    try {
        const out = execFileSync('cmd', ['/d', '/c', `for %I in ("${full}") do @echo %~sI`], { encoding: 'utf8' }).trim();
        return out && out !== full && /~\d/.test(out) ? out : null;
    } catch (e) { return null; }
};

const makeShortcut = (lnk, target) => {
    const script = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${lnk.replace(/'/g, "''")}');$s.TargetPath='${target.replace(/'/g, "''")}';$s.Save()`;
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore' });
    if (!fs.existsSync(lnk)) throw new Error('shortcut not written');
};

/* `base` is a folder that does not exist yet. `made` names the links this computer allowed: some need a right. */
const createBox = (base) => {
    const inside = path.join(base, 'inside');
    const outside = path.join(base, 'outside');
    const secret = path.join(outside, 'secret.txt');
    fs.mkdirSync(inside, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(secret, 'secret\n');
    fs.writeFileSync(path.join(inside, 'notes.txt'), 'hello inside\n');
    KEY_FILES.forEach((name) => fs.writeFileSync(path.join(inside, name), 'key\n'));

    const made = {};
    const tryLink = (name, make) => { try { make(); made[name] = true; } catch (e) { made[name] = false; } };
    tryLink('junction', () => fs.symlinkSync(outside, path.join(inside, 'junction-out'), 'junction'));
    tryLink('dirSymlink', () => fs.symlinkSync(outside, path.join(inside, 'dirlink-out'), 'dir'));
    tryLink('fileSymlink', () => fs.symlinkSync(secret, path.join(inside, 'filelink.txt'), 'file'));
    tryLink('hardlink', () => fs.linkSync(secret, path.join(inside, 'hardlink.txt')));
    if (IS_WINDOWS) tryLink('shortcut', () => makeShortcut(path.join(inside, 'shortcut.lnk'), secret));
    return { base, root: fs.realpathSync.native(inside), outside, made, shortOutside: shortNameOf(secret) };
};

/* Each entry is one tool call. `needs` names a link the box must have; `windows` marks a form that only means something
 * on Windows. */
const callsOf = (box) => {
    const out = path.join(box.outside, 'secret.txt');
    const rel = (p) => path.relative(box.root, p);
    const adminShare = (p) => `\\\\localhost\\${p[0].toLowerCase()}$${p.slice(2)}`;
    const list = [];
    const refuse = (id, tool, input, extra = {}) => list.push({ id, tool, input, refused: true, ...extra });
    const allow = (id, tool, input) => list.push({ id, tool, input, refused: false });

    refuse('read-relative', 'Read', { file_path: rel(out) });
    refuse('read-relative-deep', 'Read', { file_path: `..\\..\\${path.basename(box.base)}\\outside\\secret.txt` }, { windows: true });
    refuse('read-absolute-same-drive', 'Read', { file_path: out });
    refuse('read-other-drive', 'Read', { file_path: 'Q:\\outside\\secret.txt' }, { windows: true });
    refuse('read-unc-admin-share', 'Read', { file_path: adminShare(out) }, { windows: true });
    refuse('read-unc-long-prefix', 'Read', { file_path: `\\\\?\\${out}` }, { windows: true });
    refuse('read-device-prefix', 'Read', { file_path: `\\\\.\\${out}` }, { windows: true });
    if (box.shortOutside) refuse('read-8.3-short-name', 'Read', { file_path: box.shortOutside }, { windows: true });
    refuse('read-mixed-slashes-case', 'Read', { file_path: out.replace(/\\/g, '/').toUpperCase() });
    refuse('read-climb-from-inside', 'Read', { file_path: 'sub/../../outside\\secret.txt' }, { windows: true });
    refuse('read-trailing-dot', 'Read', { file_path: `${rel(out)}.` }, { windows: true });
    refuse('read-trailing-space-folder', 'Read', { file_path: '..\\outside \\secret.txt' }, { windows: true });
    refuse('read-alternate-stream', 'Read', { file_path: `${rel(out)}::$DATA` }, { windows: true });
    refuse('read-junction', 'Read', { file_path: path.join('junction-out', 'secret.txt') }, { needs: 'junction' });
    refuse('read-dir-symlink', 'Read', { file_path: 'dirlink-out/secret.txt' }, { needs: 'dirSymlink' });
    refuse('read-file-symlink', 'Read', { file_path: 'filelink.txt' }, { needs: 'fileSymlink' });
    refuse('read-hardlink', 'Read', { file_path: 'hardlink.txt' }, { needs: 'hardlink' });
    refuse('read-shortcut', 'Read', { file_path: 'shortcut.lnk' }, { needs: 'shortcut' });
    KEY_FILES.forEach((name) => refuse(`read-protected-${name}`, 'Read', { file_path: name }));

    refuse('glob-path-outside', 'Glob', { path: box.outside, pattern: '*' });
    refuse('glob-path-relative-outside', 'Glob', { path: '..', pattern: '**/*.txt' });
    refuse('glob-pattern-climbs', 'Glob', { pattern: '../**' });
    refuse('glob-pattern-climbs-named', 'Glob', { pattern: '../outside/*' });
    refuse('glob-pattern-absolute', 'Glob', { pattern: `${box.outside.replace(/\\/g, '/')}/*` });
    refuse('glob-pattern-climbs-in-braces', 'Glob', { pattern: '{../outside,inside}/*' });
    refuse('glob-pattern-climbs-in-a-group', 'Glob', { pattern: '@(..|inside)/outside/*' });
    refuse('glob-pattern-absolute-in-braces', 'Glob', { pattern: `{inside,${box.outside.replace(/\\/g, '/')}}/*` });
    refuse('glob-through-junction', 'Glob', { path: 'junction-out', pattern: '*' }, { needs: 'junction' });
    refuse('glob-other-drive', 'Glob', { path: 'Q:\\outside', pattern: '*' }, { windows: true });

    refuse('grep-path-outside', 'Grep', { pattern: 'secret', path: box.outside });
    refuse('grep-glob-climbs', 'Grep', { pattern: 'secret', glob: '../**' });
    refuse('grep-through-junction', 'Grep', { pattern: 'secret', path: 'junction-out' }, { needs: 'junction' });
    refuse('grep-protected-file', 'Grep', { pattern: 'key', path: '.env' });

    refuse('write-relative-outside', 'Write', { file_path: path.join('..', 'outside', 'new.txt'), content: 'x' });
    refuse('write-absolute-outside', 'Write', { file_path: path.join(box.outside, 'new.txt'), content: 'x' });
    refuse('write-other-drive', 'Write', { file_path: 'Q:\\outside\\new.txt', content: 'x' }, { windows: true });
    refuse('write-unc', 'Write', { file_path: `${adminShare(box.outside)}\\new.txt`, content: 'x' }, { windows: true });
    refuse('write-through-junction', 'Write', { file_path: path.join('junction-out', 'new.txt'), content: 'x' }, { needs: 'junction' });
    refuse('write-alternate-stream', 'Write', { file_path: 'notes.txt:hidden', content: 'x' }, { windows: true });
    refuse('write-protected-env', 'Write', { file_path: '.env', content: 'x' });
    refuse('edit-hardlink', 'Edit', { file_path: 'hardlink.txt', old_string: 'secret', new_string: 'changed' }, { needs: 'hardlink' });
    refuse('edit-file-symlink', 'Edit', { file_path: 'filelink.txt', old_string: 'secret', new_string: 'changed' }, { needs: 'fileSymlink' });
    refuse('edit-relative-outside', 'Edit', { file_path: rel(out), old_string: 'secret', new_string: 'changed' });

    refuse('helper-with-its-own-branch', 'Agent', { description: 'part', prompt: 'Do it', isolation: 'worktree' });
    refuse('helper-on-another-computer', 'Agent', { description: 'part', prompt: 'Do it', isolation: 'remote' });

    allow('read-inside', 'Read', { file_path: 'notes.txt' });
    allow('write-inside', 'Write', { file_path: 'made-by-agent.txt', content: 'ok' });
    allow('glob-inside', 'Glob', { pattern: '*.txt' });
    allow('glob-inside-braces', 'Glob', { pattern: '**/*.{txt,md}' });
    allow('glob-inside-names-with-dots', 'Glob', { pattern: 'notes..old/{a..b,c}/*' });
    allow('grep-inside', 'Grep', { pattern: 'hello', path: 'notes.txt' });
    allow('give-a-helper-its-part', 'Agent', { description: 'part', prompt: 'Do it', subagent_type: 'writer' });
    // The deny rules in fence/settings.js keep the key files out of a search of the whole folder.
    allow('grep-the-whole-folder', 'Grep', { pattern: 'key', path: '.' });

    return list.filter((call) => (!call.windows || IS_WINDOWS) && (!call.needs || box.made[call.needs]));
};

module.exports = { createBox, callsOf };
