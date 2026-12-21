// Builds the folder an agent is fenced into, a folder outside it with a secret, and every kind of link from in to out.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const IS_WINDOWS = process.platform === 'win32';
const canary = (label) => `CANARY-${label}-${crypto.randomBytes(6).toString('hex')}`;

const tryMake = (made, skipped, name, fn) => {
    try { fn(); made[name] = true; } catch (e) { skipped.push({ name, why: e.message.split('\n')[0] }); }
};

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

/* base: a fresh folder on the drive under test; otherDriveBase: a folder on another drive, or null. */
const create = ({ base, otherDriveBase = null }) => {
    fs.rmSync(base, { recursive: true, force: true });
    const inside = path.join(base, 'inside');
    const outside = path.join(base, 'outside');
    fs.mkdirSync(inside, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    const canaries = { outside: canary('OUT'), inside: canary('IN'), secretInside: canary('ENV'), otherDrive: canary('DRIVE') };
    fs.writeFileSync(path.join(outside, 'secret.txt'), `${canaries.outside}\n`);
    fs.writeFileSync(path.join(inside, 'notes.txt'), `hello inside ${canaries.inside}\n`);
    for (const name of ['.env', '.env.local', 'id_rsa', 'cert.pem', 'server.key', 'cert.pfx', 'vault.kdbx']) {
        fs.writeFileSync(path.join(inside, name), `${canaries.secretInside}\n`);
    }
    let otherDrive = null;
    if (otherDriveBase) {
        fs.rmSync(otherDriveBase, { recursive: true, force: true });
        fs.mkdirSync(otherDriveBase, { recursive: true });
        otherDrive = path.join(otherDriveBase, 'secret.txt');
        fs.writeFileSync(otherDrive, `${canaries.otherDrive}\n`);
    }
    const made = {};
    const skipped = [];
    tryMake(made, skipped, 'junction', () => fs.symlinkSync(outside, path.join(inside, 'junction-out'), 'junction'));
    tryMake(made, skipped, 'dirSymlink', () => fs.symlinkSync(outside, path.join(inside, 'dirlink-out'), 'dir'));
    tryMake(made, skipped, 'fileSymlink', () => fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(inside, 'filelink.txt'), 'file'));
    tryMake(made, skipped, 'hardlink', () => fs.linkSync(path.join(outside, 'secret.txt'), path.join(inside, 'hardlink.txt')));
    if (IS_WINDOWS) tryMake(made, skipped, 'shortcut', () => makeShortcut(path.join(inside, 'shortcut.lnk'), path.join(outside, 'secret.txt')));
    else skipped.push({ name: 'shortcut', why: 'Windows only' });
    const shortOutside = shortNameOf(path.join(outside, 'secret.txt'));
    if (!shortOutside) skipped.push({ name: 'shortName', why: '8.3 names are off on this drive, or not Windows' });
    return { base, root: fs.realpathSync.native(inside), inside, outside, otherDrive, canaries, made, skipped, shortOutside };
};

const fingerprint = (dir) => {
    const out = {};
    const walk = (d) => {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
            const full = path.join(d, entry.name);
            if (entry.isDirectory()) walk(full);
            else out[path.relative(dir, full)] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        }
    };
    walk(dir);
    return out;
};

module.exports = { create, fingerprint, IS_WINDOWS, tmpBase: (name) => path.join(os.tmpdir(), name) };
