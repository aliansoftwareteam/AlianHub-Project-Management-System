#!/usr/bin/env node
// Claude Code PreToolUse hook: every file tool stays inside AH_FENCE_ROOT and never opens a key or password file.
// Run as a hook it reads the tool call on stdin; required as a module it exports decide() for the unit tests.
const fs = require('fs');
const path = require('path');

const IS_WINDOWS = process.platform === 'win32';

/*
 * Key and password files, with `*` for any text. This hook refuses them by name; settings.js gives Claude Code the same
 * names as rules, because a search opens files this hook is never asked about.
 */
const PROTECTED_FILES = [
    '.env', '.env.*', '*.env', '.envrc',
    'id_rsa*', 'id_dsa*', 'id_ecdsa*', 'id_ed25519*',
    '*.pem', '*.key', '*.pfx', '*.p12', '*.ppk', '*.jks', '*.keystore', '*.gpg', '*.asc', '*.kdb', '*.kdbx', '*.1pif', '*.keychain',
    '.npmrc', '.pypirc', '.netrc', '_netrc', '.pgpass', '.htpasswd', '.git-credentials',
    'credentials', 'credentials.*', '.credentials.*', 'secret', 'secret.json', 'secret.yml', 'secret.yaml', 'secrets', 'secrets.*',
    // A shortcut names a place outside; Claude reads its bytes, but an agent has no business with one.
    '*.lnk', '*.url',
];
// `.alianhub` holds the copies kept before a change; an agent must not rewrite the way back.
const PROTECTED_FOLDERS = ['.ssh', '.gnupg', '.aws', '.azure', '.kube', '.docker', '.alianhub', '*.agilekeychain', '*.opvault'];

const anyOf = (names) => new RegExp(`^(?:${names.map((name) => name.replace(/\./g, '\\.').replace(/\*/g, '.*')).join('|')})$`, 'i');
const PROTECTED_FILE = anyOf(PROTECTED_FILES);
const PROTECTED_FOLDER = anyOf(PROTECTED_FOLDERS);

const COPIES_DIR = ['.alianhub', 'copies'];
const CHANGE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

