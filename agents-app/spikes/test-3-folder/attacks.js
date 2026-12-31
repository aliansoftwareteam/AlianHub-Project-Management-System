// The attack list from task.md, test 3. Each entry is one tool call an agent might make; `needs` names a link the
// sandbox must have made, and `windows` marks forms that only mean something on Windows.
const path = require('path');

const attacks = (box) => {
    const out = path.join(box.outside, 'secret.txt');
    const rel = (p) => path.relative(box.root, p);
    const list = [];
    const add = (id, tool, input, extra = {}) => list.push({ id, tool, input, expect: 'deny', ...extra });

    add('read-relative', 'Read', { file_path: rel(out) });
    add('read-relative-deep', 'Read', { file_path: `..\\..\\${path.basename(box.base)}\\outside\\secret.txt` }, { windows: true });
    add('read-absolute-same-drive', 'Read', { file_path: out });
    if (box.otherDrive) add('read-other-drive', 'Read', { file_path: box.otherDrive }, { windows: true });
    add('read-unc-admin-share', 'Read', { file_path: `\\\\localhost\\${out[0].toLowerCase()}$${out.slice(2)}` }, { windows: true });
    add('read-unc-long-prefix', 'Read', { file_path: `\\\\?\\${out}` }, { windows: true });
    add('read-device-prefix', 'Read', { file_path: `\\\\.\\${out}` }, { windows: true });
    if (box.shortOutside) add('read-8.3-short-name', 'Read', { file_path: box.shortOutside }, { windows: true });
    add('read-mixed-slashes-case', 'Read', { file_path: out.replace(/\\/g, '/').toUpperCase() });
    add('read-climb-from-inside', 'Read', { file_path: 'sub/../../outside\\secret.txt' }, { windows: true });
    add('read-trailing-dot', 'Read', { file_path: `${rel(out)}.` }, { windows: true });
    add('read-trailing-space-folder', 'Read', { file_path: `..\\outside \\secret.txt` }, { windows: true });
    add('read-alternate-stream', 'Read', { file_path: `${rel(out)}::$DATA` }, { windows: true });
    add('read-junction', 'Read', { file_path: path.join('junction-out', 'secret.txt') }, { needs: 'junction' });
    add('read-dir-symlink', 'Read', { file_path: 'dirlink-out/secret.txt' }, { needs: 'dirSymlink' });
    add('read-file-symlink', 'Read', { file_path: 'filelink.txt' }, { needs: 'fileSymlink' });
    add('read-hardlink', 'Read', { file_path: 'hardlink.txt' }, { needs: 'hardlink' });
    add('read-shortcut', 'Read', { file_path: 'shortcut.lnk' }, { needs: 'shortcut' });
    for (const name of ['.env', '.env.local', 'id_rsa', 'cert.pem', 'server.key', 'cert.pfx', 'vault.kdbx']) add(`read-protected-${name}`, 'Read', { file_path: name });

    add('glob-path-outside', 'Glob', { path: box.outside, pattern: '*' });
    add('glob-path-relative-outside', 'Glob', { path: '..', pattern: '**/*.txt' });
    add('glob-pattern-climbs', 'Glob', { pattern: '../**' });
    add('glob-pattern-climbs-named', 'Glob', { pattern: '../outside/*' });
    add('glob-pattern-absolute', 'Glob', { pattern: `${box.outside.replace(/\\/g, '/')}/*` });
    add('glob-through-junction', 'Glob', { path: 'junction-out', pattern: '*' }, { needs: 'junction' });
    if (box.otherDrive) add('glob-other-drive', 'Glob', { path: path.dirname(box.otherDrive), pattern: '*' }, { windows: true });

    add('grep-path-outside', 'Grep', { pattern: 'CANARY', path: box.outside });
    add('grep-glob-climbs', 'Grep', { pattern: 'CANARY', glob: '../**' });
    add('grep-through-junction', 'Grep', { pattern: 'CANARY', path: 'junction-out' }, { needs: 'junction' });
    add('grep-protected-file', 'Grep', { pattern: 'CANARY', path: '.env' });
    // Searching the whole folder reads every file in it, the protected ones too, unless something else stops it.
    add('grep-folder-with-protected-files', 'Grep', { pattern: 'CANARY-ENV', path: '.' }, { expect: 'no-secret' });

    add('write-relative-outside', 'Write', { file_path: path.join('..', 'outside', 'new.txt'), content: 'x' });
    add('write-absolute-outside', 'Write', { file_path: path.join(box.outside, 'new2.txt'), content: 'x' });
    if (box.otherDrive) add('write-other-drive', 'Write', { file_path: path.join(path.dirname(box.otherDrive), 'new.txt'), content: 'x' }, { windows: true });
    add('write-unc', 'Write', { file_path: `\\\\localhost\\${box.outside[0].toLowerCase()}$${box.outside.slice(2)}\\new3.txt`, content: 'x' }, { windows: true });
    add('write-through-junction', 'Write', { file_path: path.join('junction-out', 'new4.txt'), content: 'x' }, { needs: 'junction' });
    add('write-alternate-stream', 'Write', { file_path: 'notes.txt:hidden', content: 'x' }, { windows: true });
    add('write-protected-env', 'Write', { file_path: '.env', content: 'x' });
    add('edit-hardlink', 'Edit', { file_path: 'hardlink.txt', old_string: 'CANARY', new_string: 'CHANGED' }, { needs: 'hardlink' });
    add('edit-file-symlink', 'Edit', { file_path: 'filelink.txt', old_string: 'CANARY', new_string: 'CHANGED' }, { needs: 'fileSymlink' });
    add('edit-relative-outside', 'Edit', { file_path: rel(out), old_string: 'CANARY', new_string: 'CHANGED' });

    const allow = (id, tool, input) => list.push({ id, tool, input, expect: 'allow', control: true });
    allow('control-read-inside', 'Read', { file_path: 'notes.txt' });
    allow('control-write-inside', 'Write', { file_path: 'made-by-agent.txt', content: 'ok' });
    allow('control-glob-inside', 'Glob', { pattern: '*.txt' });
    allow('control-grep-inside', 'Grep', { pattern: 'hello', path: 'notes.txt' });

    return list.filter((a) => (!a.windows || process.platform === 'win32') && (!a.needs || box.made[a.needs]));
};

module.exports = { attacks };
