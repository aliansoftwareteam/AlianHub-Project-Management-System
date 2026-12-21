// Node cannot spawn the npm shim (claude.cmd) without a shell, and a shell would have to quote the JSON arguments,
// so the spikes start the claude.exe the shim points at.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const claudeBin = () => {
    if (process.env.AH_CLAUDE_BIN) return process.env.AH_CLAUDE_BIN;
    if (process.platform !== 'win32') return 'claude';
    const found = execFileSync('where', ['claude'], { encoding: 'utf8' }).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    for (const hit of found) {
        if (/\.exe$/i.test(hit)) return hit;
        const exe = path.join(path.dirname(hit), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
        if (fs.existsSync(exe)) return exe;
    }
    throw new Error('Claude Code was not found on this PC.');
};

module.exports = { claudeBin };
