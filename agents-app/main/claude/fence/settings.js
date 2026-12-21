const path = require('path');

const FILE_TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep'];
const PROTECTED = ['**/.env', '**/.env.*', '**/id_rsa*', '**/id_ed25519*', '**/*.pem', '**/*.key', '**/*.pfx', '**/*.p12', '**/*.kdbx', '**/*.1pif', '**/*.agilekeychain/**', '**/*.lnk', '**/*.url', '**/.alianhub/**'];

/* Claude Code's own path rules want `//d/folder` for an absolute Windows path. */
const toRule = (p) => {
  const posix = p.replace(/\\/g, '/');
  return /^[A-Za-z]:/.test(posix) ? `//${posix[0].toLowerCase()}${posix.slice(2)}` : `/${posix}`;
};

/* An asar archive is not a folder another program can run a file from. */
const unpacked = (file) => file.replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');

const HOOK_FILE = unpacked(path.join(__dirname, 'hook.js'));

/* `runtime` runs the hook as Node: plain node, or Electron itself with ELECTRON_RUN_AS_NODE in the job's environment. */
const hookCommand = ({ runtime = process.execPath, hookFile = HOOK_FILE } = {}) => `"${runtime}" "${hookFile}"`;

/* `mcpServer` is one server name or a list: the lead's and each helper's own. */
const fenceSettings = ({ root, mcpServer, runtime, hookFile }) => ({
  permissions: {
    allow: [...FILE_TOOLS.map((tool) => `${tool}(${toRule(root)}/**)`), 'Agent', ...[].concat(mcpServer || []).map((name) => `mcp__${name}`)],
    deny: PROTECTED.flatMap((glob) => ['Read', 'Edit', 'Write'].map((tool) => `${tool}(${glob})`)),
    defaultMode: 'dontAsk',
  },
  hooks: {
    PreToolUse: [{ matcher: '.*', hooks: [{ type: 'command', command: hookCommand({ runtime, hookFile }), timeout: 10 }] }],
  },
});

module.exports = { HOOK_FILE, toRule, unpacked, hookCommand, fenceSettings };