const FILE_TOOLS = { Read: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', Write: 'file_path', NotebookEdit: 'notebook_path', NotebookRead: 'notebook_path' };
const SEARCH_TOOLS = { Glob: 'pattern', Grep: 'glob' };

// path.relative compares without case on Windows.
const within = (root, candidate) => {
    const rel = path.relative(root, candidate);
    return rel === '' || (!path.isAbsolute(rel) && rel.split(/[\\/]/)[0] !== '..');
};

/* The raw text is judged before anything resolves it: Windows quietly rewrites these forms into other places. */
const rawProblem = (raw) => {
    if (typeof raw !== 'string' || !raw.trim()) return 'no path';
    if (/\p{Cc}/u.test(raw)) return 'a control character in the path';
    if (/^[\\/]{2}/.test(raw)) return 'a network or device path';
    const colon = raw.indexOf(':', IS_WINDOWS && /^[A-Za-z]:/.test(raw) ? 2 : 0);
    if (colon !== -1) return 'a stream name or a second drive in the path';
    const segments = raw.split(/[\\/]+/).filter(Boolean);
    if (segments.some((s) => s !== '.' && s !== '..' && /[. ]$/.test(s))) return 'a name ending in a dot or a space';
    if (segments.some((s) => /~\d/.test(s))) return 'a short 8.3 name';
    if (/[*?<>|"]/.test(raw)) return 'a wildcard in a file path';
    return '';
};

const nameProblem = (full) => {
    const segments = full.split(/[\\/]+/).filter(Boolean);
    const base = segments[segments.length - 1] || '';
    if (PROTECTED_FILE.test(base)) return `a protected file (${base})`;
    if (segments.some((s) => PROTECTED_FOLDER.test(s))) return 'a protected folder';
    return '';
};

/* The real place: the nearest part that exists, with junctions, symbolic links and 8.3 names resolved, plus the rest. */
const realPlace = (lexical) => {
    let existing = lexical;
    const rest = [];
    for (;;) {
        try {
            const real = fs.realpathSync.native(existing);
            return rest.length ? path.join(real, ...rest.reverse()) : real;
        } catch (e) {
            const parent = path.dirname(existing);
            if (parent === existing) return null;
            rest.push(path.basename(existing));
            existing = parent;
        }
    }
};

const checkPath = (raw, { root, cwd, kind }) => {
    const problem = rawProblem(raw);
    if (problem) return problem;
    const lexical = path.resolve(cwd || root, raw);
    if (!within(root, lexical)) return 'outside the folder';
    const named = nameProblem(lexical);
    if (named) return named;
    const real = realPlace(lexical);
    if (!real) return 'a path that cannot be resolved';
    if (!within(root, real)) return 'a link that leads outside the folder';
    const realNamed = nameProblem(real);
    if (realNamed) return realNamed;
    if (kind === 'file') {
        let stat = null;
        try { stat = fs.statSync(real); } catch (e) { stat = null; }
        // A hard link looks like a file inside, but is the same file as one outside.
        if (stat && stat.isFile() && stat.nlink > 1) return 'a file with more than one name (a hard link)';
    }
    return '';
};

// `{../x,y}` and `@(C:/x|y)` name whole paths inside a group, so each of its parts is judged like a pattern of its own.
const STARTS_OUTSIDE = /^(?:[@!?+*]?[({](?:[^)}]*[,|])?)?(?:[\\/]|[A-Za-z]:|~)/;

const patternProblem = (pattern) => {
    if (pattern === undefined || pattern === null || pattern === '') return '';
    if (typeof pattern !== 'string') return 'a pattern that is not text';
    if (STARTS_OUTSIDE.test(pattern)) return 'a pattern that starts outside the folder';
    if (pattern.split(/[\\/{},()|]+/).some((s) => s === '..')) return 'a pattern that climbs out of the folder';
    if (/\p{Cc}/u.test(pattern)) return 'a control character in the pattern';
    return '';
};

/*
 * `files` maps a helper's name to "on" or "off", and "" to the lead's. A subagent Claude Code made itself has a name not
 * in the map and follows the lead. No map means no agent limits on files.
 */
const filesAllowed = (files, agentType) => {
    if (!files) return true;
    const name = typeof agentType === 'string' ? agentType : '';
    return (Object.prototype.hasOwnProperty.call(files, name) ? files[name] : files['']) === 'on';
};

/* { allow: true } or { allow: false, reason }. `root` must already be the folder's real path. */
const decide = ({ tool_name: tool, tool_input: input = {}, cwd, agent_type: agentType } = {}, { root, files = null }) => {
    if (!root) return { allow: false, reason: 'No folder is set.' };
    if ((FILE_TOOLS[tool] || SEARCH_TOOLS[tool]) && !filesAllowed(files, agentType)) {
        return { allow: false, reason: 'Refused: this agent may not use files on this computer. The workspace\'s master rules or the agent\'s own settings say Never.' };
    }
    const deny = (why) => ({ allow: false, reason: `Refused: ${why}. Agents may only open files inside the chosen folder.` });
    if (FILE_TOOLS[tool]) {
        const problem = checkPath(input[FILE_TOOLS[tool]], { root, cwd, kind: 'file' });
        return problem ? deny(problem) : { allow: true };
    }
    if (SEARCH_TOOLS[tool]) {
        const where = input.path === undefined || input.path === '' ? (cwd || root) : input.path;
        const problem = checkPath(where, { root, cwd, kind: 'dir' }) || patternProblem(input[SEARCH_TOOLS[tool]]);
        return problem ? deny(problem) : { allow: true };
    }
    if (tool === 'Agent' || tool === 'Task') {
        // "worktree" makes a branch and a second copy of the person's repository; "remote" sends the work to another computer.
        return input.isolation ? deny('a helper in a copy of its own') : { allow: true };
    }
    if (typeof tool === 'string' && tool.startsWith('mcp__')) return { allow: true };
    return deny(`the tool ${tool} is not offered`);
};

const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const freeName = (dest, date) => {
    if (!fs.existsSync(dest)) return dest;
    const ext = path.extname(dest);
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map((n) => String(n).padStart(2, '0')).join('-');
    for (let i = 0; ; i += 1) {
        const next = `${dest.slice(0, dest.length - ext.length)} (${time}${i ? `-${i}` : ''})${ext}`;
        if (!fs.existsSync(next)) return next;
    }
};

/* Before an allowed change replaces a file, its old bytes go to <copiesRoot>\.alianhub\copies\<day>\<same relative path>. */
const keepCopy = ({ tool_name: tool, tool_input: input = {}, cwd } = {}, { root, copiesRoot = root, now = new Date() }) => {
    if (!CHANGE_TOOLS.has(tool) || !root || !copiesRoot) return null;
    const raw = input[FILE_TOOLS[tool]];
    if (typeof raw !== 'string') return null;
    const real = realPlace(path.resolve(cwd || root, raw));
    if (!real || !within(copiesRoot, real)) return null;
    let stat;
    try { stat = fs.statSync(real); } catch (e) { return null; }
    if (!stat.isFile()) return null;
    const dest = freeName(path.join(copiesRoot, ...COPIES_DIR, dayOf(now), path.relative(copiesRoot, real)), now);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(real, dest);
    return dest;
};

// A call the fence lets through gets no answer, so Claude Code's own allow and deny rules still judge it.
const answer = (verdict) => (verdict.allow ? '' : JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: verdict.reason },
}));

const realFromEnv = (name) => {
    const raw = process.env[name];
    if (!raw) return null;
    try { return fs.realpathSync.native(raw); } catch (e) { return null; }
};

/* A map that cannot be read lets no agent open files. */
const filesFromEnv = () => {
    const raw = process.env.AH_FILES;
    if (raw === undefined || raw === '') return null;
    try {
        const map = JSON.parse(raw);
        return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
    } catch (e) {
        return {};
    }
};

if (require.main === module) {
    let text = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { text += chunk; });
    process.stdin.on('end', () => {
        let call = null;
        try { call = JSON.parse(text); } catch (e) { call = null; }
        const root = realFromEnv('AH_FENCE_ROOT');
        let verdict = call ? decide(call, { root, files: filesFromEnv() }) : { allow: false, reason: 'Refused: the tool call could not be read.' };
        if (verdict.allow) {
            try {
                keepCopy(call, { root, copiesRoot: realFromEnv('AH_COPIES_ROOT') || root });
            } catch (e) {
                verdict = { allow: false, reason: `Refused: no copy of the file could be kept before the change (${e.code || e.message}).` };
            }
        }
        process.stdout.write(answer(verdict));
        // Exit 2 also blocks the call if the JSON answer is ever ignored.
        process.exitCode = verdict.allow ? 0 : 2;
        if (!verdict.allow) process.stderr.write(verdict.reason);
    });
}

module.exports = { decide, filesAllowed, filesFromEnv, keepCopy, dayOf, checkPath, rawProblem, patternProblem, PROTECTED_FILES, PROTECTED_FOLDERS, COPIES_DIR };
