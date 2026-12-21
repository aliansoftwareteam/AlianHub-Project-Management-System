// Loaded with `node -r` in front of the try-out script: every program it starts (arguments, the AH_ names in its
// environment, its folder) and every network connection the Node process itself opens go to SPIKE_HOOK_OUT.
const fs = require('fs');
const net = require('net');
const childProcess = require('child_process');

const out = process.env.SPIKE_HOOK_OUT;
const note = (entry) => { if (out) fs.appendFileSync(out, `${JSON.stringify({ at: Date.now(), ...entry })}\n`); };

const wrap = (name) => {
    const real = childProcess[name];
    childProcess[name] = function hooked(file, args, options, ...rest) {
        const list = Array.isArray(args) ? args : [];
        const opts = (Array.isArray(args) ? options : args) || {};
        note({ kind: 'spawn', via: name, file: String(file), args: list.map(String), cwd: opts.cwd || null, ahEnv: Object.keys(opts.env || {}).filter((k) => k.startsWith('AH_')) });
        return real.call(this, file, args, options, ...rest);
    };
};
['spawn', 'execFile'].forEach(wrap);

const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function hookedConnect(...args) {
    const first = args[0];
    const target = Array.isArray(first) ? first[0] : first;
    note({ kind: 'connect', target: typeof target === 'object' && target ? { host: target.host || null, port: target.port || null, path: target.path ? 'pipe' : null } : { port: target || null } });
    return realConnect.apply(this, args);
};
