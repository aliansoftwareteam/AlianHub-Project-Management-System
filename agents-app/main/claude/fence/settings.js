const path = require('path');
const { PROTECTED_FILES, PROTECTED_FOLDERS } = require('./hook');

const FILE_TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep'];

/* Without the `//` a rule holds only below the job's own folder. Edit stands for every tool that changes a file. */
const PROTECTED = [...PROTECTED_FILES.map((name) => `//**/${name}`), ...PROTECTED_FOLDERS.map((name) => `//**/${name}/**`)];

/* Claude Code's own path rules want `//d/folder` for an absolute Windows path. */
const toRule = (p) => {
  const posix = p.replace(/\\/g, '/').replace(/\/+$/, '');
  return /^[A-Za-z]:/.test(posix) ? `//${posix[0].toLowerCase()}${posix.slice(2)}` : `/${posix}`;
};

/* An asar archive is not a folder another program can run a file from. */
const unpacked = (file) => file.replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');

const HOOK_FILE = unpacked(path.join(__dirname, 'hook.js'));

/*
 * `runtime` runs the hook as Node: plain node, or Electron itself with ELECTRON_RUN_AS_NODE in the job's environment.
 * With `args` no shell is in between: without Git, Claude Code's shell is PowerShell, which cannot read `"exe" "file"`.
 * A hook that fails lets the call through unless it says "block".
 */
const fenceHook = ({ runtime = process.execPath, hookFile = HOOK_FILE } = {}) => ({ type: 'command', command: runtime, args: [hookFile], timeout: 10, onFailure: 'block' });

/*
 * `mcpServer` is one server name or a list: the lead's and each helper's own.
 * The block… settings also hold for files Claude Code opens without a tool call, such as an `@path` in the job's words.
 * Claude Code's memory is off because it would put the person's own notes about this folder in front of every agent.
 */
const fenceSettings = ({ root, mcpServer, runtime, hookFile }) => ({
  permissions: {
    allow: [...FILE_TOOLS.map((tool) => `${tool}(${toRule(root)}/**)`), 'Agent', ...[].concat(mcpServer || []).map((name) => `mcp__${name}`)],
    deny: PROTECTED.flatMap((glob) => [`Read(${glob})`, `Edit(${glob})`]),
    defaultMode: 'dontAsk',
    additionalDirectories: [root],
    blockReadsOutsideWorkingDirectories: true,
    blockWritesOutsideWorkingDirectories: true,
  },
  autoMemoryEnabled: false,
  hooks: { PreToolUse: [{ matcher: '.*', hooks: [fenceHook({ runtime, hookFile })] }] },
});

module.exports = { HOOK_FILE, toRule, unpacked, fenceHook, fenceSettings };
