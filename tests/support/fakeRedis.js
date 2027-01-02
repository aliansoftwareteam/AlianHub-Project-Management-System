const net = require('net');
const { SCRIPTS } = require('../../Config/cache/redisDriver');

/* A small Redis on a real socket, so the unit tests drive the real client: strings with expiry, MULTI, SCAN,
 * publish/subscribe and the driver's own scripts. It can be stopped, started again on its port with its data kept,
 * and told to stop answering. Set TEST_REDIS_URL to run the same tests against a real server. */

const bulk = (value) => (value === null || value === undefined ? '$-1\r\n' : `$${Buffer.byteLength(String(value))}\r\n${value}\r\n`);
const int = (value) => `:${value}\r\n`;
const list = (items) => `*${items.length}\r\n${items.join('')}`;
const OK = '+OK\r\n';

const globToRegExp = (glob) => new RegExp(`^${glob.replace(/\\(.)|([*?])|([.+^${}()|[\]\\/])/g, (all, escaped, wild, special) => {
    if (escaped) return `\\u{${escaped.codePointAt(0).toString(16)}}`;
    if (wild) return wild === '*' ? '[^]*' : '[^]';
    return `\\u{${special.codePointAt(0).toString(16)}}`;
})}$`, 'u');

function readCommand(buffer) {
    let at = 0;
    const line = () => {
        const end = buffer.indexOf('\r\n', at);
        if (end === -1) return null;
        const text = buffer.toString('utf8', at, end);
        at = end + 2;
        return text;
    };
    const head = line();
    if (head === null) return null;
    const args = [];
    for (let left = Number(head.slice(1)); left > 0; left -= 1) {
        const size = line();
        if (size === null) return null;
        const length = Number(size.slice(1));
        if (buffer.length < at + length + 2) return null;
        args.push(buffer.toString('utf8', at, at + length));
        at += length + 2;
    }
    return { args, rest: buffer.subarray(at) };
}

function createFakeRedis() {
    const rows = new Map();
    const sockets = new Set();
    const commands = [];
    let port = 0;
    let server = null;
    let silent = false;
    let held = [];

    const live = (key) => {
        const row = rows.get(key);
        if (row && row.until && row.until <= Date.now()) { rows.delete(key); return undefined; }
        return row;
    };
    const drop = (keys) => keys.filter((key) => live(key) && rows.delete(key)).length;
    const add = (key, by) => {
        const row = live(key) || { value: '0', until: 0 };
        row.value = String(Number(row.value) + by);
        rows.set(key, row);
        return Number(row.value);
    };

    const COMMANDS = {
        info: (section) => bulk({
            memory: 'used_memory:1048576\r\nmaxmemory:4194304\r\n',
            stats: 'keyspace_hits:3\r\nkeyspace_misses:1\r\nevicted_keys:0\r\n',
        }[section] || 'redis_version:7.4.0\r\nloading:0\r\n'),
        client: () => OK,
        get: (key) => bulk(live(key) ? live(key).value : null),
        getset: (key, value) => {
            const before = live(key);
            rows.set(key, { value, until: 0 });
            return bulk(before ? before.value : null);
        },
        set: (key, value, ...flags) => {
            const words = flags.map((flag) => flag.toUpperCase());
            if (words.includes('NX') && live(key)) return bulk(null);
            const ms = words.includes('PX') ? Number(flags[words.indexOf('PX') + 1]) : 0;
            rows.set(key, { value, until: ms ? Date.now() + ms : 0 });
            return OK;
        },
        del: (...keys) => int(drop(keys)),
        unlink: (...keys) => int(drop(keys)),
        exists: (key) => int(live(key) ? 1 : 0),
        incr: (key) => int(add(key, 1)),
        pttl: (key) => { const row = live(key); return int(row ? (row.until ? row.until - Date.now() : -1) : -2); },
        keys: (pattern) => list([...rows.keys()].filter((key) => live(key) && globToRegExp(pattern).test(key)).map(bulk)),
        scan: (_cursor, _match, pattern) => {
            const rx = globToRegExp(pattern);
            return list([bulk('0'), list([...rows.keys()].filter((key) => live(key) && rx.test(key)).map(bulk))]);
        },
        eval: (script, _count, key, value, ms) => {
            if (script === SCRIPTS.decrement) return int(live(key) ? add(key, -1) : 0);
            const held = live(key) && live(key).value === value;
            if (!held) return int(0);
            if (script === SCRIPTS.release) return int(drop([key]));
            live(key).until = Date.now() + Number(ms);
            return int(1);
        },
        publish: (channel, text) => {
            const reached = [...sockets].filter((socket) => socket.channels.has(channel));
            reached.forEach((socket) => socket.write(list([bulk('message'), bulk(channel), bulk(text)])));
            return int(reached.length);
        },
    };

    const run = (socket, [name, ...args]) => {
        const command = name.toLowerCase();
        commands.push([command, ...args]);
        if (command === 'multi') { socket.queue = []; return OK; }
        if (command === 'exec') {
            const queued = socket.queue;
            socket.queue = null;
            return list(queued.map((each) => run(socket, each)));
        }
        if (socket.queue) { socket.queue.push([name, ...args]); return '+QUEUED\r\n'; }
        if (command === 'subscribe') { socket.channels.add(args[0]); return list([bulk('subscribe'), bulk(args[0]), int(socket.channels.size)]); }
        return COMMANDS[command] ? COMMANDS[command](...args) : `-ERR unknown command '${name}'\r\n`;
    };

    const serve = (socket) => {
        sockets.add(socket);
        Object.assign(socket, { channels: new Set(), queue: null });
        let buffer = Buffer.alloc(0);
        socket.on('data', (chunk) => {
            buffer = Buffer.concat([buffer, chunk]);
            for (let next = readCommand(buffer); next; next = readCommand(buffer)) {
                buffer = next.rest;
                const reply = run(socket, next.args);
                if (silent) held.push(() => socket.write(reply));
                else socket.write(reply);
            }
        });
        socket.on('error', () => {});
        socket.on('close', () => sockets.delete(socket));
    };

    const start = () => new Promise((resolve) => {
        server = net.createServer(serve);
        server.listen(port, '127.0.0.1', () => { port = server.address().port; resolve(); });
    });
    const stop = () => new Promise((resolve) => {
        sockets.forEach((socket) => socket.destroy());
        server.close(resolve);
    });

    return { start, stop, rows, commands, url: () => `redis://127.0.0.1:${port}`, silence: (on) => {
        silent = on;
        if (on) return;
        held.forEach((reply) => reply());
        held = [];
    } };
}

module.exports = { createFakeRedis };
